import { approvalLifetimeMs } from "../onboarding/onboarding.domain.ts";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import type { paystackSalary } from "../../infrastructure/payments/paystack-salary.ts";
import { lockedEligibility, type EligibilitySettings } from "../destinations/configuration-eligibility.ts";
import type { recipientEncryption } from "../destinations/recipient-encryption.ts";
import { salaryEncryptionScope } from "./salary.repository.ts";

export function salaryProvisioning(
  db: PrismaClient, eligibility: EligibilitySettings,
  provider: Pick<NonNullable<ReturnType<typeof paystackSalary>>, "provision">, encryption: NonNullable<ReturnType<typeof recipientEncryption>>,
) {
  async function reserve(workflow: string, dueAt: Date) {
    await db.$executeRaw`
      INSERT INTO "sandbox"."SalaryAccount" ("customerId", "providerEmail", "dueAt")
      SELECT customer.id, customer.email, ${dueAt}
      FROM "sandbox"."Customer" customer
      JOIN "sandbox"."VerificationAttempt" attempt ON attempt."customerId" = customer.id
      LEFT JOIN "sandbox"."SalaryAccount" account ON account."customerId" = customer.id
      WHERE customer.country = 'NG' AND customer.phone IS NOT NULL
        AND customer."firstName" IS NOT NULL AND customer."lastName" IS NOT NULL
        AND customer."disabledAt" IS NULL AND customer."recoveryPendingAt" IS NULL
        AND attempt."workflowId" = ${workflow}::uuid AND attempt.country = 'NG'
        AND attempt.status = 'approved' AND attempt."supersededAt" IS NULL AND attempt."refreshAt" IS NULL
        AND attempt."reviewedAt" > ${new Date(dueAt.getTime() - approvalLifetimeMs)}
        AND account."customerId" IS NULL
      ORDER BY customer.id LIMIT 10
      FOR UPDATE OF customer SKIP LOCKED
      ON CONFLICT DO NOTHING
    `;
  }

  return async function provision() {
    const workflow = eligibility.workflows.NG;
    if (!workflow || !eligibility.nigeriaPayments) return { activated: 0, failed: 0 };
    const now = new Date();
    await reserve(workflow, now);
    const due = await db.salaryAccount.findMany({
      where: {
        status: "pending", dueAt: { lte: now },
        customer: { country: "NG", disabledAt: null, recoveryPendingAt: null, verificationAttempts: {
          some: { workflowId: workflow, country: "NG", status: "approved", supersededAt: null, refreshAt: null, reviewedAt: { gt: new Date(now.getTime() - approvalLifetimeMs) } },
        } },
      },
      orderBy: { dueAt: "asc" }, take: 2,
    });
    let activated = 0;
    let failed = 0;
    for (const item of due) {
      const lease = new Date(Date.now() + 60_000);
      const identity = await db.$transaction(async (tx) => {
        const [customer] = await tx.$queryRaw<{ firstName: string | null; lastName: string | null; phone: string | null }[]>`
          SELECT "firstName", "lastName", phone FROM "sandbox"."Customer" WHERE id = ${item.customerId}::uuid
          AND "disabledAt" IS NULL AND "recoveryPendingAt" IS NULL FOR UPDATE
        `;
        if (!customer?.firstName || !customer.lastName || !customer.phone ||
            !(await lockedEligibility(tx, item.customerId, eligibility, new Date())).provisionSalaryAccount) {
          await tx.salaryAccount.updateMany({
            where: { customerId: item.customerId, dueAt: item.dueAt, status: "pending" },
            data: { dueAt: new Date(Date.now() + 300_000) },
          });
          return null;
        }
        const claim = await tx.salaryAccount.updateMany({
          where: { customerId: item.customerId, status: "pending", dueAt: item.dueAt },
          data: { dueAt: lease, attempts: { increment: 1 } },
        });
        return claim.count ? { email: item.providerEmail, firstName: customer.firstName, lastName: customer.lastName, phone: customer.phone } : null;
      });
      if (!identity) continue;

      try {
        const result = await provider.provision(identity);
        const encrypted = encryption.encrypt(item.customerId, salaryEncryptionScope, {
          accountName: result.accountName, accountNumber: result.accountNumber,
        });
        const updated = await db.$transaction(async (tx) => {
          const [customer] = await tx.$queryRaw<{ id: string }[]>`
            SELECT id FROM "sandbox"."Customer" WHERE id = ${item.customerId}::uuid
            AND "disabledAt" IS NULL AND "recoveryPendingAt" IS NULL FOR UPDATE
          `;
          if (!customer || !(await lockedEligibility(tx, item.customerId, eligibility, new Date())).provisionSalaryAccount) return 0;
          const update = await tx.salaryAccount.updateMany({
            where: { customerId: item.customerId, dueAt: lease, status: "pending" },
            data: { status: "active", activatedAt: new Date(Math.floor(Date.now() / 1_000) * 1_000), providerCustomerCode: result.providerCustomerCode,
              providerAccountId: result.providerAccountId, accountDetails: encrypted, accountLast4: result.accountNumber.slice(-4),
              bankName: result.bankName },
          });
          return update.count;
        });
        activated += updated;
      } catch {
        const exhausted = item.attempts >= 4;
        await db.salaryAccount.updateMany({
          where: { customerId: item.customerId, dueAt: lease, status: "pending" },
          data: { status: exhausted ? "failed" : "pending", dueAt: new Date(Date.now() + 2 ** item.attempts * 60_000) },
        });
        if (exhausted) failed++;
      }
    }
    return { activated, failed };
  };
}
