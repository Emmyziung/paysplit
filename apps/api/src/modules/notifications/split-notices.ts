import type { ExecutionResult } from "@paysplit/contracts/split-execution";
import type { NotificationKind } from "@paysplit/contracts/notifications";
import type { Prisma } from "../../generated/prisma/client.ts";
import { enqueueNotice } from "./events.ts";

const splitKinds = {
  automatic: { successful: "monthly_split_complete", partial: "monthly_split_partial", failed: "monthly_split_failed" },
  manual: { successful: "split_complete", partial: "split_partial", failed: "split_failed" },
} as const satisfies Record<ExecutionResult["trigger"], Record<"successful" | "partial" | "failed", NotificationKind>>;

export async function enqueueSplitNotices(tx: Prisma.TransactionClient, customerId: string, result: ExecutionResult, now: Date) {
  const notice = { customerId, eventKey: result.id, resourceId: result.id, createdAt: now };
  if (result.outcomes.some(({ reason }) => reason === "insufficient_funds")) {
    await enqueueNotice(tx, { ...notice, kind: "split_insufficient" });
  }
  if (result.status === "successful" || result.status === "partial" || result.status === "failed") {
    await enqueueNotice(tx, { ...notice, kind: splitKinds[result.trigger][result.status] });
  }
}

export async function enqueueAdditionalSalary(tx: Prisma.TransactionClient, customerId: string, receiptId: string, now: Date) {
  await enqueueNotice(tx, { customerId, kind: "additional_salary", eventKey: receiptId, resourceId: receiptId, createdAt: now });
}
