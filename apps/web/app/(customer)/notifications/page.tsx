import { resourceId } from "@paysplit/contracts/destinations";
import { notificationFilter, type NotificationFilter } from "@paysplit/contracts/notifications";
import type { Metadata } from "next";
import { NavigationLink as Link } from "../../../components/ui/navigation-link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { RetryButton } from "../../../components/ui/retry-button";
import { ScreenState } from "../../../components/ui/screen-state";
import { AccountUnavailable, CustomerShell } from "../../../features/customer/customer-shell";
import { NoticeList } from "../../../features/notifications/notice-list";
import { Inbox, InboxSkeleton, NotificationsView, inboxHref, inboxPageSize } from "../../../features/notifications/inbox-view";
import styles from "../../../features/notifications/notifications.module.css";
import { notificationsApi } from "../../../lib/server/notifications-api";
import { requireCustomer } from "../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!await requireCustomer({ allowSalaryReview: true })) return <AccountUnavailable />;
  const input = await searchParams;
  const filter = notificationFilter.safeParse(input.filter).data ?? "all";
  const after = resourceId.safeParse(input.after).data;
  const inbox = <InboxContent filter={filter} after={after} />;
  return <CustomerShell page="notifications" fill streamNotifications>
    <NotificationsView filter={filter}>
      {input.result === "unavailable" && <p role="alert" className={styles.message}>Could not open that notification.</p>}
      {after ? inbox : <Suspense key={filter} fallback={<InboxSkeleton />}>{inbox}</Suspense>}
    </NotificationsView>
  </CustomerShell>;
}

async function InboxContent({ filter, after }: { filter: NotificationFilter; after?: string }) {
  const query = new URLSearchParams({ filter, limit: String(inboxPageSize) });
  if (after) query.set("after", after);
  const result = await notificationsApi.list(query);
  if (result.status === "signed-out") redirect("/sign-in");
  if (after && result.status === "not-found") redirect(inboxHref(filter));
  return <Inbox footer={result.status === "ok" && result.value.nextCursor && <Link className={styles.next}
    href={`/notifications?${new URLSearchParams({ filter, after: result.value.nextCursor })}`}>Older notifications</Link>}>
    {result.status !== "ok" ? <ScreenState description="We couldn’t load your notifications."><RetryButton /></ScreenState>
      : result.value.items.length ? <NoticeList items={result.value.items} filter={filter} after={after} />
        : <p className={styles.message}>{filter === "all" ? "No notifications yet." : `No ${filter} notifications.`}</p>}
  </Inbox>;
}
