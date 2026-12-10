import { z } from "zod";
import { listPage, ngn, resourceId } from "@paysplit/contracts/destinations";

export const transactionCategory = z.enum(["wallet", "beneficiary"]);
const transactionType = z.enum(["salary_deposit", "other_deposit", "wallet_allocation", "beneficiary_transfer", "beneficiary_reversal"]);
const transactionKey = z.templateLiteral([z.enum(["deposit", "wallet", "beneficiary", "reversal"]), ":", resourceId]);
const minor = z.string().regex(/^\d+$/);

export const transactionPaths = {
  collection: "/v1/transactions",
  detail: "/v1/transactions/{transactionId}",
} as const;
export const transactionParams = z.strictObject({ transactionId: transactionKey });
export const transactionQuery = z.strictObject({
  limit: listPage.shape.limit,
  after: transactionKey.optional(),
  before: transactionKey.optional(),
  category: transactionCategory.optional(),
  destinationId: resourceId.optional(),
}).refine((query) => !(query.before && query.after), "Choose one page direction");

export const transactionView = z.strictObject({
  id: transactionKey,
  reference: z.string().min(1),
  type: transactionType,
  direction: z.enum(["incoming", "outgoing"]),
  status: z.enum(["confirmed", "pending", "failed", "retrying", "reversed"]),
  amountMinor: minor,
  currency: ngn,
  occurredAt: z.iso.datetime(),
  source: z.string().min(1),
  destination: z.string().min(1),
  category: z.string().min(1),
  ruleName: z.string().min(1).nullable(),
  executionId: resourceId.nullable(),
  relatedTransactionId: transactionKey.nullish(),
  providerReference: z.string().nullish(),
  customerFeeMinor: minor.optional(),
  reason: z.enum(["authorization_changed", "provider_approval", "provider_refused", "provider_failed"]).nullish(),
});
export const transactionPage = z.strictObject({
  items: z.array(transactionView),
  total: z.int().nonnegative(),
  nextCursor: transactionKey.nullable(),
  previousCursor: transactionKey.nullable(),
});

export type Transaction = z.infer<typeof transactionView>;
export type TransactionQuery = z.infer<typeof transactionQuery>;
export type TransactionPage = z.infer<typeof transactionPage>;
