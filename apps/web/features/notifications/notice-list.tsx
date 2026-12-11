import type { Notification, NotificationFilter } from "@paysplit/contracts/notifications";
import { Fragment } from "react";
import { openNotice } from "./actions";
import styles from "./notifications.module.css";

const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", dateStyle: "short" });
const time = new Intl.DateTimeFormat("en-NG", { timeZone: "Africa/Lagos", timeStyle: "short" });
const readableDate = new Intl.DateTimeFormat("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium" });

export function NoticeList({ items, preview = false, filter, after }: {
  items: readonly Notification[]; preview?: boolean; filter?: NotificationFilter; after?: string;
}) {
  const now = new Date();
  const today = localDay.format(now);
  const yesterday = localDay.format(new Date(now.getTime() - 86_400_000));
  return <ul className={preview ? styles.preview : styles.list}>
    {items.map((notice, index) => {
      const date = new Date(notice.createdAt);
      const day = localDay.format(date);
      const previousDay = index === 0 ? null : localDay.format(new Date(items[index - 1].createdAt));
      return <Fragment key={notice.id}>
        {!preview && day !== previousDay && <li className={styles.day} role="presentation">
          <h2>{day === today ? "Today" : day === yesterday ? "Yesterday" : readableDate.format(date)}</h2>
        </li>}
        <li className={styles.notice} data-unread={notice.readAt === null}>
          <form action={openNotice}>
            <input type="hidden" name="id" value={notice.id} />
            <input type="hidden" name="source" value={preview ? "dashboard" : "inbox"} />
            {filter && <input type="hidden" name="filter" value={filter} />}
            {after && <input type="hidden" name="after" value={after} />}
            <button type="submit">
              <span className={styles.badge} aria-hidden="true" />
              <span className={styles.noticeText}>
                {!notice.readAt && <span className="sr-only">Unread</span>}
                <strong>{notice.title}</strong>
                {!preview && <span>{notice.message}</span>}
              </span>
              <time dateTime={notice.createdAt}>{day === today ? time.format(date) : readableDate.format(date)}</time>
            </button>
          </form>
        </li>
      </Fragment>;
    })}
  </ul>;
}
