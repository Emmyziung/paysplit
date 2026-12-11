import { transactionParams, transactionQuery, transactionStatus, transactionType, type TransactionQuery } from "@paysplit/contracts/transactions";
import type { Metadata } from "next";
import { NavigationLink as Link } from "../../../components/ui/navigation-link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { PageLoader } from "../../../components/ui/brand-loader";
import { RetryButton } from "../../../components/ui/retry-button";
import { ScreenState } from "../../../components/ui/screen-state";
import { CustomerDialog } from "../../../features/customer/customer-dialog";
import { AccountUnavailable } from "../../../features/customer/customer-shell";
import { formatNaira } from "../../../features/destinations/money";
import { WalletScreen } from "../../../features/destinations/wallet-view";
import { ReceiptActions, StatementForm } from "../../../features/transactions/report-downloads";
import { TransactionFilters } from "../../../features/transactions/transaction-filters";
import { TransactionStatus, TransactionTable, TransactionTabs, transactionLabels } from "../../../features/transactions/transaction-table";
import styles from "../../../features/transactions/transactions.module.css";
import { outcomeReasons } from "../../../features/split-execution/outcome-breakdown";
import { requireCustomer } from "../../../lib/server/require-customer";
import { destinationsApi } from "../../../lib/server/destinations-api";
import { transactionsApi } from "../../../lib/server/transactions-api";

export const metadata: Metadata = { title: "Transactions" };
const timestamp = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" });
const date = new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeZone: "Africa/Lagos" });
const statusLabels = { confirmed: "Confirmed", pending: "Pending", failed: "Failed", retrying: "Retrying", reversed: "Reversed" };
const filterKeys = ["category", "destinationId", "search", "type", "status", "from", "to"] as const;
type PageOptions = Omit<TransactionQuery, "limit"> & { transaction?: string; statement?: string; source?: string };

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
  return <Suspense fallback={<PageLoader label="Loading transactions…" />}>{content}</Suspense>;
}

async function TransactionsContent({ requested }: { requested: Record<string, string | string[] | undefined> }) {
  const fromDashboard = requested.source === "dashboard" || requested.from === "dashboard";
  const query = Object.fromEntries(filterKeys.map((key) => {
    const value = requested[key];
    return [key, typeof value === "string" && (!value.trim() || (key === "from" && value === "dashboard")) ? undefined : value];
  }));
  const parsed = transactionQuery.safeParse({ ...query, after: requested.after, before: requested.before, limit: 10 });
  const { limit, before, after, ...filters } = parsed.success ? parsed.data : transactionQuery.parse({ limit: 10 });
  const { category } = filters;
  const current = { ...filters, before, after };
  const selected = transactionParams.safeParse({ transactionId: requested.transaction }).data?.transactionId;
  const showStatement = requested.statement === "1";
  const listQuery = new URLSearchParams({ limit: String(limit) });
  for (const [key, value] of Object.entries(current)) if (value) listQuery.set(key, value);
  const [feed, detail, destinations] = await Promise.all([
    transactionsApi.list(listQuery),
    selected && !showStatement ? transactionsApi.read(selected) : null,
    destinationsApi.list(category, undefined, 50),
  ]);
  if (feed.status === "signed-out" || detail?.status === "signed-out" || destinations.status === "signed-out") redirect("/sign-in");
  if (feed.status === "not-found" && (after || before)) redirect(pageHref(filters));
  if (detail?.status === "not-found") notFound();
  const transaction = detail?.status === "ok" ? detail.value : null;
  const choices = destinations.status === "ok" ? destinations.value.items : [];
  const hasFilters = Object.values(filters).some(Boolean);

  return <WalletScreen area="transactions" title="Transactions"
    action={<Link className={styles.exportButton} href={pageHref({ ...current, statement: "1" })}>Export statement</Link>}>
    <section className={styles.panel} aria-labelledby="transaction-history">
      <header className={styles.heading}>
        <h2 id="transaction-history">Transaction &amp; Splits History</h2>
        <TransactionTabs category={category} href={(filter) => pageHref({ ...filters, category: filter, destinationId: undefined })} />
      </header>
      <TransactionFilters key={pageHref(filters)}>
        {category && <input type="hidden" name="category" value={category} />}
        <div className={styles.searchBar}>
          <label><span>Search transactions</span>
            <input name="search" type="search" defaultValue={filters.search} maxLength={100} placeholder="Description or reference" />
          </label>
          <button type="submit" className={styles.exportSecondary}>Search</button>
          {hasFilters && <Link className={styles.outgoingLink} href="/transactions">Clear filters</Link>}
        </div>
        <details open={Boolean(filters.type || filters.status || filters.destinationId || filters.from || filters.to) || undefined}>
          <summary>Filters</summary>
          <div className={styles.reportFields}>
            <label>Type <select name="type" defaultValue={filters.type ?? ""}>
              <option value="">All types</option>
              {transactionType.options.map((type) => <option key={type} value={type}>{transactionLabels[type]}</option>)}
            </select></label>
            <label>Status <select name="status" defaultValue={filters.status ?? ""}>
              <option value="">All statuses</option>
              {transactionStatus.options.map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}
            </select></label>
            <label>Destination <select name="destinationId" defaultValue={filters.destinationId ?? ""}>
              <option value="">All destinations</option>
              {filters.destinationId && !choices.some(({ id }) => id === filters.destinationId) &&
                <option value={filters.destinationId}>Selected destination</option>}
              {choices.map(({ id, name, kind }) => <option key={id} value={id}>{name} ({kind === "wallet" ? "Wallet" : "Beneficiary"})</option>)}
            </select></label>
            <label>Start date <input type="date" name="from" defaultValue={filters.from} min="2000-01-01" /></label>
            <label>End date <input type="date" name="to" defaultValue={filters.to} min="2000-01-01" /></label>
          </div>
          <button type="submit" className={styles.exportSecondary}>Apply filters</button>
        </details>
        {!parsed.success && <p role="alert">{parsed.error.issues[0]?.message ?? "Check your transaction filters."}</p>}
      </TransactionFilters>
      <TransactionTable full filtered={hasFilters} items={feed.status === "ok" ? feed.value.items : []} unavailable={feed.status !== "ok"}
        detailHref={(transaction) => pageHref({ ...current, transaction })} />
      {feed.status === "ok" && <footer className={styles.footer}>
        <p>Showing {feed.value.items.length} of {feed.value.total} activity entries</p>
        <nav className={styles.pagination} aria-label="Transaction pages">
          {feed.value.previousCursor && <Link className={styles.outgoingLink} href={pageHref({ ...filters, before: feed.value.previousCursor })}>Previous</Link>}
          {feed.value.nextCursor && <Link className={styles.outgoingLink} href={pageHref({ ...filters, after: feed.value.nextCursor })}>Next</Link>}
        </nav>
      </footer>}
    </section>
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
