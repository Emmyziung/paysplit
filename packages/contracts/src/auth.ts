import { z } from "zod";

export const passwordRequirements = "Use at least 8 characters, including an uppercase letter, a lowercase letter, a number, and a special character. Maximum 72 UTF-8 bytes.";

const passwordBytes = (value: string) => new TextEncoder().encode(value).length;
export const credentialPassword = z.string().min(1).max(72, "Password is too long.").refine(
  (value) => passwordBytes(value) <= 72,
  "Password is too long.",
);
export const newPasswordChecks = [
  { label: "At least 8 characters", meets: (value: string) => [...value].length >= 8 },
  { label: "An uppercase letter", meets: (value: string) => /\p{Lu}/u.test(value) },
  { label: "A lowercase letter", meets: (value: string) => /\p{Ll}/u.test(value) },
  { label: "A number", meets: (value: string) => /\p{Nd}/u.test(value) },
  { label: "A special character", meets: (value: string) => /[\p{P}\p{S}]/u.test(value) },
];
const newPassword = credentialPassword.refine(
  (value) => newPasswordChecks.every(({ meets }) => meets(value)),
  "Meet each password requirement.",
).describe(passwordRequirements);
const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const name = z.string().trim().min(1, "Enter your name.").max(80);
const confirmation = { password: newPassword, confirmPassword: z.string().max(72, "Password is too long.") };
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
export const changePasswordInput = z.strictObject({ currentPassword: credentialPassword, password: newPassword })
  .refine((value) => value.password !== value.currentPassword, {
    path: ["password"], message: "Choose a different password.",
  });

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
  changePassword: "/v1/auth/password",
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
    "REVIEW_REQUIRED", "WALLET_HAS_FUNDS", "BUDGET_EXCEEDED", "RECIPIENT_INVALID", "CONFIGURATION_UNAVAILABLE",
  ]),
  requestId: z.string(),
  resourceId: z.uuid().optional(),
  detail: z.string().optional(),
  errors: z.record(z.string(), z.array(z.string())).optional(),
});
