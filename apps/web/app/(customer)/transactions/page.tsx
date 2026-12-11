import { transactionParams, transactionQuery, type TransactionQuery } from "@paysplit/contracts/transactions";
import type { Metadata } from "next";
import { NavigationLink as Link } from "../../../components/ui/navigation-link";
import { notFound, redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { RetryButton } from "../../../components/ui/retry-button";
import { ScreenState } from "../../../components/ui/screen-state";
import { SkeletonText } from "../../../components/ui/skeleton-text";
import listStyles from "../../../components/ui/list-viewport.module.css";
import { CustomerDialog } from "../../../features/customer/customer-dialog";
import { AccountUnavailable } from "../../../features/customer/customer-shell";
import { formatNaira } from "../../../features/destinations/money";
import { WalletScreen } from "../../../features/destinations/wallet-view";
import { ReceiptActions, StatementForm } from "../../../features/transactions/report-downloads";
import { TransactionSearch } from "../../../features/transactions/transaction-filters";
import { TransactionStatus, TransactionTable, TransactionTableSkeleton, TransactionTabs, transactionLabels } from "../../../features/transactions/transaction-table";
import styles from "../../../features/transactions/transactions.module.css";
import { outcomeReasons } from "../../../features/split-execution/outcome-breakdown";
import { requireCustomer } from "../../../lib/server/require-customer";
import { transactionsApi } from "../../../lib/server/transactions-api";

export const metadata: Metadata = { title: "Transactions" };
const timestamp = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" });
const date = new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeZone: "Africa/Lagos" });
const filterKeys = ["category", "destinationId", "search", "type", "status", "from", "to"] as const;
type PageOptions = Omit<TransactionQuery, "limit"> & { transaction?: string; statement?: string; source?: string };
const pageSize = 10;

function pageHref(values: PageOptions = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value) query.set(key, value);
  return query.size ? `/transactions?${query}` : "/transactions";
}

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!await requireCustomer()) return <AccountUnavailable />;
  const requested = await searchParams;
  const content = <TransactionsContent requested={requested} />;
  // Let detail lookups and cursor redirects resolve before sending a response status.
  if (requested.transaction || requested.before || requested.after) return content;
  return <Suspense fallback={<TransactionsSkeleton current={readFilters(requested).data} />}>{content}</Suspense>;
}

function readFilters(requested: Record<string, string | string[] | undefined>) {
  const query = Object.fromEntries(filterKeys.map((key) => {
    const value = requested[key];
    return [key, typeof value === "string" && (!value.trim() || (key === "from" && value === "dashboard")) ? undefined : value];
  }));
  return transactionQuery.safeParse({ ...query, after: requested.after, before: requested.before, limit: pageSize });
}

async function TransactionsContent({ requested }: { requested: Record<string, string | string[] | undefined> }) {
  const fromDashboard = requested.source === "dashboard" || requested.from === "dashboard";
  const parsed = readFilters(requested);
  const { limit, before, after, ...filters } = parsed.success ? parsed.data : transactionQuery.parse({ limit: pageSize });
  const current = { ...filters, before, after };
  const selected = transactionParams.safeParse({ transactionId: requested.transaction }).data?.transactionId;
  const showStatement = requested.statement === "1";
  const listQuery = new URLSearchParams({ limit: String(limit) });
  for (const [key, value] of Object.entries(current)) if (value) listQuery.set(key, value);
  const [feed, detail] = await Promise.all([
    transactionsApi.list(listQuery),
    selected && !showStatement ? transactionsApi.read(selected) : null,
  ]);
  if (feed.status === "signed-out" || detail?.status === "signed-out") redirect("/sign-in");
  if (feed.status === "not-found" && (after || before)) redirect(pageHref(filters));
  if (detail?.status === "not-found") notFound();
  const transaction = detail?.status === "ok" ? detail.value : null;
  const hasFilters = Object.values(filters).some(Boolean);

  return <WalletScreen area="transactions" title="Transactions" fill
    action={<StatementLink current={current} />}>
    <TransactionHistory filters={filters} error={parsed.error?.issues[0]?.message} footer={feed.status === "ok" && <>
      <p>Showing {feed.value.items.length} of {feed.value.total} activity entries</p>
      <nav className={styles.pagination} aria-label="Transaction pages">
        {feed.value.previousCursor && <Link className={styles.outgoingLink} href={pageHref({ ...filters, before: feed.value.previousCursor })}>Previous</Link>}
        {feed.value.nextCursor && <Link className={styles.outgoingLink} href={pageHref({ ...filters, after: feed.value.nextCursor })}>Next</Link>}
      </nav>
    </>}>
        <TransactionTable full filtered={hasFilters} items={feed.status === "ok" ? feed.value.items : []} unavailable={feed.status !== "ok"}
          detailHref={(transaction) => pageHref({ ...current, transaction })} />
    </TransactionHistory>
    {showStatement && <CustomerDialog title="Export salary account statement" closeHref={fromDashboard ? "/dashboard" : pageHref(current)}>
      <StatementForm today={date.format(new Date())} />
    </CustomerDialog>}
    {detail && <CustomerDialog title="Transaction details" closeHref={fromDashboard ? "/dashboard#recent-activity" : pageHref(current)}>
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
        {transaction.receiptAvailable && <ReceiptActions transactionId={transaction.id} />}
      </> : <ScreenState description="We couldn’t load this transaction."><RetryButton /></ScreenState>}
    </CustomerDialog>}
  </WalletScreen>;
}

function StatementLink({ current }: { current: PageOptions }) {
  return <Link className={`primary-action ${styles.statementButton}`} href={pageHref({ ...current, statement: "1" })}>
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 15V3m-4 4 4-4 4 4M6 10H5a2 2 0 0 0-2 2v6a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-6a2 2 0 0 0-2-2h-1" />
    </svg>
    Export Statement CSV
  </Link>;
}

function TransactionHistory({ filters, children, footer, error, loading = false }: {
  filters: Omit<TransactionQuery, "limit" | "after" | "before">; children: ReactNode; footer?: ReactNode; error?: string; loading?: boolean;
}) {
  const { category, search, ...scope } = filters;
  return <section className={styles.historyFrame} aria-labelledby="transaction-history" aria-busy={loading || undefined}>
    <div className={styles.panel}>
      <header className={styles.heading}>
        <h2 id="transaction-history">Transaction &amp; Splits History</h2>
        <div className={styles.historyControls}>
          <TransactionSearch key={pageHref({ category, ...scope })} search={search} scope={{ category, ...scope }} />
          <TransactionTabs compact category={category} href={(filter) => pageHref({ category: filter, search })} />
        </div>
      </header>
      {error && <p className={styles.filterError} role="alert">{error}</p>}
      <div className={listStyles.viewport}>{children}</div>
      <footer className={styles.footer}>{footer}</footer>
    </div>
  </section>;
}

function TransactionsSkeleton({ current }: { current?: TransactionQuery }) {
  const { limit, ...filters } = current ?? { limit: pageSize };
  return <WalletScreen area="transactions" title="Transactions" fill loading action={<StatementLink current={filters} />}>
    <TransactionHistory filters={filters} loading footer={<SkeletonText width={25} />}>
      <p className="sr-only" role="status">Loading transactions…</p>
      <div className={listStyles.placeholder}><TransactionTableSkeleton full count={limit} /></div>
    </TransactionHistory>
  </WalletScreen>;
}
