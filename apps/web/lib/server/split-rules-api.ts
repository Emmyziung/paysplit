import "server-only";

import type { confirmReview } from "@paysplit/contracts/destinations";
import { splitRuleForecast, splitRuleList, splitRulePaths, splitRuleReview, splitRuleView, type createSplitRule, type editSplitRule, type reviewSplitRule } from "@paysplit/contracts/split-rules";
import { z } from "zod";
import { configurationRequest } from "./configuration-api";

const route = (path: string, id: string) => path.replace("{ruleId}", encodeURIComponent(id));
const detailPath = (id: string) => route(splitRulePaths.detail, id);

export const splitRulesApi = {
  forecast: () => configurationRequest(splitRulePaths.forecast, splitRuleForecast, "GET"),
  list: (query: URLSearchParams) => configurationRequest(`${splitRulePaths.collection}?${query}`, splitRuleList, "GET"),
  read: (id: string) => configurationRequest(detailPath(id), splitRuleView, "GET"),
  create: (input: z.infer<typeof createSplitRule>) => configurationRequest(splitRulePaths.collection, splitRuleView, "POST", input),
  review: (id: string, input: z.infer<typeof reviewSplitRule>) =>
    configurationRequest(route(splitRulePaths.review, id), splitRuleReview, "POST", input),
  confirm: (id: string, input: z.infer<typeof confirmReview>) =>
    configurationRequest(route(splitRulePaths.confirm, id), splitRuleView, "POST", input),
  pause: (id: string, revision: number) =>
    configurationRequest(route(splitRulePaths.pause, id), splitRuleView, "POST", { revision }),
  archive: (id: string, revision: number) =>
    configurationRequest(route(splitRulePaths.archive, id), z.void(), "POST", { revision }),
  edit: (id: string, input: z.infer<typeof editSplitRule>) => configurationRequest(detailPath(id), splitRuleView, "PUT", input),
};
