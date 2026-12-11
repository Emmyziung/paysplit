import { z } from "zod";
import { credentialPassword } from "@paysplit/contracts";
import { listPage, ngn, resourceId } from "@paysplit/contracts/destinations";

export const transactionCategory = z.enum(["wallet", "beneficiary"]);
export const transactionType = z.enum(["salary_deposit", "other_deposit", "wallet_allocation", "beneficiary_transfer", "beneficiary_reversal"]);
export const transactionStatus = z.enum(["confirmed", "pending", "failed", "retrying", "reversed"]);
const transactionKey = z.templateLiteral([z.enum(["deposit", "wallet", "beneficiary", "reversal"]), ":", resourceId]);
const minor = z.string().regex(/^\d+$/);

export const transactionPaths = {
  collection: "/v1/transactions",
  detail: "/v1/transactions/{transactionId}",
  receipt: "/v1/transactions/{transactionId}/receipt",
  statement: "/v1/transactions/statement",
  personalData: "/v1/customer/data-export",
} as const;
export const personalDataInput = z.strictObject({ currentPassword: credentialPassword });
const ledgerDate = z.iso.date().refine((date) => date >= "2000-01-01", "Choose a date from 2000 onward.");
export const transactionParams = z.strictObject({ transactionId: transactionKey });
export const transactionQuery = z.strictObject({
  limit: listPage.shape.limit,
  after: transactionKey.optional(),
  before: transactionKey.optional(),
  category: transactionCategory.optional(),
  destinationId: resourceId.optional(),
  search: z.string().trim().min(1).max(100).optional(),
  type: transactionType.optional(),
  status: transactionStatus.optional(),
  from: ledgerDate.optional(),
  to: ledgerDate.optional(),
}).refine((query) => !(query.before && query.after), "Choose one page direction")
  .refine((query) => !query.from || !query.to || query.from <= query.to, { path: ["to"], message: "Choose an end date on or after the start date." });

export const statementQuery = z.strictObject({
  format: z.enum(["csv", "pdf"]),
  from: ledgerDate.optional(),
  to: ledgerDate.optional(),
}).refine(({ from, to }) => Boolean(from) === Boolean(to), { path: ["from"], message: "Choose both dates." })
  .refine(({ from, to }) => !from || !to || from <= to, { path: ["to"], message: "Choose an end date on or after the start date." });

export const transactionView = z.strictObject({
  id: transactionKey,
  reference: z.string().min(1),
  type: transactionType,
  direction: z.enum(["incoming", "outgoing"]),
  status: transactionStatus,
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
  receiptAvailable: z.boolean().optional(),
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
export type StatementQuery = z.infer<typeof statementQuery>;

export const transactionLabels: Record<Transaction["type"], string> = {
  salary_deposit: "Salary received", other_deposit: "Transfer received", wallet_allocation: "Wallet allocation",
  beneficiary_transfer: "Beneficiary transfer", beneficiary_reversal: "Beneficiary reversal",
};
