import { BrandLoader } from "./brand-loader";
import styles from "./navigation-progress.module.css";

export function NavigationProgress() {
  return <div className={styles.route} aria-hidden="true"><BrandLoader label="Loading page…" /></div>;
}
