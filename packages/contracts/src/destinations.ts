import { z } from "zod";

export const destinationKind = z.enum(["wallet", "beneficiary"]);
export const walletCategory = z.enum(["Savings", "Emergency", "Rent", "Bills", "Education", "Travel", "Investment", "Other"]);
export const beneficiaryCategory = z.enum(["Family", "Personal", "Rent", "Utilities", "Education", "Bills", "Other"]);
export const ruleStatus = z.enum(["draft", "active", "paused", "archived"]);
export const resourceId = z.uuid();
export const revision = z.int().min(1).max(2147483647);
export const positiveMinor = z.string().regex(/^[1-9][0-9]{0,18}$/)
  .refine((value) => value.length < 19 || value <= "9223372036854775807")
  .describe("Positive integer kobo encoded as a decimal string, up to 9223372036854775807");
export const ngn = z.literal("NGN");
export const destinationName = z.string().trim().min(1).max(80);
export const accountNumber = z.string().regex(/^[0-9]{10}$/).describe("Ten digits, including leading zeros");
export const bankCode = z.string().regex(/^[0-9]{3,12}$/);
const maskedAccountNumber = z.string().regex(/^\*{6}[0-9]{4}$/);
const optionalNote = z.string().trim().min(1).max(240).nullable();
const walletFields = {
  name: destinationName, category: walletCategory, description: optionalNote.optional(),
  targetMinor: positiveMinor.nullable().optional(),
};
const beneficiaryFields = {
  name: destinationName, category: beneficiaryCategory, narration: optionalNote.optional(),
};

export const createDestination = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("wallet"), ...walletFields }),
  z.strictObject({ kind: z.literal("beneficiary"), ...beneficiaryFields, lookupId: resourceId }),
]);
export const editDestination = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("wallet"), revision, ...walletFields,
    description: optionalNote, targetMinor: positiveMinor.nullable() }),
  z.strictObject({ kind: z.literal("beneficiary"), revision, ...beneficiaryFields, narration: optionalNote }),
]);

export const listPage = z.strictObject({
  after: resourceId.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export const destinationQuery = listPage.extend({ kind: destinationKind.optional() });
export const destinationParams = z.strictObject({ destinationId: resourceId });
export const linkedRule = z.strictObject({
  id: resourceId, name: destinationName, revision, status: ruleStatus.exclude(["archived"]),
});
const destinationFields = {
  id: resourceId, revision, name: destinationName, currency: ngn, createdAt: z.iso.datetime(),
  linkedRule: linkedRule.nullable(),
};
export const bank = z.strictObject({ code: bankCode, name: z.string().min(1).max(160) });
const recipientSummaryFields = {
  bank, maskedAccountNumber, accountName: z.string().min(1).max(160),
};
export const destinationView = z.discriminatedUnion("kind", [
  z.strictObject({
    ...destinationFields, kind: z.literal("wallet"), category: walletCategory, description: optionalNote,
    targetMinor: positiveMinor.nullable(), balanceMinor: z.string().regex(/^(0|[1-9][0-9]*)$/),
  }),
  z.strictObject({
    ...destinationFields, kind: z.literal("beneficiary"), category: beneficiaryCategory, narration: optionalNote,
    ...recipientSummaryFields,
  }),
]);
export const destinationList = z.strictObject({ items: z.array(destinationView), nextCursor: resourceId.nullable() });
export const bankList = z.strictObject({ items: z.array(bank) });
export const lookupAccount = z.strictObject({ bankCode, accountNumber });
export const lookupView = z.strictObject({
  ...recipientSummaryFields, lookupId: resourceId, expiresAt: z.iso.datetime(),
});
export const archiveDestination = z.strictObject({
  revision,
  linkedRule: z.strictObject({ id: resourceId, revision }).nullable(),
});
export const reviewBankChange = z.strictObject({ revision, lookupId: resourceId });
export const confirmReview = z.strictObject({ reviewId: resourceId, password: z.string().min(1).max(72).optional() });
export const bankChangeReview = z.strictObject({
  reviewId: resourceId, expiresAt: z.iso.datetime(), destinationId: resourceId, requiresPassword: z.literal(true),
  current: z.strictObject(recipientSummaryFields), proposed: z.strictObject(recipientSummaryFields),
  pausesRule: linkedRule.nullable(),
});
export const destinationPaths = {
  collection: "/v1/destinations",
  detail: "/v1/destinations/{destinationId}",
  archive: "/v1/destinations/{destinationId}/archive",
  banks: "/v1/destinations/banks",
  lookup: "/v1/destinations/account-lookup",
  bankReview: "/v1/destinations/{destinationId}/bank-change/review",
  bankConfirm: "/v1/destinations/{destinationId}/bank-change/confirm",
} as const;

export type DestinationView = z.infer<typeof destinationView>;
export type DestinationKind = z.infer<typeof destinationKind>;
export type CreateDestination = z.infer<typeof createDestination>;
export type EditDestination = z.infer<typeof editDestination>;
