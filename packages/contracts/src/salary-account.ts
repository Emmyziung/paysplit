import { z } from "zod";
import { resourceId } from "@paysplit/contracts/destinations";

export const salaryMonth = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
export const salaryDay = z.number().int().min(1).max(31);
export const salaryAmountMinor = z.string().regex(/^[1-9]\d{0,14}$/);
const balanceMinor = z.string().regex(/^\d+$/);

export const salaryPreferences = z.strictObject({
  expectedDay: salaryDay.nullable(),
  expectedAmountMinor: salaryAmountMinor.nullable(),
  employerName: z.string().trim().min(1).max(160).nullable().optional(),
});

export const salaryAccountDetails = z.object({
  accountName: z.string().min(1).max(160),
  accountNumber: z.string().regex(/^\d{10}$/),
  bankName: z.string().min(1).max(160),
});

export const salaryDepositReview = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("classification"), isSalary: z.boolean() }),
  z.strictObject({ kind: z.literal("pay_change"), isSalary: z.boolean() }),
  z.strictObject({ kind: z.literal("month"), month: salaryMonth }),
]);
export const salaryDepositParams = z.object({ receiptId: resourceId });
export const salaryOverviewQuery = z.strictObject({ after: resourceId.optional() });

export const salaryDeposit = z.object({
  id: resourceId,
  reference: z.string().min(1).max(100),
  amountMinor: salaryAmountMinor,
  paidAt: z.iso.datetime(),
  classification: z.enum(["unclassified", "not_salary", "salary"]),
  reviewReason: z.enum(["first_salary", "pay_change", "matching_salary"]).nullable(),
  selectedMonth: salaryMonth.nullable(),
  splitQueued: z.boolean(),
  monthChoices: z.array(salaryMonth).max(2),
});

export const salaryAccountView = z.object({
  status: z.enum(["restricted", "pending", "active", "failed", "unavailable"]),
  preferences: salaryPreferences,
  savedPayerBankName: z.string().nullable(),
  currency: z.literal("NGN"),
  account: z.object({ bankName: z.string(), last4: z.string().regex(/^\d{4}$/) }).nullable(),
  balanceMinor,
  heldMinor: balanceMinor.optional(),
  availableMinor: balanceMinor.optional(),
  nextExpectedDate: z.iso.date().nullable(),
  awaitingDate: z.iso.date().nullable(),
  noSplitMonth: salaryMonth.nullable(),
  monthReview: salaryDeposit.nullable(),
  depositReview: salaryDeposit.nullable().default(null),
  deposits: z.array(salaryDeposit),
  nextCursor: resourceId.nullable(),
});

export type SalaryPreferences = z.infer<typeof salaryPreferences>;
export type SalaryDepositReview = z.infer<typeof salaryDepositReview>;
export type SalaryDeposit = z.infer<typeof salaryDeposit>;
export type SalaryAccountView = z.infer<typeof salaryAccountView>;

export const salaryPaths = {
  overview: "/v1/salary-account",
  details: "/v1/salary-account/details",
  preferences: "/v1/salary-account/preferences",
  retry: "/v1/salary-account/retry",
  clearPayer: "/v1/salary-account/payer/clear",
  review: "/v1/salary-account/deposits/{receiptId}/review",
} as const;
