import type { Notification, NotificationFilter } from "@paysplit/contracts/notifications";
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

  function renderNotice(notice: Notification) {
    const date = new Date(notice.createdAt);
    return (
      <li key={notice.id} className={styles.notice} data-unread={notice.readAt === null}>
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
            <time dateTime={notice.createdAt}>{localDay.format(date) === today ? time.format(date) : readableDate.format(date)}</time>
          </button>
        </form>
      </li>
    );
  }

  if (preview) return <ul className={styles.preview}>{items.map(renderNotice)}</ul>;

  const groups = Map.groupBy(items, notice => localDay.format(new Date(notice.createdAt)));
  return (
    <div className={styles.inbox}>
      {Array.from(groups, ([day, notices]) => (
        <section className={styles.day} key={day}>
          <h2>{day === today ? "Today" : day === yesterday ? "Yesterday" : readableDate.format(new Date(notices[0].createdAt))}</h2>
          <ul className={styles.list}>{notices.map(renderNotice)}</ul>
        </section>
      ))}
    </div>
  );
}
