import { createTransactions } from "../transactions/transactions.service.ts";
import { createHash, randomUUID } from "node:crypto";
import { executionResult, executionReview, type RunNowConfirmation } from "@paysplit/contracts/split-execution";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.ts";
import { AuthError } from "../auth/auth.errors.ts";
import type { AuthService } from "../auth/auth.service.ts";
import { lockedEligibility, type EligibilitySettings } from "../destinations/configuration-eligibility.ts";
import { consumeReview, ownedReview, reviewLifetimeMs } from "../destinations/configuration-review.ts";
import { configurationWrite, type ConfigurationActor } from "../destinations/destinations.repository.ts";
import { ruleOrder } from "../split-rules/split-rules.repository.ts";
import { calculateAllocations } from "./allocation.ts";
import { salaryBalance } from "./ledger-balances.ts";
import { enqueueAdditionalSalary, enqueueSplitNotices } from "../notifications/split-notices.ts";
import { advanceSplit, canDispatchPayouts, type DispatchGate, outcomeProgress, payoutAmountAllowed } from "./split-progress.ts";
import { sandboxPayoutBank } from "../../infrastructure/payments/paystack-payouts.ts";

const receiptLink = { receiptId: true, customerId: true } as const;
const detail = { outcomes: outcomeProgress } as const;
const runOrder = [{ executedAt: "desc" }, { id: "desc" }] as const;
type ExecutionRecord = Prisma.SplitExecutionGetPayload<{ include: typeof detail }>;

function source(receipt: { id: string; amountMinor: bigint; paidAt: Date; selectedMonth: string | null }) {
  if (!receipt.selectedMonth) throw new AuthError("REVIEW_REQUIRED");
  return { receiptId: receipt.id, amountMinor: String(receipt.amountMinor), paidAt: receipt.paidAt.toISOString(), month: receipt.selectedMonth };
}

function showOutcome(row: {
  ruleId: string; ruleName: string; destinationId: string; destinationName: string; destinationKind: string;
  priority: number; requestedMinor: bigint; actualMinor: bigint; reason: string | null; id?: string;
  planned?: boolean;
  availableMinor?: bigint | null;
  resolution?: { reason: string | null; availableMinor: bigint } | null;
  payout?: { status: string; issue: string | null } | null;
}) {
  const payoutStatus = row.payout?.status === "confirmed" ? "successful" : row.payout?.status;
  const status = payoutStatus ?? (row.resolution ? row.resolution.reason ? "skipped" : "successful"
    : row.planned ? "queued" : row.reason ? "skipped" : "successful");
  const actual = status === "successful" ? row.planned ? row.requestedMinor : row.actualMinor : 0n;
  const payoutIssue = row.payout?.issue;
  const failure = status === "failed" && payoutIssue
    ? ["authorization_changed", "provider_approval", "provider_refused"].includes(payoutIssue) ? payoutIssue : "provider_failed"
    : null;
  return {
    ruleId: row.ruleId, ruleName: row.ruleName, destinationId: row.destinationId, destinationName: row.destinationName,
    destinationKind: row.destinationKind, priority: row.priority, requestedMinor: String(row.requestedMinor),
    actualMinor: String(actual), reason: row.resolution?.reason ?? failure ?? row.reason,
    transactionId: row.payout || actual > 0n ? row.id ?? null : null, status,
    availableMinor: row.resolution ? String(row.resolution.availableMinor) : row.availableMinor?.toString(),
  };
}

export function presentRun(run: ExecutionRecord, paidAt: Date) {
  const outcomes = run.outcomes.map(showOutcome);
  const held = run.outcomes.reduce((sum, row) =>
    row.payout && ["pending", "retrying"].includes(row.payout.status) ? sum + row.payout.amountMinor : sum, 0n);
  const wallet = outcomes.reduce((sum, row) => row.destinationKind === "wallet" ? sum + BigInt(row.actualMinor) : sum, 0n);
  const beneficiary = outcomes.reduce((sum, row) => row.destinationKind === "beneficiary" ? sum + BigInt(row.actualMinor) : sum, 0n);
  const allocated = wallet + beneficiary;
  let status = run.status;
  if (status === "pending" && held === 0n && !outcomes.some(row => row.status === "queued")) {
    if (outcomes.every(row => row.status === "successful")) status = "successful";
    else if (allocated > 0n) status = "partial";
    else status = outcomes.some(row => row.status === "reversed") ? "reversed" : "failed";
  }
  return executionResult.parse({
    id: run.id, source: source({ paidAt, id: run.receiptId, amountMinor: run.originalMinor, selectedMonth: run.month }),
    executedAt: run.executedAt.toISOString(), trigger: run.trigger, status, allocatedMinor: String(allocated),
    remainderMinor: String(run.originalMinor - allocated - held), heldMinor: String(held),
    walletAllocatedMinor: String(wallet), beneficiaryTransferredMinor: String(beneficiary), outcomes,
  });
}

export async function notifySplitProgress(tx: Prisma.TransactionClient, executionId: string, now: Date) {
  const run = await tx.splitExecution.findUniqueOrThrow({ where: { id: executionId }, include: detail });
  const receipt = await tx.salaryReceipt.findUniqueOrThrow({ where: { id: run.receiptId }, select: { paidAt: true } });
  await enqueueSplitNotices(tx, run.customerId, presentRun(run, receipt.paidAt), now);
}

export function createSplitExecution(
  db: PrismaClient, eligibility: EligibilitySettings, auth: Pick<AuthService, "verifyCurrentPassword">, payoutGate: DispatchGate = false,
) {
  async function ensureOwner(tx: Prisma.TransactionClient, customerId: string, now: Date) {
    const access = await lockedEligibility(tx, customerId, eligibility, now);
    const account = await tx.salaryAccount.findUnique({ where: { customerId }, select: { status: true } });
    const conflict = await tx.beneficiaryPayout.findFirst({
      where: { customerId, issue: "conflicting_provider_outcome" }, select: { outcomeId: true },
    });
    if (!access.executeSplits || account?.status !== "active" || conflict) throw new AuthError("CAPABILITY_DENIED");
    return access;
  }

  async function proposal(tx: Prisma.TransactionClient, customerId: string, receiptId: string, month?: string) {
    const previous = await tx.splitExecution.findUnique({ where: { receiptId }, select: { id: true, customerId: true } });
    if (previous?.customerId === customerId) throw new AuthError("STALE_CONFIGURATION", { resourceId: previous.id });
    const receipt = await tx.salaryReceipt.findFirst({
      where: {
        id: receiptId, customerId, classification: "salary", journal: { isNot: null },
        selectedMonth: month ?? { not: null },
      },
      include: { cycle: { select: { month: true, status: true } } },
    });
    if (!receipt) throw new AuthError("RESOURCE_NOT_FOUND");
    if (month ? receipt.cycle?.month !== month || receipt.cycle.status !== "queued" : receipt.cycle !== null) {
      throw new AuthError("STALE_CONFIGURATION");
    }
    const rules = await tx.splitRule.findMany({
      where: { customerId, status: "active", archivedAt: null, destination: { archivedAt: null } },
      orderBy: ruleOrder, include: { destination: true },
    });
    const { available: balance } = await salaryBalance(tx, customerId);
    const payoutsEnabled = await canDispatchPayouts(tx, payoutGate);
    const supported = new Set<string>();
    if (payoutsEnabled) {
      const candidates = rules.filter(rule => rule.destination.kind === "beneficiary");
      if (candidates.length) {
        const revisions = await tx.splitRuleRevision.findMany({
          where: { customerId, OR: candidates.map(rule => ({ ruleId: rule.id, number: rule.revision })),
            recipient: { bankCode: sandboxPayoutBank.code } },
          select: { ruleId: true },
        });
        for (const { ruleId } of revisions) supported.add(ruleId);
      }
    }
    const calculation = calculateAllocations(receipt.amountMinor, balance, rules.map((rule) => ({
      ...rule, destinationKind: rule.destination.kind,
    })), payoutsEnabled ? "payout" : "execution", (rule, amount) =>
      !supported.has(rule.id) ? "beneficiary_unavailable" : payoutAmountAllowed(amount) ? null : "payout_limit");
    const rows = calculation.outcomes.map(({ rule, requested, actual, reason, availableMinor }, index) => ({
      ruleId: rule.id, revision: rule.revision, ruleName: rule.name, destinationId: rule.destinationId,
      destinationName: rule.destination.name, destinationKind: rule.destination.kind, position: index + 1,
      priority: rule.priority, fixedMinor: rule.fixedMinor, basisPoints: rule.basisPoints,
      requestedMinor: requested, actualMinor: actual, reason, availableMinor,
    }));
    const expectedWallet = rows.reduce((sum, row) => row.destinationKind === "wallet" ? sum + row.actualMinor : sum, 0n);
    const dto = { source: source(receipt), allocatedMinor: String(calculation.allocated),
      remainderMinor: String(calculation.remainder), walletAllocatedMinor: String(expectedWallet),
      beneficiaryTransferredMinor: String(calculation.allocated - expectedWallet), outcomes: rows.map(showOutcome) };
    const fingerprint = createHash("sha256").update(JSON.stringify([
      dto, payoutsEnabled, rules.map((rule) => [rule.id, rule.revision, rule.destination.revision]),
      // biome-ignore lint/complexity/useMathMinMax: Amounts must stay in bigint kobo.
      String(balance < receipt.amountMinor ? balance : receipt.amountMinor),
    ])).digest("hex");
    return { dto, receipt, rows, calculation, fingerprint, payoutsEnabled };
  }

  async function post(tx: Prisma.TransactionClient, review: Awaited<ReturnType<typeof proposal>>, now: Date, trigger: "automatic" | "manual") {
    const { receipt, calculation } = review;
    const id = randomUUID();
    const planned = review.payoutsEnabled && review.rows.some((row) => row.destinationKind === "beneficiary" && row.actualMinor > 0n);
    await tx.splitExecution.create({ data: {
      id, customerId: receipt.customerId, receiptId: receipt.id, month: review.dto.source.month, trigger,
      executedAt: now, claimedAt: calculation.allocated > 0n ? now : null,
      allocatedMinor: planned ? 0n : calculation.allocated, originalMinor: receipt.amountMinor,
      status: planned ? "pending" : calculation.status,
    } });
    const rows = review.rows.map((outcome) => ({
      id: randomUUID(), executionId: id, customerId: receipt.customerId, ...outcome,
      planned, ...(planned ? { actualMinor: 0n, reason: null } : {}),
    }));
    if (rows.length) await tx.splitOutcome.createMany({ data: rows });
    if (planned) {
      await advanceSplit(tx, id, eligibility, now);
    } else if (calculation.allocated > 0n) {
      await tx.$executeRaw`
        SELECT "sandbox"."post_wallet_allocation"(id)
        FROM "sandbox"."SplitOutcome"
        WHERE "executionId" = ${id}::uuid AND "actualMinor" > 0
        ORDER BY position
      `;
    }
    if (trigger === "automatic") {
      await tx.salaryCycle.update({
        where: { customerId_month: { customerId: receipt.customerId, month: review.dto.source.month } },
        data: { status: "completed", retryAt: null },
      });
      const additional = await tx.salaryReceipt.findMany({
        where: { customerId: receipt.customerId, classification: "salary", selectedMonth: review.dto.source.month, id: { not: receipt.id } },
        select: { id: true },
      });
      for (const extra of additional) await enqueueAdditionalSalary(tx, receipt.customerId, extra.id, now);
    }
    const saved = await tx.splitExecution.findUniqueOrThrow({ where: { id }, include: detail });
    const result = presentRun(saved, receipt.paidAt);
    await enqueueSplitNotices(tx, receipt.customerId, result, now);
    return result;
  }

  async function present(runs: Awaited<ReturnType<typeof records>>) {
    if (!runs.length) return [];
    const receipts = await db.salaryReceipt.findMany({
      where: { OR: runs.map(({ receiptId, customerId }) => ({ id: receiptId, customerId })) },
      select: { id: true, paidAt: true },
    });
    const byId = new Map(receipts.map((receipt) => [receipt.id, receipt]));
    return runs.map((run) => {
      const receipt = byId.get(run.receiptId);
      if (!receipt) throw new AuthError("CONFIGURATION_UNAVAILABLE");
      return presentRun(run, receipt.paidAt);
    });
  }

  const records = (where: Prisma.SplitExecutionWhereInput, take: number, after?: string) =>
    db.splitExecution.findMany({
      where, include: detail, orderBy: [...runOrder], take, ...(after ? { cursor: { id: after }, skip: 1 } : {}),
    });

  return {
    receipts(actor: ConfigurationActor, { after, limit }: { after?: string; limit: number }) {
      return configurationWrite(db, actor, async (tx, now) => {
        await ensureOwner(tx, actor.customerId, now);
        if ((await salaryBalance(tx, actor.customerId)).available <= 0n) return { items: [], nextCursor: null };
        if (after && !await tx.salaryReceipt.findFirst({ where: { id: after, customerId: actor.customerId } })) {
          throw new AuthError("RESOURCE_NOT_FOUND");
        }
        // Keep the receipt cursor scoped to this owner and discard every attempted run before paging.
        const rows = await tx.$queryRaw<{ id: string; amountMinor: bigint; paidAt: Date; selectedMonth: string }[]>`
          SELECT r.id, r."amountMinor", r."paidAt", r."selectedMonth" FROM "sandbox"."SalaryReceipt" r
          JOIN "sandbox"."LedgerJournal" l ON l."receiptId" = r.id AND l."customerId" = r."customerId"
          WHERE r."customerId" = ${actor.customerId}::uuid AND r.classification = 'salary' AND r."selectedMonth" IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM "sandbox"."SalaryCycle" c WHERE c."receiptId" = r.id)
            AND NOT EXISTS (SELECT 1 FROM "sandbox"."SplitExecution" e WHERE e."receiptId" = r.id)
            AND (${after ?? null}::uuid IS NULL OR (r."creditedAt", r.id) > (
              SELECT c."creditedAt", c.id FROM "sandbox"."SalaryReceipt" c
              WHERE c.id = ${after ?? null}::uuid AND c."customerId" = r."customerId"
            ))
          ORDER BY r."creditedAt", r.id LIMIT ${limit + 1}
        `;
        return { items: rows.slice(0, limit).map(source), nextCursor: rows.length > limit ? rows[limit - 1].id : null };
      });
    },
    review(actor: ConfigurationActor, receiptId: string) {
      return configurationWrite(db, actor, async (tx, now) => {
        const access = await ensureOwner(tx, actor.customerId, now);
        const request = await proposal(tx, actor.customerId, receiptId);
        if (request.calculation.allocated === 0n) return executionReview.parse({ ...request.dto, reviewId: null, expiresAt: null });
        const expiresAt = new Date(now.getTime() + reviewLifetimeMs);
        const { id } = await tx.configurationReview.create({ data: {
          customerId: actor.customerId, sessionDigest: actor.sessionDigest, subjectId: receiptId, operation: "run_now",
          expiresAt, proposal: { fingerprint: request.fingerprint, stamp: access.stamp },
        }, select: { id: true } });
        return executionReview.parse({ ...request.dto, reviewId: id, expiresAt: expiresAt.toISOString() });
      });
    },
    async confirm(actor: ConfigurationActor, input: RunNowConfirmation, ip: string) {
      const scope = { id: input.reviewId, subjectId: input.receiptId, operations: ["run_now"] };
      const review = await ownedReview(db, actor, scope, new Date());
      const version = review.consumedAt ? undefined : await auth.verifyCurrentPassword(actor.customerId, input.password, ip);
      return configurationWrite(db, actor, async (tx, now) => {
        const current = await ownedReview(tx, actor, scope, now);
        if (current.consumedAt) {
          const recorded = executionResult.parse(current.result);
          const execution = await tx.splitExecution.findFirstOrThrow({
            where: { id: recorded.id, customerId: actor.customerId }, include: detail,
          });
          return presentRun(execution, new Date(recorded.source.paidAt));
        }
        const access = await ensureOwner(tx, actor.customerId, now);
        const snapshot = current.proposal as { fingerprint?: string; stamp?: string } | null;
        if (access.credentialVersion !== version || access.stamp !== snapshot?.stamp) throw new AuthError("REVIEW_REQUIRED");
        const request = await proposal(tx, actor.customerId, input.receiptId);
        if (request.fingerprint !== snapshot.fingerprint || request.calculation.allocated === 0n) {
          throw new AuthError("STALE_CONFIGURATION");
        }
        const result = await post(tx, request, now, "manual");
        await consumeReview(tx, current.id, result, now);
        return result;
      });
    },
    async recover(customerId?: string) {
      const due = await db.salaryCycle.findMany({
        where: { customerId, status: "queued", OR: [{ retryAt: null }, { retryAt: { lte: new Date() } }] },
        select: { ...receiptLink, month: true }, orderBy: [{ createdAt: "asc" }, { customerId: "asc" }], take: 8,
      });
      const counts = { completed: 0, deferred: 0, failed: 0 };
      for (const task of due) {
        try {
          const outcome = await db.$transaction(async (tx) => {
            const [customer] = await tx.$queryRaw<{ disabledAt: Date | null; recoveryPendingAt: Date | null }[]>`
              SELECT "disabledAt", "recoveryPendingAt" FROM "sandbox"."Customer"
              WHERE id = ${task.customerId}::uuid FOR UPDATE
            `;
            const key = { customerId: task.customerId, month: task.month };
            const cycle = await tx.salaryCycle.findUnique({ where: { customerId_month: key } });
            const now = new Date();
            if (!cycle?.receiptId || cycle.status !== "queued" || (cycle.retryAt && cycle.retryAt > now)) return null;
            const access = await lockedEligibility(tx, task.customerId, eligibility, now);
            const account = await tx.salaryAccount.findUnique({ where: { customerId: task.customerId }, select: { status: true } });
            const conflict = await tx.beneficiaryPayout.findFirst({
              where: { customerId: task.customerId, issue: "conflicting_provider_outcome" }, select: { outcomeId: true },
            });
            if (!customer || customer.disabledAt || (!access.executeSplits && !access.checking) || account?.status !== "active" || conflict) {
              await tx.salaryCycle.update({ where: { customerId_month: key }, data: { status: "blocked", retryAt: null } });
              return "deferred" as const;
            }
            if (customer.recoveryPendingAt || access.checking) {
              await tx.salaryCycle.update({ where: { customerId_month: key }, data: { retryAt: new Date(now.getTime() + 60_000) } });
              return "deferred" as const;
            }
            await post(tx, await proposal(tx, task.customerId, cycle.receiptId, cycle.month), now, "automatic");
            return "completed" as const;
          });
          if (outcome) counts[outcome] += 1;
        } catch {
          counts.failed += 1;
          await db.salaryCycle.updateMany({
            where: { customerId: task.customerId, month: task.month, status: "queued" },
            data: { retryAt: new Date(Date.now() + 60_000) },
          });
        }
      }
      return counts;
    },
    async history(actor: ConfigurationActor, query: { after?: string; limit: number; ruleId?: string; walletId?: string }) {
      const where = { customerId: actor.customerId, ...(query.ruleId || query.walletId ? {
        outcomes: { some: { ruleId: query.ruleId, destinationId: query.walletId } },
      } : {}) };
      if (query.after && !await db.splitExecution.findFirst({ where: { ...where, id: query.after }, select: { id: true } })) {
        throw new AuthError("RESOURCE_NOT_FOUND");
      }
      const rows = await records(where, query.limit + 1, query.after);
      return { items: await present(rows.slice(0, query.limit)), nextCursor: rows.length > query.limit ? rows[query.limit - 1].id : null };
    },
    async read(actor: ConfigurationActor, id: string) {
      const [result] = await present(await records({ id, customerId: actor.customerId }, 1));
      if (!result) throw new AuthError("RESOURCE_NOT_FOUND");
      return result;
    },
    async dashboard(actor: ConfigurationActor, fromMonth?: string) {
      const [[latest], chart] = await Promise.all([
        records({ customerId: actor.customerId }, 1).then(present),
        createTransactions(db).monthlyAllocations(actor.customerId, fromMonth),
      ]);
      return { latest: latest ?? null, ...chart };
    },
  };
}
