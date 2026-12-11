import { resourceId } from "@paysplit/contracts/destinations";
import { notificationFilter } from "@paysplit/contracts/notifications";
import type { Metadata } from "next";
import { NavigationLink as Link } from "../../../components/ui/navigation-link";
import { redirect } from "next/navigation";
import { RetryButton } from "../../../components/ui/retry-button";
import { ScreenState } from "../../../components/ui/screen-state";
import { AccountUnavailable, CustomerShell } from "../../../features/customer/customer-shell";
import { NoticeList } from "../../../features/notifications/notice-list";
import styles from "../../../features/notifications/notifications.module.css";
import { notificationsApi } from "../../../lib/server/notifications-api";
import { requireCustomer } from "../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Notifications" };

const labels = { all: "All", unread: "Unread", read: "Read" };

export default async function NotificationsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!await requireCustomer({ allowSalaryReview: true })) return <AccountUnavailable />;
  const input = await searchParams;
  const filter = notificationFilter.safeParse(input.filter).data ?? "all";
  const after = resourceId.safeParse(input.after).data;
  const filterHref = (value: typeof filter) => value === "all" ? "/notifications" : `/notifications?filter=${value}`;
  const query = new URLSearchParams({ filter, limit: "15" });
  if (after) query.set("after", after);
  const result = await notificationsApi.list(query);
  if (result.status === "signed-out") redirect("/sign-in");
  if (after && result.status === "not-found") redirect(filterHref(filter));

  return <CustomerShell page="notifications">
    <div className={styles.page}>
      <header className={styles.heading}>
        <Link href="/dashboard" className={styles.back} aria-label="Back to Dashboard">←</Link>
        <h1>Notifications</h1>
      </header>
      <nav aria-label="Notification filters" className={styles.tabs}>
        {notificationFilter.options.map((value) => <Link href={filterHref(value)} key={value}
          aria-current={value === filter ? "page" : undefined}>{labels[value]}</Link>)}
      </nav>
      {input.result === "unavailable" && <p role="alert" className={styles.message}>Could not open that notification.</p>}
      {result.status !== "ok" ? <ScreenState description="We couldn’t load your notifications."><RetryButton /></ScreenState>
        : result.value.items.length ? <NoticeList items={result.value.items} filter={filter} after={after} />
          : <p className={styles.message}>{filter === "all" ? "No notifications yet." : `No ${filter} notifications.`}</p>}
      {result.status === "ok" && result.value.nextCursor && <Link className={styles.next}
        href={`/notifications?${new URLSearchParams({ filter, after: result.value.nextCursor })}`}>Older notifications</Link>}
    </div>
  </CustomerShell>;
}
