import { closureIssue } from "@paysplit/contracts/customer-settings";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.ts";
import { AuthError } from "../auth/auth.errors.ts";
import type { AuthService } from "../auth/auth.service.ts";
import { auditConfiguration, configurationWrite, type ConfigurationActor } from "../destinations/destinations.repository.ts";
import { salaryBalance } from "../split-execution/ledger-balances.ts";
import { finalizeCustomerClosure } from "./closure-state.ts";

export async function closureMoneyIssue(tx: Prisma.TransactionClient, customerId: string) {
  const [salary, moneyPending, fundedWallet] = await Promise.all([
    salaryBalance(tx, customerId),
    tx.$queryRaw<{ pending: boolean }[]>`
      SELECT (
        EXISTS (SELECT 1 FROM "sandbox"."SalaryCycle" WHERE "customerId" = ${customerId}::uuid AND status = 'queued')
        OR EXISTS (SELECT 1 FROM "sandbox"."BeneficiaryPayout" WHERE "customerId" = ${customerId}::uuid
          AND (status IN ('pending', 'retrying') OR ("reversalSignalled" AND status <> 'reversed') OR "resumeAt" IS NOT NULL
            OR issue = 'conflicting_provider_outcome'))
        OR EXISTS (SELECT 1 FROM "sandbox"."AdminPayIn" WHERE "customerId" = ${customerId}::uuid
          AND "receiptId" IS NULL AND "failedAt" IS NULL)
      ) AS pending
    `,
    tx.$queryRaw<{ funded: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM "sandbox"."CustomerLedgerMovement" WHERE "customerId" = ${customerId}::uuid
        AND account = 'wallet_liability' GROUP BY "destinationId", currency
        HAVING sum(CASE side WHEN 'credit' THEN "amountMinor" ELSE -"amountMinor" END) <> 0) AS funded
    `,
  ]);
  if (salary.held !== 0n || moneyPending[0]?.pending) return "money_pending";
  if (salary.balance !== 0n || fundedWallet[0]?.funded) return "funds";
  return null;
}

async function closureEligibility(tx: Prisma.TransactionClient, customerId: string, assignedEnabled: boolean) {
  const account = await tx.salaryAccount.findUnique({ where: { customerId }, select: {
    status: true, attempts: true, providerAccountId: true, providerCustomerCode: true, accountDetails: true, activatedAt: true,
    closureRequestedAt: true, closureIssue: true,
  } });
  if (account?.closureRequestedAt) {
    if (account.closureIssue) return { status: "needs_review", reason: closureIssue.parse(account.closureIssue) } as const;
    return { status: "pending" } as const;
  }
  const money = await closureMoneyIssue(tx, customerId);
  if (money) return { status: "blocked", reason: money } as const;
  if (account?.providerAccountId || account?.status === "active") {
    if (assignedEnabled && account.status === "active" && account.providerAccountId &&
        account.providerCustomerCode && account.accountDetails && account.activatedAt) return { status: "ready", assigned: true } as const;
    return { status: "blocked", reason: "assigned_account" } as const;
  }
  if (account?.status === "pending" || account?.attempts) return { status: "blocked", reason: "provisioning_pending" } as const;
  return { status: "ready" } as const;
}

export function createCustomerClosure(db: PrismaClient, auth: Pick<AuthService, "verifyCurrentPassword">, assignedEnabled = false) {
  return {
    status: (actor: ConfigurationActor) => configurationWrite(db, actor, async (tx) => {
      const result = await closureEligibility(tx, actor.customerId, assignedEnabled);
      return result.status === "ready" ? { status: "ready" } as const : result;
    }),
    async close(actor: ConfigurationActor, currentPassword: string, ip: string) {
      const version = await auth.verifyCurrentPassword(actor.customerId, currentPassword, ip).catch(async (error: unknown) => {
        await auditConfiguration(db, actor, { id: actor.customerId, revision: 1 }, "customer_closure_denied");
        throw error;
      });
      return configurationWrite(db, actor, async (tx, now) => {
        const customerId = actor.customerId;
        const identity = await tx.customer.findFirst({ where: { id: customerId, credentialVersion: version }, select: { id: true } });
        if (!identity) throw new AuthError("UNAUTHENTICATED");
        const eligibility = await closureEligibility(tx, customerId, assignedEnabled);
        if (eligibility.status !== "ready") {
          if (eligibility.status === "blocked") await auditConfiguration(tx, actor, { id: customerId, revision: 1 }, `customer_closure_blocked_${eligibility.reason}`);
          return eligibility;
        }
        if ("assigned" in eligibility) {
          await tx.salaryAccount.update({ where: { customerId }, data: { closureRequestedAt: now, closureDueAt: now } });
          await auditConfiguration(tx, actor, { id: customerId, revision: 1 }, "customer_closure_requested");
          return { status: "pending" } as const;
        }
        await finalizeCustomerClosure(tx, { customerId, requestId: actor.requestId, now, credentialVersion: version });
        return { status: "closed" } as const;
      });
    },
  };
}
