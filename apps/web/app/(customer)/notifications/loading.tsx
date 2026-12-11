import styles from "../../../features/notifications/notifications.module.css";

export default function LoadingNotifications() {
  return <main className={styles.page}><h1>Notifications</h1><p role="status">Loading notifications…</p></main>;
}
