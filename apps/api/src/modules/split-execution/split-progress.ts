import type { Prisma } from "../../generated/prisma/client.ts";
import { maximumPayoutMinor, minimumPayoutMinor, sandboxPayoutBank } from "../../infrastructure/payments/paystack-payouts.ts";
import { lockedEligibility, type EligibilitySettings } from "../destinations/configuration-eligibility.ts";
import { salaryBalance } from "./ledger-balances.ts";

export type DispatchGate = boolean | ((tx: Prisma.TransactionClient) => Promise<boolean>);

export function canDispatchPayouts(tx: Prisma.TransactionClient, gate: DispatchGate) {
  return typeof gate === "function" ? gate(tx) : gate;
}

export const outcomeProgress = {
  orderBy: { position: "asc" },
  include: { resolution: true, payout: true },
} as const;

export async function lockSplitCustomer(tx: Prisma.TransactionClient, customerId: string) {
  const [owner] = await tx.$queryRaw<{ disabledAt: Date | null; recoveryPendingAt: Date | null }[]>`
    SELECT "disabledAt", "recoveryPendingAt" FROM "sandbox"."Customer" WHERE id = ${customerId}::uuid FOR UPDATE
  `;
  return owner;
}

export async function splitAccess(tx: Prisma.TransactionClient, customerId: string, eligibility: EligibilitySettings, now: Date) {
  const owner = await lockSplitCustomer(tx, customerId);
  if (!owner || owner.disabledAt) return { allowed: false, checking: false };
  if (owner.recoveryPendingAt) return { allowed: false, checking: true };
  const access = await lockedEligibility(tx, customerId, eligibility, now);
  const account = await tx.salaryAccount.findUnique({ where: { customerId }, select: { status: true } });
  const conflict = await tx.beneficiaryPayout.findFirst({
    where: { customerId, issue: "conflicting_provider_outcome" }, select: { outcomeId: true },
  });
  return { allowed: access.executeSplits && account?.status === "active" && !conflict, checking: access.checking || Boolean(conflict) };
}

export async function approvedDestination(tx: Prisma.TransactionClient, outcome: {
  customerId: string; ruleId: string; revision: number; destinationId: string; destinationKind: string;
}) {
  const current = await tx.splitRule.findFirst({
    where: { id: outcome.ruleId, customerId: outcome.customerId, status: "active",
      archivedAt: null, destinationId: outcome.destinationId, destination: { archivedAt: null, kind: outcome.destinationKind } },
    select: { revision: true },
  });
  if (!current || current.revision < outcome.revision) return null;
  if (current.revision > outcome.revision) {
    const chain = await tx.splitRuleRevision.findMany({
      where: { customerId: outcome.customerId, ruleId: outcome.ruleId,
        number: { gte: outcome.revision, lte: current.revision } },
      orderBy: { number: "asc" },
      select: { destinationId: true, status: true, fixedMinor: true, basisPoints: true, priority: true, recipientNumber: true },
    });
    const [original] = chain;
    if (chain.length !== current.revision - outcome.revision + 1 || !original || chain.some(row =>
      row.status !== "active" || row.destinationId !== original.destinationId || row.recipientNumber !== original.recipientNumber ||
      row.fixedMinor !== original.fixedMinor || row.basisPoints !== original.basisPoints || row.priority !== original.priority
    )) return null;
  }
  return tx.splitRuleRevision.findUnique({
    where: { customerId_ruleId_number: { customerId: outcome.customerId, ruleId: outcome.ruleId, number: outcome.revision } },
    select: { recipient: true },
  });
}

export function payoutAmountAllowed(amount: bigint) {
  return amount >= minimumPayoutMinor && amount <= maximumPayoutMinor;
}

export async function advanceSplit(
  tx: Prisma.TransactionClient, executionId: string, eligibility: EligibilitySettings, now: Date,
) {
  const run = await tx.splitExecution.findUniqueOrThrow({ where: { id: executionId }, include: { outcomes: outcomeProgress } });
  const access = await splitAccess(tx, run.customerId, eligibility, now);
  let remaining = run.originalMinor;
  let { available } = await salaryBalance(tx, run.customerId);
  for (const outcome of run.outcomes) {
    const { requestedMinor, payout, resolution } = outcome;
    if (payout) {
      if (payout.status === "pending" || payout.status === "retrying") return;
      if (payout.status === "confirmed" || payout.status === "reversed") remaining -= requestedMinor;
      continue;
    }
    if (resolution) {
      if (!resolution.reason) remaining -= requestedMinor;
      continue;
    }

    if (access.checking) return "waiting";
    const approved = access.allowed && await approvedDestination(tx, outcome);
    // biome-ignore lint/complexity/useMathMinMax: Amounts must stay in bigint kobo.
    const room = available < remaining ? available : remaining;
    let reason: string | null = null;
    if (!approved) reason = "authorization_changed";
    else if (requestedMinor === 0n) reason = "rounded_to_zero";
    else if (requestedMinor > room) reason = "insufficient_funds";
    else if (outcome.destinationKind === "beneficiary") {
      if (approved.recipient?.bankCode !== sandboxPayoutBank.code) reason = "beneficiary_unavailable";
      else if (!payoutAmountAllowed(requestedMinor)) reason = "payout_limit";
      else {
        await tx.beneficiaryPayout.create({ data: {
          outcomeId: outcome.id, customerId: run.customerId, reference: `psp-${outcome.id}`,
          amountMinor: requestedMinor, createdAt: now, dueAt: now,
        } });
        return;
      }
    }
    await tx.splitResolution.create({ data: {
      outcomeId: outcome.id, customerId: run.customerId, availableMinor: room, reason, resolvedAt: now,
    } });
    if (!reason) {
      await tx.$executeRaw`SELECT "sandbox"."post_wallet_allocation"(${outcome.id}::uuid)`;
      available -= requestedMinor;
      remaining -= requestedMinor;
    }
  }
}
