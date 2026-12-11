import type { Prisma, PrismaClient } from "../../generated/prisma/client.ts";
import { SalaryProviderError, type paystackSalary } from "../../infrastructure/payments/paystack-salary.ts";
import type { recipientEncryption } from "../destinations/recipient-encryption.ts";
import { salaryEncryptionScope, type salaryRepository } from "../salary/salary.repository.ts";
import { lockSplitCustomer } from "../split-execution/split-progress.ts";
import { closureMoneyIssue } from "./closure.service.ts";
import { finalizeCustomerClosure } from "./closure-state.ts";

type Provider = Pick<NonNullable<ReturnType<typeof paystackSalary>>, "unassignForClosure" | "closureTransactions" | "verify">;
const minute = 60_000;
const reconciliationDelay = 5 * minute;
const leaseDuration = 2 * minute;
const maximumFailures = 4;

export function customerClosureWorker(
  db: PrismaClient, provider: Provider, salary: Pick<ReturnType<typeof salaryRepository>, "postDeposit">,
  encryption: NonNullable<ReturnType<typeof recipientEncryption>>, clock = () => new Date(),
) {
  return async () => {
    const now = clock();
    const candidate = await db.salaryAccount.findFirst({
      where: { closureDueAt: { lte: now }, customer: { disabledAt: null, recoveryPendingAt: null } },
      orderBy: { closureDueAt: "asc" }, select: { customerId: true, closureDueAt: true },
    });
    if (!candidate) return { status: "idle" } as const;
    const { customerId } = candidate;
    const due = new Date(now.getTime() + leaseDuration);
    const where = { customerId, closureDueAt: due };
    const claim = await db.$transaction(async (tx) => {
      const owner = await lockSplitCustomer(tx, customerId);
      if (!owner || owner.disabledAt || owner.recoveryPendingAt) return null;
      const account = await tx.salaryAccount.findFirst({ where: { customerId, closureDueAt: candidate.closureDueAt } });
      if (!account) return null;
      const issue = await closureMoneyIssue(tx, customerId);
      if (issue) {
        await tx.salaryAccount.update({ where: { customerId }, data: { closureDueAt: null, closureIssue: issue } });
        return null;
      }
      await tx.salaryAccount.update({ where: { customerId }, data: { closureDueAt: due } });
      return account;
    });
    if (!claim) return { status: "idle" } as const;

    function review(tx: Prisma.TransactionClient, issue: "funds" | "money_pending" | "provider") {
      return tx.salaryAccount.updateMany({ where, data: { closureDueAt: null, closureIssue: issue } });
    }

    try {
      if (!claim.providerAccountId || !claim.providerCustomerCode || !claim.accountDetails || !claim.activatedAt) {
        throw new SalaryProviderError("mismatch");
      }
      const { accountNumber } = encryption.decrypt(customerId, salaryEncryptionScope, claim.accountDetails);
      const assignment = { accountId: claim.providerAccountId, customerCode: claim.providerCustomerCode, accountNumber };
      if (!claim.closureUnassignedAt) {
        await provider.unassignForClosure(assignment);
        const confirmedAt = clock();
        const result = await db.salaryAccount.updateMany({
          where, data: { closureUnassignedAt: confirmedAt, closureDueAt: new Date(confirmedAt.getTime() + reconciliationDelay), closureAttempts: 0 },
        });
        return { status: result.count ? "unassigned" : "needs_review" } as const;
      }

      const rows = await provider.closureTransactions(assignment, claim.activatedAt);
      if (rows.some(({ status }) => !["success", "failed", "abandoned"].includes(status))) {
        throw new SalaryProviderError("transient");
      }
      const successful = rows.filter(({ status }) => status === "success");
      const existing = await db.salaryReceipt.findMany({
        where: { customerId, reference: { in: successful.map(({ reference }) => reference) } },
        select: { reference: true, amountMinor: true },
      });
      const posted = new Map(existing.map((row) => [row.reference, row.amountMinor]));
      for (const payment of successful) {
        const amount = BigInt(payment.amount);
        if (posted.get(payment.reference) === amount) continue;
        const verified = await provider.verify(payment.reference);
        if (typeof verified === "string" || "status" in verified || verified.providerCustomerCode !== assignment.customerCode ||
            verified.receiverAccountNumber !== assignment.accountNumber || (await salary.postDeposit(verified, amount)) !== "posted") {
          throw new SalaryProviderError("mismatch");
        }
        // A newly posted receipt fences this closure before any other provider call.
        return { status: "needs_review" } as const;
      }

      return await db.$transaction(async (tx) => {
        const owner = await lockSplitCustomer(tx, customerId);
        if (!owner || owner.disabledAt || owner.recoveryPendingAt) return { status: "idle" } as const;
        if (!await tx.salaryAccount.findFirst({ where, select: { customerId: true } })) return { status: "needs_review" } as const;
        const issue = await closureMoneyIssue(tx, customerId);
        if (issue) {
          await review(tx, issue);
          return { status: "needs_review" } as const;
        }
        const completedAt = clock();
        await finalizeCustomerClosure(tx, { customerId, requestId: customerId, now: completedAt });
        await tx.salaryAccount.updateMany({ where, data: { closureCompletedAt: completedAt, closureDueAt: null } });
        return { status: "closed" } as const;
      });
    } catch (error) {
      const attempts = claim.closureAttempts + 1;
      const exhausted = attempts >= maximumFailures || (error instanceof SalaryProviderError && error.outcome === "mismatch");
      await db.salaryAccount.updateMany({
        where, data: { closureAttempts: attempts, closureIssue: exhausted ? "provider" : null,
          closureDueAt: exhausted ? null : new Date(clock().getTime() + minute * attempts) },
      });
      return { status: exhausted ? "needs_review" : "retrying" } as const;
    }
  };
}
