import "server-only";

import { cache } from "react";
import { notification, notificationPage, notificationPaths, notificationPreferences, notificationSummary } from "@paysplit/contracts/notifications";
import { configurationRequest } from "./configuration-api";

export const notificationsApi = {
  summary: cache(() => configurationRequest(notificationPaths.summary, notificationSummary, "GET")),
  list: (query: URLSearchParams) => configurationRequest(`${notificationPaths.collection}?${query}`, notificationPage, "GET"),
  read: (id: string) => configurationRequest(notificationPaths.read.replace("{notificationId}", encodeURIComponent(id)), notification, "POST"),
  preferences: () => configurationRequest(notificationPaths.preferences, notificationPreferences, "GET"),
  updatePreferences: (optionalEmail: boolean) =>
    configurationRequest(notificationPaths.preferences, notificationPreferences, "PUT", { optionalEmail }),
};
