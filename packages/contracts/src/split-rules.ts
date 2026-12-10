import { z } from "zod";
import {
  beneficiaryCategory, destinationName, listPage, ngn, positiveMinor, resourceId, revision, ruleStatus, walletCategory,
} from "@paysplit/contracts/destinations";

export const basisPoints = z.int().min(1).max(10000).describe("1–10,000 basis points, where 100 is 1%");
export const priority = z.int().min(1).max(10);
export const allocation = z.discriminatedUnion("method", [
  z.strictObject({ method: z.literal("fixed"), currency: ngn, amountMinor: positiveMinor }),
  z.strictObject({ method: z.literal("percentage"), basisPoints }),
]);
const instructionFields = { name: destinationName, destinationId: resourceId, allocation, priority };
export const createSplitRule = z.strictObject(instructionFields);
export const editSplitRule = createSplitRule.extend({ revision });
export const splitRuleParams = z.strictObject({ ruleId: resourceId });
export const revisionInput = z.strictObject({ revision });
export const splitRuleQuery = listPage.extend({ status: ruleStatus.exclude(["archived"]).optional() });

const destinationFields = { id: resourceId, name: destinationName };
const ruleDestination = z.discriminatedUnion("kind", [
  z.strictObject({ ...destinationFields, kind: z.literal("wallet"), category: walletCategory }),
  z.strictObject({ ...destinationFields, kind: z.literal("beneficiary"), category: beneficiaryCategory }),
]);
export const ruleBudget = z.strictObject({
  basisPoints: z.int().nonnegative(),
  fixedMinor: z.string().regex(/^(0|[1-9][0-9]*)$/),
  currency: ngn,
  overallocated: z.boolean(),
});
export const ruleInstruction = z.strictObject({
  name: destinationName, destination: ruleDestination, allocation, priority,
});
export const splitRuleView = ruleInstruction.extend({
  id: resourceId, revision, status: ruleStatus, createdAt: z.iso.datetime(), activationAllowed: z.boolean(),
  projectedBudget: ruleBudget.optional(),
});
export const splitRuleList = z.strictObject({
  items: z.array(splitRuleView), nextCursor: resourceId.nullable(), activeBudget: ruleBudget,
});
export const reviewSplitRule = z.discriminatedUnion("operation", [
  z.strictObject({ operation: z.literal("activate"), revision }),
  z.strictObject({ operation: z.literal("resume"), revision }),
  z.strictObject({ operation: z.literal("amend"), revision, instruction: createSplitRule }),
]);
export const splitRuleReview = z.strictObject({
  operation: z.enum(["activate", "resume", "amend"]),
  reviewId: resourceId, expiresAt: z.iso.datetime(), requiresPassword: z.boolean(),
  current: splitRuleView, proposed: ruleInstruction, activeBefore: ruleBudget, activeAfter: ruleBudget,
});
const forecastMinor = z.string().regex(/^\d+$/);
export const splitRuleForecast = z.strictObject({
  baselineMinor: forecastMinor,
  allocatedMinor: forecastMinor,
  remainderMinor: forecastMinor,
  walletMinor: forecastMinor,
  beneficiaryMinor: forecastMinor,
  allocations: z.array(z.strictObject({
    ruleId: resourceId, destination: ruleDestination, amountMinor: forecastMinor,
  })),
}).nullable();
export type SplitRuleForecast = z.infer<typeof splitRuleForecast>;

export const splitRulePaths = {
  forecast: "/v1/split-rules/forecast",
  collection: "/v1/split-rules",
  detail: "/v1/split-rules/{ruleId}",
  pause: "/v1/split-rules/{ruleId}/pause",
  archive: "/v1/split-rules/{ruleId}/archive",
  review: "/v1/split-rules/{ruleId}/review",
  confirm: "/v1/split-rules/{ruleId}/confirm",
} as const;

export type Allocation = z.infer<typeof allocation>;
export type RuleBudget = z.infer<typeof ruleBudget>;
export type SplitRuleView = z.infer<typeof splitRuleView>;
