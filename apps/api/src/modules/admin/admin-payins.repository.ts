import type { Prisma, SalaryReceipt } from "../../generated/prisma/client.ts";
import { recordAdminAudit } from "./admin-auth.service.ts";

export async function linkAdminPayIn(tx: Prisma.TransactionClient, receipt: SalaryReceipt, providerAccountId: string | null) {
  if (!providerAccountId) return;
  // Salary intake already holds the same customer lock as admin confirmation.
  const run = await tx.adminPayIn.findFirst({ where: {
    customerId: receipt.customerId, providerAccountId, receiptId: null, failedAt: null,
    amountMinor: receipt.amountMinor, initiatedAt: { lte: receipt.paidAt },
  }, select: { id: true, review: { select: { adminId: true } } } });
  if (!run) return;
  await tx.adminPayIn.update({ where: { id: run.id }, data: { receiptId: receipt.id } });
  await recordAdminAudit(tx, { adminId: run.review.adminId, targetId: run.id, requestId: receipt.id,
    action: "pay_in_attributed", outcome: "confirmed" });
}
