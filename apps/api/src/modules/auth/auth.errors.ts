import type { problemDetails } from "@paysplit/contracts";
import type { z } from "zod";

type Code = z.infer<typeof problemDetails>["code"];

const definitions = {
  INVALID_REQUEST: [400, "Invalid request"],
  VALIDATION_FAILED: [422, "Check the highlighted fields"],
  INVALID_CREDENTIALS: [401, "Email or password could not be verified"],
  INVALID_LINK: [422, "This link is invalid, expired, or already used"],
  UNAUTHENTICATED: [401, "Sign in to continue"],
  UNSUPPORTED_MEDIA_TYPE: [415, "Send JSON to this endpoint"],
  PAYLOAD_TOO_LARGE: [413, "Request is too large"],
  RATE_LIMITED: [429, "Too many attempts. Try again shortly"],
  AUTH_UNAVAILABLE: [503, "Account access is temporarily unavailable"],
  VERIFICATION_CONFLICT: [409, "Verification cannot be opened at this step. Refresh and try again."],
  VERIFICATION_UNAVAILABLE: [503, "Verification is temporarily unavailable. Try again shortly."],
  CAPABILITY_DENIED: [403, "Complete the required verification to continue"],
  RESOURCE_NOT_FOUND: [404, "This item is unavailable"],
  STALE_CONFIGURATION: [409, "This configuration changed. Refresh and review it again."],
  RULE_EXISTS: [409, "This destination already has a rule"],
  REVIEW_REQUIRED: [409, "Review the current details before confirming"],
  WALLET_HAS_FUNDS: [409, "A Wallet with funds cannot be removed"],
  BUDGET_EXCEEDED: [422, "The active allocations exceed the allowed salary budget"],
  RECIPIENT_INVALID: [422, "Check the account number and selected bank"],
  CONFIGURATION_UNAVAILABLE: [503, "This service is temporarily unavailable. Try again shortly."],
} as const satisfies Record<Code, readonly [number, string]>;

export class AuthError extends Error {
  readonly code: Code;
  readonly status: number;
  readonly fields?: Record<string, string[]>;
  readonly retryAfter?: number;
  readonly resourceId?: string;

  constructor(code: Code, options?: { fields?: Record<string, string[]>; retryAfter?: number; resourceId?: string }) {
    const [status, title] = definitions[code];
    super(title);
    this.code = code;
    this.status = status;
    this.fields = options?.fields;
    this.retryAfter = options?.retryAfter;
    this.resourceId = options?.resourceId;
  }
}
