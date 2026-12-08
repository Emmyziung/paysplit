import { z } from "zod";

export const passwordRequirements = "Use at least 8 characters, including an uppercase letter, a lowercase letter, a number, and a special character. Maximum 72 UTF-8 bytes.";

const passwordBytes = (value: string) => new TextEncoder().encode(value).length;
const credentialPassword = z.string().min(1).max(72).refine(
  (value) => passwordBytes(value) <= 72,
  "Use a password at most 72 UTF-8 bytes long.",
);
const newPassword = credentialPassword.refine(
  (value) => [...value].length >= 8 && /\p{Lu}/u.test(value) && /\p{Ll}/u.test(value) &&
    /\p{Nd}/u.test(value) && /[\p{P}\p{S}]/u.test(value),
  passwordRequirements,
).describe(passwordRequirements);
const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const name = z.string().trim().min(1, "Enter your name.").max(80);
const confirmation = { password: newPassword, confirmPassword: z.string().max(72) };
const passwordsMatch = { path: ["confirmPassword"], message: "Passwords must match." };

export const registerInput = z.strictObject({ firstName: name, lastName: name, email, ...confirmation })
  .refine((value) => value.password === value.confirmPassword, passwordsMatch);
export const signInInput = z.strictObject({ email, password: credentialPassword });
export const emailInput = z.strictObject({ email });
export const emailProof = z.string().min(20).max(256).regex(/^[A-Za-z0-9_-]+$/);
export const confirmInput = z.strictObject({ tokenHash: emailProof });
export const resetPasswordInput = z.strictObject(confirmation)
  .refine((value) => value.password === value.confirmPassword, passwordsMatch);
export const recoveryInput = z.strictObject({ tokenHash: emailProof, ...confirmation })
  .refine((value) => value.password === value.confirmPassword, passwordsMatch);

export const sessionCredential = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const authHeaders = {
  session: "X-PaySplit-Session",
  clientIp: "X-PaySplit-Client-IP",
} as const;
export const authPaths = {
  register: "/v1/auth/register",
  resend: "/v1/auth/email/resend",
  confirm: "/v1/auth/email/confirm",
  signIn: "/v1/auth/sign-in",
  recoveryRequest: "/v1/auth/recovery/request",
  recoveryComplete: "/v1/auth/recovery/complete",
  session: "/v1/auth/session",
} as const;

export const emailAccepted = z.strictObject({ accepted: z.literal(true) });
export const customerSummary = z.strictObject({
  id: z.uuid(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
});
export const sessionSummary = z.strictObject({ customer: customerSummary, expiresAt: z.iso.datetime() });
export const issuedSession = sessionSummary.extend({ credential: sessionCredential });

export const problemDetails = z.strictObject({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.enum([
    "INVALID_REQUEST", "VALIDATION_FAILED", "INVALID_CREDENTIALS", "INVALID_LINK",
    "UNAUTHENTICATED", "UNSUPPORTED_MEDIA_TYPE", "PAYLOAD_TOO_LARGE", "RATE_LIMITED", "AUTH_UNAVAILABLE",
    "VERIFICATION_CONFLICT", "VERIFICATION_UNAVAILABLE",
    "CAPABILITY_DENIED", "RESOURCE_NOT_FOUND", "STALE_CONFIGURATION", "RULE_EXISTS",
    "REVIEW_REQUIRED", "BUDGET_EXCEEDED", "RECIPIENT_INVALID", "CONFIGURATION_UNAVAILABLE",
  ]),
  requestId: z.string(),
  resourceId: z.uuid().optional(),
  detail: z.string().optional(),
  errors: z.record(z.string(), z.array(z.string())).optional(),
});
