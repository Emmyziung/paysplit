import { z } from "zod";
import { listPage, resourceId } from "@paysplit/contracts/destinations";
import { salaryMonth } from "@paysplit/contracts/salary-account";

const minor = z.string().regex(/^\d+$/);
export const executionPaths = {
  receipts: "/v1/split-executions/receipts",
  review: "/v1/split-executions/review",
  confirm: "/v1/split-executions/confirm",
  history: "/v1/split-executions",
  detail: "/v1/split-executions/{executionId}",
  dashboard: "/v1/split-executions/dashboard",
} as const;

export const executionQuery = listPage.extend({ ruleId: resourceId.optional(), walletId: resourceId.optional() });
export const executionParams = z.strictObject({ executionId: resourceId });
export const runNowInput = z.strictObject({ receiptId: resourceId });
export const runNowConfirmation = runNowInput.extend({
  reviewId: resourceId, password: z.string().min(1).max(72),
});
const salarySource = z.strictObject({
  receiptId: resourceId, amountMinor: minor, paidAt: z.iso.datetime(), month: salaryMonth,
});
export const executionReceipts = z.strictObject({ items: z.array(salarySource), nextCursor: resourceId.nullable() });

export const splitOutcome = z.strictObject({
  ruleId: resourceId, ruleName: z.string().min(1), destinationId: resourceId, destinationName: z.string().min(1),
  destinationKind: z.enum(["wallet", "beneficiary"]), priority: z.int(),
  requestedMinor: minor, actualMinor: minor, transactionId: resourceId.nullable(),
  reason: z.enum(["insufficient_funds", "rounded_to_zero", "beneficiary_unavailable", "payout_limit",
    "authorization_changed", "provider_approval", "provider_refused", "provider_failed"]).nullable(),
  status: z.enum(["queued", "pending", "retrying", "skipped", "successful", "failed", "reversed"]).optional(),
  availableMinor: minor.optional(),
});
const totals = z.strictObject({
  allocatedMinor: minor, remainderMinor: minor, walletAllocatedMinor: minor.optional(),
  beneficiaryTransferredMinor: minor.optional(),
});
export const executionReview = totals.extend({
  source: salarySource, reviewId: resourceId.nullable(), expiresAt: z.iso.datetime().nullable(),
  outcomes: z.array(splitOutcome),
});
export const executionResult = totals.extend({
  id: resourceId, source: salarySource, executedAt: z.iso.datetime(),
  trigger: z.enum(["manual", "automatic"]), status: z.enum(["successful", "partial", "no_allocation", "pending", "failed", "reversed"]),
  heldMinor: minor.optional(),
  outcomes: z.array(splitOutcome),
});
export const executionHistory = z.strictObject({
  items: z.array(executionResult), nextCursor: resourceId.nullable(),
});
export const executionDashboardQuery = z.strictObject({ fromMonth: salaryMonth.optional() });
export const executionDashboard = z.strictObject({
  latest: executionResult.nullable(),
  months: z.array(z.strictObject({ month: salaryMonth, walletAllocatedMinor: minor, beneficiaryTransferredMinor: minor })),
  previousMonth: salaryMonth.nullable(),
  nextMonth: salaryMonth.nullable(),
});

export type ExecutionResult = z.infer<typeof executionResult>;
export type ExecutionReview = z.infer<typeof executionReview>;
export type RunNowConfirmation = z.infer<typeof runNowConfirmation>;
export type SplitOutcome = z.infer<typeof splitOutcome>;
