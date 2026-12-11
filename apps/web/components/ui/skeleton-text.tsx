import styles from "./skeleton-text.module.css";

export function SkeletonText({ width }: { width: number }) {
  return <span className={styles.text} style={{ width: `${width}ch` }} aria-hidden="true" data-skeleton-text="" />;
}

export function skeletonSlots(count: number) {
  return Array.from({ length: count }, (_, index) => `pending-${index + 1}`);
}
