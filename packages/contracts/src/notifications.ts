import { z } from "zod";
import { listPage, resourceId } from "@paysplit/contracts/destinations";

export const notificationPaths = {
  collection: "/v1/notifications",
  summary: "/v1/notifications/summary",
  read: "/v1/notifications/{notificationId}/read",
  preferences: "/v1/notifications/preferences",
} as const;

export const notificationKind = z.enum([
  "verification_approved", "verification_rejected", "verification_action_required", "salary_received", "salary_setup",
  "salary_upcoming", "additional_salary", "payout_settled", "payout_retrying", "payout_failed", "payout_reversed",
  "split_complete", "split_partial", "split_failed", "split_insufficient", "monthly_split_complete", "monthly_split_partial",
  "monthly_split_failed", "new_sign_in", "password_changed",
]);
export const notificationFilter = z.enum(["all", "unread", "read"]);
export const notificationQuery = listPage.extend({ filter: notificationFilter.default("all") });
export const notificationParams = z.strictObject({ notificationId: resourceId });
export const notificationPreferences = z.strictObject({ optionalEmail: z.boolean() });

export const notification = z.strictObject({
  id: resourceId,
  kind: notificationKind,
  title: z.string(),
  message: z.string(),
  href: z.string().regex(/^\/(?!\/)[a-z0-9/?%#=&:._-]+$/i).nullable(),
  createdAt: z.iso.datetime(),
  readAt: z.iso.datetime().nullable(),
});
export const notificationSummary = z.strictObject({
  items: z.array(notification).max(3),
  unreadCount: z.int().nonnegative(),
});
export const notificationPage = z.strictObject({
  items: z.array(notification),
  nextCursor: resourceId.nullable(),
});

export type Notification = z.infer<typeof notification>;
export type NotificationKind = z.infer<typeof notificationKind>;
export type NotificationQuery = z.infer<typeof notificationQuery>;
export type NotificationFilter = z.infer<typeof notificationFilter>;
