import type { Prisma } from "../../generated/prisma/client.ts";
import { AuthError } from "../auth/auth.errors.ts";
import { auditConfiguration } from "../destinations/destinations.repository.ts";

export async function finalizeCustomerClosure(tx: Prisma.TransactionClient, input: {
  customerId: string; requestId: string; now: Date; credentialVersion?: number;
}) {
  const { customerId, requestId, now, credentialVersion } = input;
  const closed = await tx.customer.updateMany({
    where: { id: customerId, credentialVersion, disabledAt: null, recoveryPendingAt: null },
    data: { disabledAt: now, credentialVersion: { increment: 1 } },
  });
  if (!closed.count) throw new AuthError("UNAUTHENTICATED");
  await tx.customerSession.updateMany({ where: { customerId, revokedAt: null }, data: { revokedAt: now } });
  await auditConfiguration(tx, { customerId, requestId, sessionDigest: "" }, { id: customerId, revision: 1 }, "customer_closed");
}

// Provider-confirmed late credits and reversals must remain visible even after finalization.
// The caller holds the Customer lock. Any revoked session stays revoked.
export async function flagLateClosureFunds(tx: Prisma.TransactionClient, input: { customerId: string; subjectId: string; now: Date }) {
  const { customerId, subjectId, now } = input;
  const account = await tx.salaryAccount.findFirst({
    where: { customerId, closureRequestedAt: { not: null } }, select: { closureCompletedAt: true },
  });
  if (!account) return;
  const updated = await tx.salaryAccount.updateMany({
    where: { customerId, closureRequestedAt: { not: null } },
    data: { closureCompletedAt: null, closureDueAt: null, closureIssue: "funds" },
  });
  if (!updated.count) return;
  if (account.closureCompletedAt) await tx.customer.updateMany({
    where: { id: customerId, disabledAt: account.closureCompletedAt }, data: { disabledAt: null },
  });
  await tx.configurationAudit.createMany({ data: {
    customerId, subjectId, revision: 1, requestId: subjectId, action: "customer_closure_late_credit", createdAt: now,
  } });
}
