import { BrandLoader } from "./brand-loader";
import styles from "./navigation-progress.module.css";

export function NavigationProgress() {
  return <>
    <div className={styles.progress}><BrandLoader label="Loading next page…" inline /></div>
    <main className={styles.dashboard}>
      <h1>Dashboard</h1>
      <BrandLoader label="Loading Dashboard…" />
    </main>
  </>;
}
