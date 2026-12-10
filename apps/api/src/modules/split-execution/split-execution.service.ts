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

const receiptLink = { receiptId: true, customerId: true } as const;
const detail = { outcomes: { orderBy: { position: "asc" } } } as const;
const runOrder = [{ executedAt: "desc" }, { id: "desc" }] as const;

function source(receipt: { id: string; amountMinor: bigint; paidAt: Date; selectedMonth: string | null }) {
  if (!receipt.selectedMonth) throw new AuthError("REVIEW_REQUIRED");
  return { receiptId: receipt.id, amountMinor: String(receipt.amountMinor), paidAt: receipt.paidAt.toISOString(), month: receipt.selectedMonth };
}

function showOutcome(row: {
  ruleId: string; ruleName: string; destinationId: string; destinationName: string; destinationKind: string;
  priority: number; requestedMinor: bigint; actualMinor: bigint; reason: string | null; id?: string;
}) {
  return {
    ruleId: row.ruleId, ruleName: row.ruleName, destinationId: row.destinationId, destinationName: row.destinationName,
    destinationKind: row.destinationKind, priority: row.priority, requestedMinor: String(row.requestedMinor),
    actualMinor: String(row.actualMinor), reason: row.reason, transactionId: row.actualMinor > 0n ? row.id ?? null : null,
  };
}

export function createSplitExecution(db: PrismaClient, eligibility: EligibilitySettings, auth: Pick<AuthService, "verifyCurrentPassword">) {
  async function ensureOwner(tx: Prisma.TransactionClient, customerId: string, now: Date) {
    const access = await lockedEligibility(tx, customerId, eligibility, now);
    const account = await tx.salaryAccount.findUnique({ where: { customerId }, select: { status: true } });
    if (!access.executeSplits || account?.status !== "active") throw new AuthError("CAPABILITY_DENIED");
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
    const balance = BigInt(await salaryBalance(tx, customerId));
    const calculation = calculateAllocations(receipt.amountMinor, balance, rules.map((rule) => ({
      ...rule, destinationKind: rule.destination.kind,
    })));
    const rows = calculation.outcomes.map(({ rule, requested, actual, reason }, index) => ({
      ruleId: rule.id, revision: rule.revision, ruleName: rule.name, destinationId: rule.destinationId,
      destinationName: rule.destination.name, destinationKind: rule.destination.kind, position: index + 1,
      priority: rule.priority, fixedMinor: rule.fixedMinor, basisPoints: rule.basisPoints,
      requestedMinor: requested, actualMinor: actual, reason,
    }));
    const dto = { source: source(receipt), allocatedMinor: String(calculation.allocated),
      remainderMinor: String(calculation.remainder), outcomes: rows.map(showOutcome) };
    const fingerprint = createHash("sha256").update(JSON.stringify([
      dto, rules.map((rule) => [rule.id, rule.revision, rule.destination.revision]),
      String(balance < receipt.amountMinor ? balance : receipt.amountMinor),
    ])).digest("hex");
    return { dto, receipt, rows, calculation, fingerprint };
  }

  async function post(tx: Prisma.TransactionClient, review: Awaited<ReturnType<typeof proposal>>, now: Date, trigger: "automatic" | "manual") {
    const { receipt, calculation } = review;
    const id = randomUUID();
    await tx.splitExecution.create({ data: {
      id, customerId: receipt.customerId, receiptId: receipt.id, month: review.dto.source.month, trigger,
      executedAt: now, claimedAt: calculation.allocated > 0n ? now : null,
      allocatedMinor: calculation.allocated, originalMinor: receipt.amountMinor, status: calculation.status,
    } });
    const rows = review.rows.map((outcome) => ({
      id: randomUUID(), executionId: id, customerId: receipt.customerId, ...outcome,
    }));
    if (rows.length) await tx.splitOutcome.createMany({ data: rows });
    if (calculation.allocated > 0n) {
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
    }
    return executionResult.parse({
      ...review.dto, id, executedAt: now.toISOString(), trigger, status: calculation.status, outcomes: rows.map(showOutcome),
    });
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
      return executionResult.parse({
        id: run.id, source: source({ ...receipt, amountMinor: run.originalMinor, selectedMonth: run.month }), executedAt: run.executedAt.toISOString(), trigger: run.trigger, status: run.status,
        allocatedMinor: String(run.allocatedMinor), remainderMinor: String(run.originalMinor - run.allocatedMinor),
        outcomes: run.outcomes.map(showOutcome),
      });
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
        if (BigInt(await salaryBalance(tx, actor.customerId)) === 0n) return { items: [], nextCursor: null };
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
        if (current.consumedAt) return executionResult.parse(current.result);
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
            if (!customer || customer.disabledAt || (!access.executeSplits && !access.checking) || account?.status !== "active") {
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
    async dashboard(actor: ConfigurationActor) {
      const [latest] = await present(await records({ customerId: actor.customerId }, 1));
      const months = await db.$queryRaw<{ month: string; salaryReceivedMinor: string; walletAllocatedMinor: string }[]>`
        WITH months AS (
          SELECT to_char(date_trunc('month', now() AT TIME ZONE 'Africa/Lagos') - n * interval '1 month', 'YYYY-MM') AS month
          FROM generate_series(0, 8) n
        ), receipts AS (
          SELECT to_char(r."creditedAt" AT TIME ZONE 'Africa/Lagos', 'YYYY-MM') AS month, sum(r."amountMinor") AS amount
          FROM "sandbox"."SalaryReceipt" r JOIN "sandbox"."LedgerJournal" j ON j."receiptId" = r.id
          WHERE r."customerId" = ${actor.customerId}::uuid AND r.classification = 'salary' GROUP BY 1
        ), wallet AS (
          SELECT to_char("postedAt" AT TIME ZONE 'Africa/Lagos', 'YYYY-MM') AS month, sum("amountMinor") AS amount
          FROM "sandbox"."WalletAllocationEntry"
          WHERE "customerId" = ${actor.customerId}::uuid AND account = 'wallet_liability' GROUP BY 1
        )
        SELECT months.month, coalesce(receipts.amount, 0)::text AS "salaryReceivedMinor",
          coalesce(wallet.amount, 0)::text AS "walletAllocatedMinor"
        FROM months LEFT JOIN receipts USING (month) LEFT JOIN wallet USING (month) ORDER BY months.month
      `;
      return { latest: latest ?? null, months };
    },
  };
}
