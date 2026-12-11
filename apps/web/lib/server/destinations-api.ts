import "server-only";

import {
  type CreateDestination, type DestinationKind, type EditDestination, type archiveDestination,
  bankChangeReview, bankList, type confirmReview, destinationList, destinationPaths, destinationView,
  type lookupAccount, lookupView, type reviewBankChange,
} from "@paysplit/contracts/destinations";
import { z } from "zod";
import { configurationRequest } from "./configuration-api";

const destinationPath = (path: string, id: string) => path.replace("{destinationId}", encodeURIComponent(id));

export const destinationsApi = {
  list(kind?: DestinationKind, after?: string, limit?: number) {
    const query = new URLSearchParams();
    if (kind) query.set("kind", kind);
    if (after) query.set("after", after);
    if (limit !== undefined) query.set("limit", String(limit));
    return configurationRequest(`${destinationPaths.collection}?${query}`, destinationList, "GET");
  },
  banks: () => configurationRequest(destinationPaths.banks, bankList, "GET"),
  lookup: (input: z.infer<typeof lookupAccount>) =>
    configurationRequest(destinationPaths.lookup, lookupView, "POST", input),
  bankReview: (id: string, input: z.infer<typeof reviewBankChange>) =>
    configurationRequest(destinationPath(destinationPaths.bankReview, id), bankChangeReview, "POST", input),
  bankConfirm: (id: string, input: z.infer<typeof confirmReview>) =>
    configurationRequest(destinationPath(destinationPaths.bankConfirm, id), destinationView, "POST", input),
  read: (id: string) => configurationRequest(destinationPath(destinationPaths.detail, id), destinationView, "GET"),
  create: (input: CreateDestination) => configurationRequest(destinationPaths.collection, destinationView, "POST", input),
  edit: (id: string, input: EditDestination) => configurationRequest(destinationPath(destinationPaths.detail, id), destinationView, "PUT", input),
  archive: (id: string, input: z.infer<typeof archiveDestination>) =>
    configurationRequest(destinationPath(destinationPaths.archive, id), z.void(), "POST", input),
};
