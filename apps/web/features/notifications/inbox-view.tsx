import { notificationFilter, type NotificationFilter } from "@paysplit/contracts/notifications";
import type { ReactNode } from "react";
import listStyles from "../../components/ui/list-viewport.module.css";
import { NavigationLink as Link } from "../../components/ui/navigation-link";
import { SkeletonText } from "../../components/ui/skeleton-text";
import { PendingNotices } from "./notice-list";
import styles from "./notifications.module.css";

export const inboxPageSize = 15;
const labels = { all: "All", unread: "Unread", read: "Read" };

export function inboxHref(filter: NotificationFilter) {
  return filter === "all" ? "/notifications" : `/notifications?filter=${filter}`;
}

export function NotificationsView({ filter, children }: { filter: NotificationFilter; children: ReactNode }) {
  return <div className={styles.page}>
    <header className={styles.heading}>
      <Link href="/dashboard" className={styles.back} aria-label="Back to Dashboard">←</Link>
      <h1>Notifications</h1>
    </header>
    <nav aria-label="Notification filters" className={styles.tabs}>
      {notificationFilter.options.map((value) => <Link href={inboxHref(value)} key={value}
        aria-current={value === filter ? "page" : undefined}>{labels[value]}</Link>)}
    </nav>
    {children}
  </div>;
}

export function Inbox({ children, footer, loading = false }: {
  children: ReactNode; footer?: ReactNode; loading?: boolean;
}) {
  return <section className={styles.inbox} aria-label="Notification inbox" aria-busy={loading || undefined}>
    <div className={listStyles.viewport}>{children}</div>
    {footer && <footer>{footer}</footer>}
  </section>;
}

export function InboxSkeleton() {
  return <Inbox loading>
    <div className={`${styles.noticeGroups} ${listStyles.placeholder}`}>
      <p className="sr-only" role="status">Loading notifications…</p>
      <div className={styles.day}>
        <div className={styles.pendingDate}><SkeletonText width={9} /></div>
        <PendingNotices count={inboxPageSize} />
      </div>
    </div>
  </Inbox>;
}
