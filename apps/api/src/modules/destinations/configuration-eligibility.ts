import type { Prisma } from "../../generated/prisma/client.ts";
import { onboardingViewFor, type MarketWorkflows } from "../onboarding/onboarding.domain.ts";

export type EligibilitySettings = { workflows: MarketWorkflows; nigeriaPayments: boolean };

export async function lockedEligibility(
  tx: Prisma.TransactionClient, customerId: string, settings: EligibilitySettings, now: Date,
) {
  // The caller already holds the Customer row. Lock the current result against asynchronous Didit updates.
  await tx.$queryRaw`
    SELECT id FROM "sandbox"."VerificationAttempt"
    WHERE "customerId" = ${customerId}::uuid AND "supersededAt" IS NULL
    FOR SHARE
  `;
  const customer = await tx.customer.findUniqueOrThrow({
    where: { id: customerId }, select: {
      country: true, phone: true, credentialVersion: true,
      salaryAccount: { select: { closureRequestedAt: true } },
      verificationAttempts: { where: { supersededAt: null }, take: 1 },
    },
  });
  const attempt = customer.verificationAttempts[0] ?? null;
  const view = onboardingViewFor(customer, attempt, settings.workflows, settings.nigeriaPayments, now);
  const capabilities = customer.salaryAccount?.closureRequestedAt ? {
    ...view.capabilities, provisionSalaryAccount: false, activateRules: false, executeSplits: false,
    disburse: false, returnWalletFunds: false,
  } : view.capabilities;
  return {
    ...capabilities,
    credentialVersion: customer.credentialVersion,
    checking: view.verification.checking,
    stamp: [view.profile.country, attempt?.id, attempt?.revision, view.verification.status,
      view.verification.checking, capabilities.activateRules].join("/"),
  };
}
