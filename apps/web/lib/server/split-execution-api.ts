import "server-only";

import {
  executionDashboard, executionHistory, executionPaths, executionReceipts, executionResult, executionReview,
  type RunNowConfirmation,
} from "@paysplit/contracts/split-execution";
import { cache } from "react";
import { configurationRequest } from "./configuration-api";

export const splitExecutionApi = {
  receipts: cache((after?: string, limit?: string) => {
    const query = new URLSearchParams();
    if (after) query.set("after", after);
    if (limit) query.set("limit", limit);
    return configurationRequest(`${executionPaths.receipts}?${query}`, executionReceipts, "GET");
  }),
  dashboard: cache((fromMonth?: string) => configurationRequest(
    fromMonth ? `${executionPaths.dashboard}?${new URLSearchParams({ fromMonth })}` : executionPaths.dashboard, executionDashboard, "GET")),
  history: (query: URLSearchParams) => configurationRequest(`${executionPaths.history}?${query}`, executionHistory, "GET"),
  read: (id: string) => configurationRequest(executionPaths.detail.replace("{executionId}", id), executionResult, "GET"),
  review: (receiptId: string) => configurationRequest(executionPaths.review, executionReview, "POST", { receiptId }),
  confirm: (input: RunNowConfirmation) => configurationRequest(executionPaths.confirm, executionResult, "POST", input),
};
