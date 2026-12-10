import type { Prisma, SalaryReceipt } from "../../generated/prisma/client.ts";
import { recordAdminAudit } from "./admin-auth.service.ts";

function pendingRun(tx: Prisma.TransactionClient, customerId: string, providerAccountId: string, amountMinor: bigint, at: Date) {
  return tx.adminPayIn.findFirst({ where: {
    customerId, providerAccountId, amountMinor, receiptId: null, failedAt: null, initiatedAt: { lte: at },
  }, select: { id: true, review: { select: { adminId: true } } } });
}

export async function linkAdminPayIn(tx: Prisma.TransactionClient, receipt: SalaryReceipt, providerAccountId: string | null) {
  if (!providerAccountId) return;
  // Salary intake already holds the same customer lock as admin confirmation.
  const run = await pendingRun(tx, receipt.customerId, providerAccountId, receipt.amountMinor, receipt.paidAt);
  if (!run) return;
  await tx.adminPayIn.update({ where: { id: run.id }, data: { receiptId: receipt.id } });
  await recordAdminAudit(tx, { adminId: run.review.adminId, targetId: run.id, requestId: receipt.id,
    action: "pay_in_attributed", outcome: "confirmed" });
}

export async function failAdminPayIn(tx: Prisma.TransactionClient, customerId: string, providerAccountId: string,
  failure: { amountMinor: bigint; attemptedAt: Date; reference: string }, now: Date) {
  const run = await pendingRun(tx, customerId, providerAccountId, failure.amountMinor, failure.attemptedAt);
  if (!run) return;
  await tx.adminPayIn.update({ where: { id: run.id }, data: {
    failedAt: now, failureReason: "Paystack confirmed that the test transfer failed.",
  } });
  await recordAdminAudit(tx, { adminId: run.review.adminId, targetId: run.id, requestId: failure.reference,
    action: "pay_in_failed", outcome: "failed" });
}
