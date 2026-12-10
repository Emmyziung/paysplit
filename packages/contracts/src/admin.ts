import { z } from "zod";
import { changePasswordInput, credentialPassword, recoveryInput, sessionCredential } from "@paysplit/contracts";
import { listPage } from "@paysplit/contracts/destinations";
import { executionResult } from "@paysplit/contracts/split-execution";

export const adminSessionHeader = "X-PaySplit-Admin-Session";
export const adminPaths = {
  signIn: "/v1/admin/auth/sign-in",
  verifyMfa: "/v1/admin/auth/mfa",
  requestRecovery: "/v1/admin/auth/recovery/request",
  completeRecovery: "/v1/admin/auth/recovery/complete",
  session: "/v1/admin/auth/session",
  profile: "/v1/admin/settings/profile",
  password: "/v1/admin/settings/password",
  overview: "/v1/admin/overview",
  customers: "/v1/admin/users",
  customer: "/v1/admin/users/{id}",
  transactions: "/v1/admin/salary-transactions",
  transaction: "/v1/admin/salary-transactions/{id}",
  runs: "/v1/admin/pay-ins",
  run: "/v1/admin/pay-ins/{id}",
  review: "/v1/admin/pay-ins/review",
  confirm: "/v1/admin/pay-ins/confirm",
} as const;

export const adminPermission = z.enum(["admin:inspect", "admin:payin:test"]);
export const authenticatorCode = z.string().regex(/^\d{6}$/, "Enter the six-digit authenticator code.");
export const adminMfaInput = z.strictObject({ challenge: sessionCredential, code: authenticatorCode });
export const adminMfaChallenge = z.strictObject({
  challenge: sessionCredential,
  expiresAt: z.iso.datetime(),
  enrollmentSecret: z.string().nullable(),
});
export const adminProfileInput = z.strictObject({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  phone: z.string().trim().regex(/^\+[1-9]\d{6,14}$/, "Enter a phone number with its country code."),
});
export const adminRecoveryInput = recoveryInput.safeExtend({ code: authenticatorCode });
export const adminPasswordInput = changePasswordInput.safeExtend({ code: authenticatorCode, confirmPassword: credentialPassword })
  .refine(value => value.password === value.confirmPassword, { path: ["confirmPassword"], message: "Passwords must match." });
export const adminProfile = z.strictObject({
  id: z.uuid(), email: z.email(), firstName: z.string(), lastName: z.string(), phone: z.string().nullable(),
  permissions: z.array(adminPermission),
});
export const adminSession = z.strictObject({ admin: adminProfile, expiresAt: z.iso.datetime() });
export const issuedAdminSession = adminSession.extend({ credential: sessionCredential });

const id = z.uuid();
const minor = z.string().regex(/^\d+$/);
const payInAmount = z.string().regex(/^[1-9]\d{0,14}$/, "Enter a positive amount in kobo.");
export const demoBankUrl = "https://demobank.paystackintegrations.com/";
export const adminIdParams = z.strictObject({ id });
export const adminPageQuery = listPage;
export const adminCustomerQuery = listPage.extend({ search: z.string().trim().max(80).optional() });
const date = z.iso.date();
const classifications = z.enum(["salary", "unclassified", "not_salary"]);
export const adminTransactionQuery = listPage.extend({ customerId: id.optional(), from: date.optional(), to: date.optional(),
  classification: classifications.optional() }).refine(value => !value.from || !value.to || value.from <= value.to, "Enter a valid date range.");
export const adminOverview = z.strictObject({ totalCustomers: z.int(), verifiedCustomers: z.int(), unverifiedCustomers: z.int(), confirmedSalaryMinor: minor });
export const adminPayInEligibility = z.enum(["eligible", "verification_pending", "not_verified", "market_unavailable",
  "account_unavailable", "account_restricted", "reconciliation_block", "already_pending"]);
export const adminCustomerRow = z.strictObject({ id, email: z.email(), firstName: z.string().nullable(), lastName: z.string().nullable(),
  country: z.string().nullable(), verification: z.string(), payInEligibility: adminPayInEligibility });
export const adminCustomers = z.strictObject({ items: z.array(adminCustomerRow), nextCursor: id.nullable() });
const maskedAccount = z.strictObject({ bankName: z.string().nullable(), last4: z.string().nullable() });
const rule = z.strictObject({ id, name: z.string(), destinationName: z.string(), destinationKind: z.enum(["wallet", "beneficiary"]),
  priority: z.int(), status: z.string(), fixedMinor: minor.nullable(), basisPoints: z.int().nullable() });
const destination = z.strictObject({ id, name: z.string(), kind: z.enum(["wallet", "beneficiary"]), category: z.string(),
  bankName: z.string().nullable(), maskedAccount: z.string().nullable(), targetMinor: minor.nullable() });
export const adminCustomerDetail = adminCustomerRow.extend({ joinedAt: z.iso.datetime(), phone: z.string().nullable(),
  account: maskedAccount.nullable(), destinations: z.array(destination), rules: z.array(rule),
  executions: z.array(executionResult) });
export const adminSalaryReceipt = z.strictObject({ id, customerId: id, customerEmail: z.email(), providerReference: z.string(),
  amountMinor: minor, currency: z.literal("NGN"), classification: classifications, paidAt: z.iso.datetime(), creditedAt: z.iso.datetime(),
  selectedMonth: z.string().nullable(), executionId: id.nullable() });
export const adminSalaryTransactions = z.strictObject({ items: z.array(adminSalaryReceipt), nextCursor: id.nullable() });
export const adminPayInInput = z.strictObject({ customerId: id, amountMinor: payInAmount });
export const adminPayInReview = adminPayInInput.extend({ id, expiresAt: z.iso.datetime(), account: maskedAccount, rules: z.array(rule) });
export const adminPayInConfirmation = z.strictObject({ reviewId: id, password: credentialPassword, code: authenticatorCode });
export const adminPayInHandoff = z.strictObject({ runId: id, amountMinor: minor,
  account: z.strictObject({ bankName: z.string(), accountName: z.string(), accountNumber: z.string().regex(/^\d{10}$/) }).nullable(),
  session: issuedAdminSession.optional() });
export const adminPayInRun = z.strictObject({ id, customerId: id, customerEmail: z.email(), operatorEmail: z.email(),
  amountMinor: minor, initiatedAt: z.iso.datetime(), status: z.enum(["pending", "confirmed", "failed"]),
  failureReason: z.string().nullable(), receipt: adminSalaryReceipt.nullable() });
export const adminPayInRuns = z.strictObject({ items: z.array(adminPayInRun), nextCursor: id.nullable() });
export const adminPayInDetail = adminPayInRun.extend({ execution: executionResult.nullable(),
  splitState: z.enum(["awaiting_deposit", "awaiting_salary_review", "not_salary", "awaiting_month_review", "queued",
    "run_now", "blocked", "execution_recorded"]), reconciliationBlocked: z.boolean(), waitingForVerification: z.boolean() });
