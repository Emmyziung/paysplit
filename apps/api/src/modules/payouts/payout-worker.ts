import { randomUUID } from "node:crypto";
import type { BeneficiaryPayout, Prisma, PrismaClient } from "../../generated/prisma/client.ts";
import { PaystackPayoutError, type PayoutProvider, type PayoutRecipient, sandboxPayoutBank, type VerifiedPayout } from "../../infrastructure/payments/paystack-payouts.ts";
import type { EligibilitySettings } from "../destinations/configuration-eligibility.ts";
import type { recipientEncryption } from "../destinations/recipient-encryption.ts";
import { enqueueNotice } from "../notifications/events.ts";
import { flagLateClosureFunds } from "../customer-settings/closure-state.ts";
import { notifySplitProgress } from "../split-execution/split-execution.service.ts";
import { advanceSplit, approvedDestination, canDispatchPayouts, type DispatchGate, lockSplitCustomer, splitAccess } from "../split-execution/split-progress.ts";

const minute = 60_000;
const leaseTime = 2 * minute;
const settlementCheckDelay = 24 * 60 * minute;
const rejected = new Set(["failed", "abandoned", "blocked", "rejected"]);
type Event = "transfer.success" | "transfer.failed" | "transfer.reversed";
type Work = Pick<BeneficiaryPayout, "outcomeId" | "customerId"> & { leaseId: string };
type Result =
  | { kind: "verified"; result: VerifiedPayout }
  | { kind: "failed"; issue: string }
  | { kind: "defer"; issue?: string };
type WorkerOptions = {
  enabled: DispatchGate; clock?: () => Date; report?: (issue: string) => void;
};

function binding(payout: BeneficiaryPayout): PayoutRecipient | null {
  if (payout.providerRecipientId === null || !payout.providerRecipientCode) return null;
  return { id: Number(payout.providerRecipientId), code: payout.providerRecipientCode };
}

function matches(payout: BeneficiaryPayout, result: VerifiedPayout) {
  const recipient = binding(payout);
  return recipient && result.reference === payout.reference && result.amountMinor === payout.amountMinor &&
    result.recipientId === recipient.id && (!result.recipientCode || result.recipientCode === recipient.code) &&
    (!payout.providerTransferCode || result.code === payout.providerTransferCode);
}

function recordAttempt(tx: Prisma.TransactionClient, payout: BeneficiaryPayout, leaseId: string, action: string) {
  return tx.configurationAudit.createMany({ data: {
    customerId: payout.customerId, subjectId: payout.outcomeId, revision: Math.max(1, payout.attempts),
    requestId: leaseId, action,
  } });
}

export function payoutWorker(
  db: PrismaClient, eligibility: EligibilitySettings, provider: PayoutProvider,
  encryption: NonNullable<ReturnType<typeof recipientEncryption>>, options: WorkerOptions,
) {
  const now = options.clock ?? (() => new Date());

  function owned<T>(work: Work, operation: (tx: Prisma.TransactionClient, payout: BeneficiaryPayout) => Promise<T>) {
    return db.$transaction(async (tx) => {
      await lockSplitCustomer(tx, work.customerId);
      // The webhook can move dueAt during a verification. Lock the event version before writing a result.
      await tx.$queryRaw`SELECT "outcomeId" FROM "sandbox"."BeneficiaryPayout" WHERE "outcomeId" = ${work.outcomeId}::uuid FOR UPDATE`;
      const item = await tx.beneficiaryPayout.findUniqueOrThrow({ where: { outcomeId: work.outcomeId } });
      if (item.leaseId !== work.leaseId || !item.leasedUntil || item.leasedUntil <= now()) return undefined;
      return operation(tx, item);
    });
  }

  function authorize(work: Work, dispatch?: { recipient: PayoutRecipient; eventVersion: number }) {
    return owned(work, async (tx, item) => {
      if (!await canDispatchPayouts(tx, options.enabled)) return { kind: "paused" } as const;
      const access = await splitAccess(tx, item.customerId, eligibility, now());
      if (access.checking) return { kind: "checking" } as const;
      const outcome = await tx.splitOutcome.findUniqueOrThrow({ where: { id: item.outcomeId } });
      const revision = access.allowed ? await approvedDestination(tx, outcome) : null;
      if (revision?.recipient?.bankCode !== sandboxPayoutBank.code) return { kind: "changed" } as const;
      if (dispatch) {
        if (item.eventVersion !== dispatch.eventVersion) return { kind: "readback" } as const;
        const { recipient } = dispatch;
        const previous = binding(item);
        if (previous && (recipient.id !== previous.id || recipient.code !== previous.code)) {
          return { kind: "mismatch" } as const;
        }
        const attempted = await tx.beneficiaryPayout.update({ where: { outcomeId: item.outcomeId }, data: {
          attempts: { increment: 1 }, providerRecipientId: BigInt(recipient.id), providerRecipientCode: recipient.code,
        } });
        await recordAttempt(tx, attempted, work.leaseId, "payout_submitted");
      }
      return { kind: "allowed", approved: revision.recipient } as const;
    });
  }

  async function examine(work: Work, item: BeneficiaryPayout): Promise<Result> {
    let recipient = binding(item);
    if (item.attempts || item.eventVersion) {
      const observed = await provider.verify(item.reference);
      if (observed) return { kind: "verified", result: observed };
      if (item.attempts >= 2 || item.providerTransferCode || item.eventVersion || item.status === "confirmed") {
        return { kind: "defer", issue: "transfer_not_found" };
      }
    }
    const permission = await authorize(work);
    if (permission?.kind !== "allowed") {
      if (permission?.kind === "changed" && item.attempts === 0) return { kind: "failed", issue: "authorization_changed" };
      return { kind: "defer", issue: permission?.kind === "changed" ? "authorization_changed" : undefined };
    }
    if (!recipient) {
      const approved = permission.approved;
      const account = encryption.decrypt(item.customerId, approved.bankCode, approved.encryptedAccount);
      recipient = await provider.recipient(approved.bankCode, account);
    }
    const dispatch = await authorize(work, { recipient, eventVersion: item.eventVersion });
    if (dispatch?.kind !== "allowed") {
      if (dispatch?.kind === "changed" && item.attempts === 0) return { kind: "failed", issue: "authorization_changed" };
      return { kind: "defer", issue: dispatch?.kind === "mismatch" ? "provider_mismatch" : undefined };
    }

    let refused = false;
    try {
      const code = await provider.submit(item.reference, item.amountMinor, recipient);
      await owned(work, (tx, leased) => tx.beneficiaryPayout.update({
        where: { outcomeId: leased.outcomeId }, data: { providerTransferCode: code },
      }));
    } catch (error) {
      refused = error instanceof PaystackPayoutError && error.disposition === "refused";
      if (error instanceof PaystackPayoutError && error.disposition === "mismatch") {
        return { kind: "defer", issue: "provider_mismatch" };
      }
    }
    const result = await provider.verify(item.reference);
    if (result) return { kind: "verified", result };
    if (refused && item.attempts === 0) return { kind: "failed", issue: "provider_refused" };
    return { kind: "defer" };
  }

  // The caller holds the customer lock. Keep continuation independent of provider readback.
  async function continueAfterPayout(tx: Prisma.TransactionClient, outcomeId: string, stamp: Date) {
    const outcome = await tx.splitOutcome.findUniqueOrThrow({ where: { id: outcomeId }, select: { executionId: true } });
    const state = await advanceSplit(tx, outcome.executionId, eligibility, stamp);
    await notifySplitProgress(tx, outcome.executionId, stamp);
    await tx.beneficiaryPayout.update({ where: { outcomeId }, data: {
      resumeAt: state === "waiting" ? new Date(stamp.getTime() + minute) : null,
    } });
  }

  async function apply(work: Work, version: number, result: Result) {
    return owned(work, async (tx, item) => {
      const stamp = now();
      const delay = Math.min(60, 2 ** Math.min(item.checks, 6)) * minute;
      const dueAt = new Date(stamp.getTime() + delay);
      const release = { leaseId: null, leasedUntil: null, checks: { increment: 1 } } as const;
      const where = { outcomeId: item.outcomeId };
      const notice = { customerId: item.customerId, eventKey: item.outcomeId, resourceId: item.outcomeId, createdAt: stamp };
      if (item.eventVersion !== version) {
        await tx.beneficiaryPayout.update({ where, data: { ...release, dueAt: stamp } });
        return { state: "pending" } as const;
      }
      let outcome = result;
      const checked = result.kind === "verified" ? result.result : null;
      const wasOpen = item.status === "pending" || item.status === "retrying";
      if (checked && !matches(item, checked)) {
        outcome = { kind: "defer", issue: "provider_mismatch" };
      } else if (checked && rejected.has(checked.status) && wasOpen) {
        outcome = { kind: "failed", issue: checked.status === "failed" ? "provider_failed" : "provider_approval" };

      } else if (checked && item.status === "failed" && ["success", "reversed"].includes(checked.status)) {
        outcome = { kind: "defer", issue: "conflicting_provider_outcome" };
      }
      if (outcome.kind === "failed" && item.eventVersion > 0) {
        const success = await tx.providerEvent.findFirst({
          where: { provider: "paystack", reference: item.reference, type: "transfer.success" },
          select: { reference: true },
        });
        if (success || item.reversalSignalled) outcome = { kind: "defer", issue: "provider_mismatch" };
      }
      if (outcome.kind === "failed") {
        await tx.beneficiaryPayout.update({ where, data: {
          ...release, status: "failed", issue: outcome.issue, dueAt: null,
          ...(checked ? { providerTransferCode: checked.code, merchantFeeMinor: checked.merchantFeeMinor } : {}),
        } });
        await recordAttempt(tx, item, work.leaseId, `payout_${outcome.issue}`);
        await enqueueNotice(tx, { ...notice, kind: "payout_failed" });
      } else if (outcome.kind === "verified" && ["success", "reversed"].includes(outcome.result.status) &&
          (wasOpen || item.status === "confirmed" || item.status === "reversed") &&
          (!item.reversalSignalled || outcome.result.status === "reversed" || item.status === "confirmed")) {
        const { code, merchantFeeMinor } = outcome.result;
        const refunded = outcome.result.status === "reversed";
        const needsRecheck = !refunded && item.reversalSignalled;
        const scheduledCheck = !refunded && wasOpen ? new Date(stamp.getTime() + settlementCheckDelay) : null;
        await tx.beneficiaryPayout.update({ where, data: {
          ...release, providerTransferCode: code, merchantFeeMinor, issue: null,
          dueAt: needsRecheck ? dueAt : scheduledCheck,
        } });
        await tx.$executeRaw`SELECT "sandbox"."post_payout"(${item.outcomeId}::uuid, ${refunded}, ${stamp})`;
        if (wasOpen || (refunded && item.status !== "reversed")) {
          await recordAttempt(tx, item, work.leaseId, refunded ? "payout_reversed" : "payout_settled");
          await enqueueNotice(tx, { ...notice, kind: refunded ? "payout_reversed" : "payout_settled" });
          if (refunded) await flagLateClosureFunds(tx, { customerId: item.customerId, subjectId: item.outcomeId, now: stamp });
        }
      } else {
        const status = outcome.kind === "verified" ? outcome.result.status : null;
        const issue = outcome.kind === "defer" ? outcome.issue : status && ["otp", "received"].includes(status)
          ? "provider_approval" : status && !["pending", "success", "reversed"].includes(status) ? "unexpected_status" : undefined;
        const report = issue ?? (item.checks >= 8 && wasOpen ? "payout_unresolved" : undefined);
        await tx.beneficiaryPayout.update({ where, data: {
          ...release, dueAt, issue: item.issue === "conflicting_provider_outcome" ? item.issue : report ?? null, status: wasOpen && item.attempts ? "retrying" : item.status,
          ...(outcome.kind === "verified" ? { providerTransferCode: outcome.result.code, merchantFeeMinor: outcome.result.merchantFeeMinor } : {}),
        } });
        if (item.status === "pending" && item.attempts) await enqueueNotice(tx, { ...notice, kind: "payout_retrying" });
        if (item.attempts && (item.checks === 0 || report && item.issue !== report)) {
          await recordAttempt(tx, item, work.leaseId, report ? `payout_${report}` : "payout_awaiting_verification");
        }
        return { state: "pending", report } as const;
      }
      if (wasOpen) await continueAfterPayout(tx, item.outcomeId, stamp);
      return { state: "resolved", report: outcome.kind === "failed" && outcome.issue === "provider_approval" ? outcome.issue : undefined } as const;
    });
  }

  return {
    enqueue(type: Event, reference: string) {
      return db.$transaction(async (tx) => {
        const event = await tx.providerEvent.createMany({ data: { provider: "paystack", type, reference }, skipDuplicates: true });
        if (!event.count) return;
        await tx.beneficiaryPayout.updateMany({
          where: { reference, status: type === "transfer.reversed" ? { not: "reversed" }
            : { in: type === "transfer.success" ? ["pending", "retrying", "failed"] : ["pending", "retrying"] } },
          data: { dueAt: now(), eventVersion: { increment: 1 }, ...(type === "transfer.reversed" ? { reversalSignalled: true } : {}) },
        });
      });
    },
    async recover(customerId?: string) {
      const stamp = now();
      const counts = { resolved: 0, pending: 0, errors: 0 };
      const continuations = await db.beneficiaryPayout.findMany({
        where: { customerId, resumeAt: { lte: stamp } }, orderBy: [{ resumeAt: "asc" }, { outcomeId: "asc" }], take: 2,
        select: { customerId: true, outcomeId: true, resumeAt: true },
      });
      for (const row of continuations) {
        try {
          await db.$transaction(async tx => {
            await lockSplitCustomer(tx, row.customerId);
            const due = await tx.beneficiaryPayout.findFirst({
              where: { outcomeId: row.outcomeId, resumeAt: { lte: stamp } }, select: { outcomeId: true },
            });
            if (due) await continueAfterPayout(tx, due.outcomeId, now());
          });
        } catch {
          counts.errors++;
          options.report?.("payout_continuation_error");
          await db.beneficiaryPayout.updateMany({
            where: { outcomeId: row.outcomeId, resumeAt: row.resumeAt },
            data: { resumeAt: new Date(now().getTime() + minute) },
          }).catch(() => options.report?.("payout_continuation_retry_error"));
        }
      }
      const due = { customerId, dueAt: { lte: stamp }, OR: [{ leasedUntil: null }, { leasedUntil: { lte: stamp } }] };
      const next = await db.beneficiaryPayout.findMany({ where: due, orderBy: [{ dueAt: "asc" }, { outcomeId: "asc" }], take: 2 });
      for (const payout of next) {
        const leaseId = randomUUID();
        const claim = await db.beneficiaryPayout.updateMany({ where: { ...due, outcomeId: payout.outcomeId },
          data: { leaseId, leasedUntil: new Date(stamp.getTime() + leaseTime) } });
        if (!claim.count) continue;
        const work = { outcomeId: payout.outcomeId, customerId: payout.customerId, leaseId };
        try {
          const item = await db.beneficiaryPayout.findUniqueOrThrow({ where: { outcomeId: work.outcomeId } });
          let outcome: Result;
          try {
            outcome = await examine(work, item);
          } catch (error) {
            outcome = { kind: "defer", issue: error instanceof PaystackPayoutError
              ? error.disposition === "mismatch" ? "provider_mismatch" : undefined : "payout_worker_error" };
          }
          const result = await apply(work, item.eventVersion, outcome);
          if (result) {
            counts[result.state] += 1;
            if (result.report) options.report?.(result.report);
          }
        } catch {
          // An expired lease leaves the original instruction available to the next worker.
          counts.errors += 1;
          options.report?.("payout_worker_error");
        }
      }
      return counts;
    },
  };
}
