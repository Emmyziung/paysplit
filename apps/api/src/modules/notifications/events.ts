import { notificationKind, type NotificationKind } from "@paysplit/contracts/notifications";
import { resourceId } from "@paysplit/contracts/destinations";
import type { Prisma } from "../../generated/prisma/client.ts";

const copy: Record<NotificationKind, { title: string; message: string; required?: boolean }> = {
  verification_approved: { title: "Identity verified", message: "Your identity verification was approved.", required: true },
  verification_rejected: { title: "Identity verification needs attention", message: "Open PaySplit to see your verification result.", required: true },
  verification_action_required: { title: "Verification action required", message: "Open PaySplit to see what you need to do next.", required: true },
  salary_received: { title: "Salary received", message: "Your confirmed salary deposit is available in Transactions." },
  salary_setup: { title: "Set your expected pay", message: "Add your usual salary amount so PaySplit can recognize future matching salary deposits for automatic splitting." },
  salary_upcoming: { title: "Your expected payday is tomorrow", message: "PaySplit will consider your active rules after your salary is confirmed." },
  additional_salary: { title: "Additional salary received", message: "The automatic split for this cycle has already run. Check Run Now for eligible funds." },
  payout_settled: { title: "Beneficiary payout completed", message: "Open the transfer to see its receipt." },
  payout_retrying: { title: "Beneficiary transfer is being checked", message: "PaySplit is checking the transfer outcome. Open the transaction for its latest status.", required: true },
  payout_failed: { title: "Beneficiary transfer needs attention", message: "Open the transaction to see the result and any available next step.", required: true },
  payout_reversed: { title: "Beneficiary transfer reversed", message: "Open the transaction to see the linked reversal.", required: true },
  split_complete: { title: "Split completed", message: "Open your split to see completed allocations and the remaining balance." },
  split_partial: { title: "Split partially completed", message: "Open your split to see which allocations completed and which need attention." },
  split_failed: { title: "Split needs attention", message: "Open the split to see why its allocations did not complete." },
  split_insufficient: { title: "A split allocation had insufficient funds", message: "Open your split to see the affected rules and remaining balance." },
  monthly_split_complete: { title: "Monthly split completed", message: "Open your monthly split summary for its allocations and remaining balance." },
  monthly_split_partial: { title: "Monthly split partially completed", message: "Open your monthly split summary to see which allocations completed and which need attention." },
  monthly_split_failed: { title: "Monthly split needs attention", message: "Open your monthly split summary to see the outcome of each rule." },
  new_sign_in: { title: "New PaySplit sign-in", message: "A new session signed in to your PaySplit account.", required: true },
  password_changed: { title: "PaySplit password changed", message: "Your PaySplit password was changed.", required: true },
};

export function noticeCopy(kind: string) {
  return copy[notificationKind.parse(kind)];
}

export function noticeHref(kind: NotificationKind, rawId: string | null) {
  const id = resourceId.safeParse(rawId).data;
  if (kind === "verification_approved" || kind === "verification_rejected" || kind === "verification_action_required") return "/salary-account#verification";
  if (kind === "salary_setup" || kind === "salary_upcoming") return "/salary-account#salary-income";
  if (kind === "new_sign_in" || kind === "password_changed") return "/salary-account#security";
  if (kind === "additional_salary") return "/split-rules/run-now";
  if (kind === "salary_received" && id) return `/transactions?transaction=deposit:${id}`;
  if (kind.startsWith("payout_") && id) return `/transactions?transaction=beneficiary:${id}`;
  if ((kind.startsWith("split_") || kind.startsWith("monthly_split_")) && id) return `/split-rules/history/${id}`;
  return null;
}

export function enqueueNotice(tx: Prisma.TransactionClient, data: {
  customerId: string; kind: NotificationKind; eventKey: string; resourceId?: string; createdAt: Date;
}) {
  return tx.customerNotification.createMany({ data: { ...data, emailDueAt: data.createdAt }, skipDuplicates: true });
}
