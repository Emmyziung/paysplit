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
} as const satisfies Record<Code, readonly [number, string]>;

export class AuthError extends Error {
  readonly code: Code;
  readonly status: number;
  readonly fields?: Record<string, string[]>;
  readonly retryAfter?: number;

  constructor(code: Code, options?: { fields?: Record<string, string[]>; retryAfter?: number }) {
    const [status, title] = definitions[code];
    super(title);
    this.code = code;
    this.status = status;
    this.fields = options?.fields;
    this.retryAfter = options?.retryAfter;
  }
}
