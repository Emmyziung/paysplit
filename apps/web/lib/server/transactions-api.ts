import "server-only";

import { transactionPage, transactionPaths, transactionView } from "@paysplit/contracts/transactions";
import { configurationRequest } from "./configuration-api";

export const transactionsApi = {
  list: (query: URLSearchParams) => configurationRequest(`${transactionPaths.collection}?${query}`, transactionPage, "GET"),
  read: (id: string) => configurationRequest(transactionPaths.detail.replace("{transactionId}", encodeURIComponent(id)), transactionView, "GET"),
};
