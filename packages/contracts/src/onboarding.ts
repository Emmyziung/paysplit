import { z } from "zod";

export const onboardingPaths = {
  overview: "/v1/onboarding",
  profile: "/v1/onboarding/profile",
  start: "/v1/onboarding/verification/start",
  refresh: "/v1/onboarding/verification/refresh",
} as const;

export const marketCountry = z.enum(["NG", "AR", "US"]);
export const profileInput = z.strictObject({
  country: marketCountry,
  phone: z.string().trim().min(1, "Enter your phone number.").max(40),
});
export const verificationStatus = z.enum([
  "not_started", "in_progress", "pending_review", "action_required",
  "approved", "rejected", "reverification_required",
]);
export const verificationMethod = z.enum(["nigerian_lookup", "bvn", "nin", "document"]);
export const nextOnboardingAction = z.enum([
  "complete_profile", "start", "resume", "refresh", "retry", "unavailable", "none",
]);
export const capabilities = z.strictObject({
  configureDrafts: z.boolean(),
  provisionSalaryAccount: z.boolean(),
  activateRules: z.boolean(),
  executeSplits: z.boolean(),
  disburse: z.boolean(),
  returnWalletFunds: z.boolean(),
});
export const onboardingView = z.strictObject({
  email: z.email().optional(),
  memberSince: z.iso.datetime().optional(),
  profile: z.strictObject({
    country: marketCountry.nullable(),
    phone: z.string().regex(/^\+[1-9][0-9]{1,14}$/).nullable(),
  }),
  verification: z.strictObject({
    completed: z.boolean(),
    status: verificationStatus,
    method: verificationMethod.nullable(),
    checking: z.boolean(),
    nextAction: nextOnboardingAction,
  }),
  capabilities,
});
export const verificationStart = z.strictObject({
  url: z.url({ protocol: /^https$/, hostname: /^verify\.didit\.me$/ }),
});

export type MarketCountry = z.infer<typeof marketCountry>;
export type VerificationStatus = z.infer<typeof verificationStatus>;
export type VerificationMethod = z.infer<typeof verificationMethod>;
export type OnboardingView = z.infer<typeof onboardingView>;
export type ProfileInput = z.infer<typeof profileInput>;
