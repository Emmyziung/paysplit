import { transactionLabels, type Transaction } from "@paysplit/contracts/transactions";
import type { ReactNode } from "react";
import { NavigationLink as Link } from "../../components/ui/navigation-link";
import { RetryButton } from "../../components/ui/retry-button";
import { ScreenState } from "../../components/ui/screen-state";
import { SkeletonText, skeletonSlots } from "../../components/ui/skeleton-text";
import { formatNaira } from "../destinations/money";
import styles from "./transactions.module.css";

const date = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeZone: "Africa/Lagos" });
export { transactionLabels };
const statusLabels: Record<Transaction["status"], string> = {
  confirmed: "Confirmed", pending: "Pending", failed: "Failed", retrying: "Retrying", reversed: "Reversed",
};
export type ActivityCategory = "wallet" | "beneficiary";

export function TransactionTabs({ category, href, compact = false }: { category?: ActivityCategory; href: (category?: ActivityCategory) => string; compact?: boolean }) {
  const choices = [
    { label: compact ? "All" : "All Transactions" },
    { label: compact ? "Wallet" : "Wallets", category: "wallet" },
    { label: compact ? "Beneficiary" : "Beneficiaries", category: "beneficiary" },
  ] as const;
  return <nav className={styles.tabs} aria-label="Transaction categories">
    {choices.map((choice) => {
      const option = "category" in choice ? choice.category : undefined;
      return <Link href={href(option)} key={choice.label} aria-current={option === category ? "page" : undefined}>{choice.label}</Link>;
    })}
  </nav>;
}

export function TransactionStatus({ status }: { status: Transaction["status"] }) {
  return <span className={styles.status} data-status={status}>{statusLabels[status]}</span>;
}

export function TransactionTableSkeleton({ full = false, count }: { full?: boolean; count: number }) {
  const rows = skeletonSlots(count).map((key) => <tr key={key} inert>
    <th scope="row"><span className={styles.rowLink}><span className={styles.direction} /><SkeletonText width={19} /></span></th>
    <td className={styles.categoryCell}><span className={styles.category}><SkeletonText width={8} /></span></td>
    {full && <td className={styles.reference}><SkeletonText width={12} /></td>}
    <td className={styles.date}><SkeletonText width={10} /></td>
    <td className={styles.statusCell}><span className={styles.status}><SkeletonText width={8} /></span></td>
    <td className={styles.amount}><SkeletonText width={9} /></td>
  </tr>);
  return <TransactionTable full={full} items={[]} pendingRows={rows} detailHref={() => "/transactions"} />;
}

export function TransactionTable({ items, detailHref, full = false, unavailable = false, filtered = false, pendingRows }: {
  items: readonly Transaction[]; detailHref: (id: string) => string; full?: boolean; unavailable?: boolean;
  filtered?: boolean; pendingRows?: ReactNode;
}) {
  if (unavailable) return <ScreenState description="We couldn’t load these transactions."><RetryButton /></ScreenState>;
  return <div className={`${styles.tableCard} ${full ? styles.full : ""}`}>
    <table className={styles.table} aria-label={full ? "Transactions and splits history" : "Recent activity"} aria-busy={pendingRows ? true : undefined}>
      <thead><tr>
        <th scope="col">{full ? "Destination" : "Destination / Rule"}</th><th scope="col">Category</th>
        {full && <th scope="col">Reference</th>}<th scope="col">Date</th><th scope="col">Status</th><th scope="col">Amount</th>
      </tr></thead>
      <tbody>{pendingRows ?? items.map((item) => {
        const title = item.direction === "incoming" ? transactionLabels[item.type] : item.destination;
        return <tr key={item.id}>
          <th scope="row">
            <Link href={detailHref(item.id)} className={styles.rowLink} aria-label={`View ${title}, ${item.reference}`}>
              <span className={styles.direction} data-direction={item.direction} aria-hidden="true">{item.direction === "incoming" ? "↙" : "↗"}</span>
              <span>{title}{item.ruleName && <small>{item.ruleName}</small>}</span>
            </Link>
          </th>
          <td className={styles.categoryCell}><span className={styles.category}>{item.category}</span></td>
          {full && <td className={styles.reference}>{item.reference}</td>}
          <td className={styles.date}><time dateTime={item.occurredAt}>{date.format(new Date(item.occurredAt))}</time></td>
          <td className={styles.statusCell}><TransactionStatus status={item.status} /></td>
          <td className={styles.amount} data-direction={item.direction}>{item.direction === "incoming" ? "+" : "−"}{formatNaira(item.amountMinor)}</td>
        </tr>;
      })}</tbody>
    </table>
    {!pendingRows && items.length === 0 && <p className={styles.empty}>
      {filtered ? "No transactions match these filters." : "No transactions yet"}
    </p>}
  </div>;
}
