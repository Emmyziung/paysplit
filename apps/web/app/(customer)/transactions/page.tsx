import { transactionCategory, transactionParams, transactionQuery } from "@paysplit/contracts/transactions";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CustomerDialog } from "../../../features/customer/customer-dialog";
import { AccountUnavailable } from "../../../features/customer/customer-shell";
import { formatNaira } from "../../../features/destinations/money";
import { WalletScreen } from "../../../features/destinations/wallet-view";
import { TransactionStatus, TransactionTable, TransactionTabs, transactionLabels } from "../../../features/transactions/transaction-table";
import styles from "../../../features/transactions/transactions.module.css";
import { outcomeReasons } from "../../../features/split-execution/outcome-breakdown";
import { requireCustomer } from "../../../lib/server/require-customer";
import { transactionsApi } from "../../../lib/server/transactions-api";

export const metadata: Metadata = { title: "Transactions" };
const timestamp = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" });

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!await requireCustomer()) return <AccountUnavailable path="/transactions" />;
  const requested = await searchParams;
  const category = transactionCategory.safeParse(requested.category).data;
  const navigation = transactionQuery.safeParse({ after: requested.after, before: requested.before, category, destinationId: requested.destinationId });
  if (!navigation.success) redirect("/transactions");
  const cursor = navigation.data;
  const selected = transactionParams.safeParse({ transactionId: requested.transaction }).data?.transactionId;
  const pageHref = (values: { category?: typeof category; before?: string; after?: string; transaction?: string; destinationId?: string } = {}) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(values)) if (value) query.set(key, value);
    return query.size ? `/transactions?${query}` : "/transactions";
  };
  const current = { category, after: cursor.after, before: cursor.before, destinationId: cursor.destinationId };
  const listQuery = new URLSearchParams({ limit: "10" });
  for (const [key, value] of Object.entries(current)) if (value) listQuery.set(key, value);
  const [feed, detail] = await Promise.all([transactionsApi.list(listQuery), selected ? transactionsApi.read(selected) : null]);
  if (feed.status === "signed-out" || detail?.status === "signed-out") redirect("/sign-in");
  if (feed.status === "not-found" && (cursor.after || cursor.before)) redirect(pageHref({ category, destinationId: cursor.destinationId }));
  if (detail?.status === "not-found") notFound();
  const transaction = detail?.status === "ok" ? detail.value : null;

  return <WalletScreen area="transactions" title="Transactions">
    <section className={styles.panel} aria-labelledby="transaction-history">
      <header className={styles.heading}>
        <h2 id="transaction-history">Transaction &amp; Splits History</h2>
        <TransactionTabs category={category} href={(filter) => pageHref({ category: filter })} />
      </header>
      <TransactionTable full items={feed.status === "ok" ? feed.value.items : []} unavailable={feed.status !== "ok"}
        detailHref={(transaction) => pageHref({ ...current, transaction })} />
      {feed.status === "ok" && <footer className={styles.footer}>
        <p>Showing {feed.value.items.length} of {feed.value.total} activity entries</p>
        <nav className={styles.pagination} aria-label="Transaction pages">
          {feed.value.previousCursor && <Link className={styles.outgoingLink} href={pageHref({ category, destinationId: cursor.destinationId, before: feed.value.previousCursor })}>Previous</Link>}
          {feed.value.nextCursor && <Link className={styles.outgoingLink} href={pageHref({ category, destinationId: cursor.destinationId, after: feed.value.nextCursor })}>Next</Link>}
        </nav>
      </footer>}
    </section>
    {detail && <CustomerDialog title="Transaction details" closeHref={requested.from === "dashboard" ? "/dashboard#recent-activity" : pageHref(current)}>
      {transaction ? <>
        <div className="rounded-2xl bg-[#edf8ff] p-4 text-center">
          <p className="text-sm text-muted-foreground">{transactionLabels[transaction.type]}</p>
          <p className="my-2 break-words text-3xl font-medium">{formatNaira(transaction.amountMinor)}</p>
          <TransactionStatus status={transaction.status} />
        </div>
        <dl className={styles.details}>
          <div><dt>Source</dt><dd>{transaction.source}</dd></div>
          <div><dt>Destination</dt><dd>{transaction.destination}</dd></div>
          <div><dt>Category</dt><dd>{transaction.category}</dd></div>
          <div><dt>Timestamp</dt><dd>{timestamp.format(new Date(transaction.occurredAt))}</dd></div>
          <div><dt>Reference</dt><dd>{transaction.reference}</dd></div>
          {transaction.providerReference && transaction.providerReference !== transaction.reference &&
            <div><dt>Paystack reference</dt><dd>{transaction.providerReference}</dd></div>}
          {transaction.customerFeeMinor && <div><dt>Customer fee</dt><dd>{formatNaira(transaction.customerFeeMinor)}</dd></div>}
          {transaction.reason && <div><dt>Reason</dt><dd>{outcomeReasons[transaction.reason]}</dd></div>}
          {transaction.relatedTransactionId && <div><dt>Related movement</dt>
            <dd><Link className="text-link" href={pageHref({ ...current, transaction: transaction.relatedTransactionId })}>
              {transaction.type === "beneficiary_reversal" ? "View original payout" : "View reversal"}
            </Link></dd></div>}
          {transaction.ruleName && <div><dt>Split rule</dt><dd>{transaction.ruleName}</dd></div>}
          {transaction.executionId && <div><dt>Split</dt><dd><Link className="text-link" href={`/split-rules/history/${transaction.executionId}`}>View split details</Link></dd></div>}
        </dl>
      </> : <p role="alert">Could not load transaction details. Try again shortly.</p>}
    </CustomerDialog>}
  </WalletScreen>;
}
