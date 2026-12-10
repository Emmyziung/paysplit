import { marketCountry, verificationMethod, verificationStatus } from "@paysplit/contracts/onboarding";
import type { MarketCountry, OnboardingView, ProfileInput, VerificationMethod, VerificationStatus } from "@paysplit/contracts/onboarding";
import parsePhoneNumber from "libphonenumber-js/max";
import { AuthError } from "../auth/auth.errors.ts";

export type MarketWorkflows = Readonly<Partial<Record<MarketCountry, string>>>;

export const approvalLifetimeMs = 24 * 3_600_000;
export const approvalRefreshMs = 23 * 3_600_000;

interface Profile {
  country: string | null;
  phone: string | null;
}

export interface VerificationState {
  country: string;
  workflowId: string;
  status: string;
  method: string | null;
  providerSessionId: string | null;
  captureExpiresAt: Date | null;
  reviewedAt: Date | null;
  refreshAt: Date | null;
}

export function normalizeProfile(input: ProfileInput) {
  const phone = parsePhoneNumber(input.phone, { defaultCountry: input.country, extract: false });
  if (!phone?.isValid() || phone.country !== input.country || phone.ext) {
    throw new AuthError("VALIDATION_FAILED", {
      fields: { phone: ["Enter a valid phone number for the selected country."] },
    });
  }
  return { country: input.country, phone: phone.number };
}

export function effectiveStatus(attempt: VerificationState, now: Date): VerificationStatus {
  const status = verificationStatus.safeParse(attempt.status);
  if (!status.success) return "action_required";
  if (status.data === "in_progress" && attempt.captureExpiresAt && attempt.captureExpiresAt <= now) {
    return "action_required";
  }
  return status.data;
}

export function onboardingViewFor(
  profile: Profile, attempt: VerificationState | null, workflows: MarketWorkflows, nigeriaPayments: boolean, now: Date,
  completed = attempt?.status === "approved",
): OnboardingView {
  const parsedCountry = marketCountry.safeParse(profile.country);
  const country = parsedCountry.success ? parsedCountry.data : null;
  const configured = country ? workflows[country] : undefined;
  const matchesProfile = attempt && attempt.country === country;
  const current = matchesProfile && attempt.workflowId === configured ? attempt : null;
  const status = current ? effectiveStatus(current, now) : matchesProfile ? "reverification_required" : "not_started";
  const expired = status === "approved" && (!current?.reviewedAt || now.getTime() - current.reviewedAt.getTime() >= approvalLifetimeMs);
  const checking = Boolean(current?.refreshAt) || expired;
  const financiallyEligible = country === "NG" && nigeriaPayments && status === "approved" && !checking;
  const method = verificationMethod.safeParse(current?.method);
  let nextAction: OnboardingView["verification"]["nextAction"] = "none";
  if (completed) nextAction = "none";
  else if (!country || !profile.phone) nextAction = "complete_profile";
  else if (!configured) nextAction = "unavailable";
  else if (checking || status === "pending_review") nextAction = "refresh";
  else if (status === "not_started") nextAction = "start";
  else if (status === "in_progress") nextAction = "resume";
  else if (status !== "approved") nextAction = "retry";

  return {
    profile: { country, phone: profile.phone },
    verification: { completed, status, method: method.success ? method.data : null, checking, nextAction },
    capabilities: {
      configureDrafts: true,
      provisionSalaryAccount: financiallyEligible,
      activateRules: financiallyEligible,
      executeSplits: financiallyEligible,
      disburse: financiallyEligible,
      returnWalletFunds: false,
    },
  };
}

export const providerCountries: Readonly<Record<MarketCountry, string>> = { NG: "NGA", AR: "ARG", US: "USA" };

export interface ProviderDecision {
  sessionId: string;
  workflowId: string;
  vendorReference: string;
  status: string;
  approvedMethod: VerificationMethod | null;
  canResume: boolean;
  url: string | null;
  expiresAt: Date | null;
}

export function decisionStatus(decision: ProviderDecision, wasApproved: boolean): VerificationStatus {
  switch (decision.status) {
    case "approved":
      return decision.approvedMethod ? "approved" : wasApproved ? "reverification_required" : "action_required";
    case "not started":
    case "in progress":
      return "in_progress";
    case "in review":
      return "pending_review";
    case "declined":
      return wasApproved ? "reverification_required" : "rejected";
    case "kyc expired":
      return "reverification_required";
    default:
      return wasApproved ? "reverification_required" : "action_required";
  }
}

export interface VerificationProvider {
  start(input: {
    attemptId: string;
    workflowId: string;
    country: MarketCountry;
  }): Promise<{ sessionId: string; url: string; expiresAt: Date | null }>;
  decision(sessionId: string, country: MarketCountry): Promise<ProviderDecision>;
}
