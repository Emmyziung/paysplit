import { z } from "zod";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { diditVerification } from "../../infrastructure/verification/didit.ts";
import { paystackTestKey } from "../../security.ts";
import type { MarketWorkflows } from "./onboarding.domain.ts";
import { onboardingRepository } from "./onboarding.repository.ts";
import { createOnboardingService } from "./onboarding.service.ts";

function workflow(candidate: string | undefined) {
  return z.uuid().safeParse(candidate).data;
}

export function onboardingSettings(env: NodeJS.ProcessEnv) {
  const enabled = Boolean(env.DIDIT_SANDBOX_API_KEY && env.DIDIT_SANDBOX_WEBHOOK_SECRET && env.PAY_SPLIT_WEB_ORIGIN);
  const workflows: MarketWorkflows = enabled ? {
    NG: workflow(env.DIDIT_NIGERIA_WORKFLOW_ID),
    AR: workflow(env.DIDIT_ARGENTINA_WORKFLOW_ID),
    US: workflow(env.DIDIT_US_WORKFLOW_ID),
  } : {};
  return { workflows, nigeriaPayments: Boolean(paystackTestKey(env.PAYSTACK_TEST_SECRET_KEY)) };
}

export function configureOnboarding(db: PrismaClient, env: NodeJS.ProcessEnv) {
  const provider = env.DIDIT_SANDBOX_API_KEY && env.DIDIT_SANDBOX_WEBHOOK_SECRET && env.PAY_SPLIT_WEB_ORIGIN
    ? diditVerification(env.DIDIT_SANDBOX_API_KEY, new URL("/onboarding/return", env.PAY_SPLIT_WEB_ORIGIN).href)
    : undefined;
  return createOnboardingService({ repository: onboardingRepository(db), provider, ...onboardingSettings(env) });
}
