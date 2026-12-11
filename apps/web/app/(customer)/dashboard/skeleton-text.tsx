import styles from "./dashboard.module.css";

export function SkeletonText({ width }: { width: number }) {
  return <span className={styles.skeletonText} style={{ width: `${width}ch` }} aria-hidden="true" data-dashboard-skeleton="" />;
}
