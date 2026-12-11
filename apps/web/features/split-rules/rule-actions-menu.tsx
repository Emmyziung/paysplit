"use client";

import { NavigationLink as Link } from "../../components/ui/navigation-link";
import { buttonVariants } from "../../components/ui/button";
import styles from "./split-rules-content.module.css";

export function RuleActionsMenu({ canRun, unavailable }: { canRun: boolean; unavailable: boolean }) {
  return <details className={styles.actions} onKeyDown={(event) => {
    if (event.key !== "Escape" || !event.currentTarget.open) return;
    event.preventDefault();
    event.currentTarget.open = false;
    event.currentTarget.querySelector("summary")?.focus();
  }} onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
  }}>
    <summary className={buttonVariants()}>Actions <span aria-hidden="true">▾</span></summary>
    <ul aria-label="Split rule actions">
      <li><Link href="/split-rules/new">Add New Rule</Link></li>
      <li><Link href="/split-rules/history">Split History</Link></li>
      <li>{canRun ? <Link href="/split-rules/run-now">Run Now</Link> : <span aria-disabled="true">
        Run Now <small>{unavailable ? "Temporarily unavailable" : "No eligible salary deposit"}</small>
      </span>}</li>
    </ul>
  </details>;
}
