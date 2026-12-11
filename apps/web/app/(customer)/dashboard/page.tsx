import { salaryMonth } from "@paysplit/contracts/salary-account";
import type { SplitRuleForecast } from "@paysplit/contracts/split-rules";
import { transactionCategory } from "@paysplit/contracts/transactions";
import type { Metadata } from "next";
import Image from "next/image";
import { NavigationLink as Link } from "../../../components/ui/navigation-link";
import { Suspense, type CSSProperties, type ReactNode } from "react";
import { buttonVariants } from "../../../components/ui/button";
import { AccountUnavailable, CustomerShell } from "../../../features/customer/customer-shell";
import { formatNaira } from "../../../features/destinations/money";
import type { Wallet } from "../../../features/destinations/wallet-view";
import { verificationCopy } from "../../../features/onboarding/verification-status";
import { NoticeList } from "../../../features/notifications/notice-list";
import { BalanceValue } from "../../../features/salary-account/balance-value";
import { formatSalaryDate } from "../../../features/salary-account/salary-summary";
import { salaryShare } from "../../../features/split-rules/allocation-forecast";
import { TransactionTable, TransactionTabs, type ActivityCategory } from "../../../features/transactions/transaction-table";
import ledgerStyles from "../../../features/transactions/transactions.module.css";
import { destinationsApi } from "../../../lib/server/destinations-api";
import { notificationsApi } from "../../../lib/server/notifications-api";
import { onboardingApi } from "../../../lib/server/onboarding-api";
import { requireCustomer } from "../../../lib/server/require-customer";
import { salaryAccountApi } from "../../../lib/server/salary-account-api";
import { splitExecutionApi } from "../../../lib/server/split-execution-api";
import { executionStatus } from "../../../features/split-execution/history";
import { splitRulesApi } from "../../../lib/server/split-rules-api";
import { transactionsApi } from "../../../lib/server/transactions-api";
import { CashFlow } from "./cash-flow";
import styles from "./dashboard.module.css";
import { SkeletonText } from "./skeleton-text";
import { SummaryCarousel } from "./summary-carousel";

export const metadata: Metadata = { title: "Dashboard" };
export const maxDuration = 90;

const timeZone = "Africa/Lagos";
const date = new Intl.DateTimeFormat("en-NG", { timeZone, weekday: "long", day: "numeric", month: "long", year: "numeric" });
const hour = new Intl.DateTimeFormat("en-NG", { timeZone, hour: "numeric", hourCycle: "h23" });
const metricLabels = ["Salary Account Balance", "Split Allocation", "Total in Wallets", "Expected Next Split Run"] as const;
const zero = "₦0.00";

function money(minor: string | undefined) {
  return minor === undefined ? "—" : minor === "0" ? zero : formatNaira(minor);
}

async function walletSummary() {
  const preview: Wallet[] = [];
  let balance = 0n;
  let targets = 0;
  let count = 0;
  let cursor: string | undefined;
  do {
    const response = await destinationsApi.list("wallet", cursor);
    if (response.status !== "ok") return null;
    for (const item of response.value.items) {
      if (item.kind !== "wallet") continue;
      if (preview.length < 3) preview.push(item);
      balance += BigInt(item.balanceMinor);
      if (item.targetMinor) targets += 1;
      count += 1;
    }
    cursor = response.value.nextCursor ?? undefined;
  } while (cursor);
  return { preview, balance: balance.toString(), targets, count };
}

function Metric({ label, href, value, children }: { label: string; href: string; value: ReactNode; children: ReactNode }) {
  return (
    <li className={styles.metric}>
      <h2><Link href={href}>{label}<span className={styles.chevron} aria-hidden="true" /></Link></h2>
      <p className={styles.metricValue}>{value}</p>
      <div className={styles.metricFoot}>{children}</div>
    </li>
  );
}

function SalaryPartition({ forecast, unavailable = false, loading = false }: {
  forecast: SplitRuleForecast; unavailable?: boolean; loading?: boolean;
}) {
  const wallet = forecast ? salaryShare(forecast.walletMinor, forecast.baselineMinor) : 0;
  const allocated = forecast ? salaryShare(forecast.allocatedMinor, forecast.baselineMinor) : 0;
  return <section className={styles.partition} aria-labelledby="salary-partition-heading" aria-busy={loading || undefined}>
    <header className={styles.panelHeading}>
      <h2 id="salary-partition-heading">Salary Partition</h2>
      <Link href="/split-rules" className={styles.actionLink}>See rules <span className={styles.chevron} aria-hidden="true" /></Link>
    </header>
    <div className={styles.partitionCard}>
      <div className={`${styles.ring} ${styles.forecastRing}`} style={{ "--wallet": `${wallet}%`, "--allocated": `${allocated}%` } as CSSProperties}>
        <div><span>Salary Remaining</span><strong>{loading ? <SkeletonText width={8} /> : money(forecast?.remainderMinor)}</strong>
          {loading ? <small><SkeletonText width={6} /></small> : forecast && <small>{Math.round(100 - allocated)}% left</small>}
        </div>
      </div>
      <div className={styles.partitions}>
        <Link href="/wallets"><strong>{loading ? <SkeletonText width={7} /> : money(forecast?.walletMinor)}</strong><span>Wallets</span><i className={styles.chevron} aria-hidden="true" /></Link>
        <Link href="/beneficiaries"><strong>{loading ? <SkeletonText width={7} /> : money(forecast?.beneficiaryMinor)}</strong><span>Beneficiaries</span><i className={styles.chevron} aria-hidden="true" /></Link>
      </div>
      {!loading && !forecast && (unavailable ? <p role="alert" className={styles.forecastMessage}>Salary forecast is temporarily unavailable.</p> :
        <Link className={`${styles.actionLink} ${styles.forecastMessage}`} href="/salary-account#salary-income">Set expected salary</Link>)}
    </div>
  </section>;
}

function WalletIcon() {
  return <span className={styles.walletIcon} aria-hidden="true">
    <Image src="/customer/rule-wallet.png" alt="" width={24} height={24} loading="eager" unoptimized />
  </span>;
}

function WalletPreview({ wallets, loading = false }: { wallets?: Wallet[]; loading?: boolean }) {
  return (
    <section className={styles.wallets} aria-labelledby="wallets-heading" aria-busy={loading || undefined}>
      <header className={styles.panelHeading}>
        <h2 id="wallets-heading">Wallets</h2>
        <Link href="/wallets" className={styles.iconLink} aria-label="View wallets"><span className={styles.chevron} aria-hidden="true" /></Link>
      </header>
      {loading ? <ul className={styles.walletStack} aria-hidden="true">
        {[0, 1, 2].map((slot) => <li key={slot}><div className={styles.walletPlaceholder}>
          <WalletIcon />
          <span className={styles.walletName}><strong><SkeletonText width={15} /></strong><small><SkeletonText width={8} /></small></span>
          <span className={styles.walletBalance}><SkeletonText width={8} /></span>
        </div></li>)}
      </ul> : wallets?.length ? <ul className={styles.walletStack}>
        {wallets.map((wallet) => <li key={wallet.id} data-category={wallet.category}>
          <Link href={`/wallets/${wallet.id}`}>
            <WalletIcon />
            <span className={styles.walletName}><strong>{wallet.name}</strong><small>{wallet.category}</small></span>
            <span className={styles.walletBalance}>{money(wallet.balanceMinor)}</span>
          </Link>
        </li>)}
      </ul> : <div className={styles.walletEmpty}>
        <h3>{wallets ? "No wallet yet" : "Wallets unavailable"}</h3>
        {wallets && <><p>You have no wallet to display yet.</p><Link href="/wallets/new" className={buttonVariants()}>Create Wallet</Link></>}
      </div>}
    </section>
  );
}

type DashboardCustomer = NonNullable<Awaited<ReturnType<typeof requireCustomer>>>;
type DashboardFilters = { month?: string; activity?: ActivityCategory };

function dashboardHref({ month, activity }: DashboardFilters, anchor?: string, complete?: boolean) {
  const query = new URLSearchParams();
  if (month) query.set("month", month);
  if (activity) query.set("activity", activity);
  if (complete) query.set("render", "complete");
  return `/dashboard${query.size ? `?${query}` : ""}${anchor ? `#${anchor}` : ""}`;
}

function readDashboard({ month, activity }: DashboardFilters) {
  const activityQuery = new URLSearchParams({ limit: "5" });
  if (activity) activityQuery.set("category", activity);
  return {
    profile: onboardingApi.overview(),
    salary: salaryAccountApi.overview(),
    wallets: walletSummary(),
    execution: splitExecutionApi.dashboard(month),
    eligibility: splitExecutionApi.receipts(undefined, "1"),
    forecast: splitRulesApi.forecast(),
    activity: transactionsApi.list(activityQuery),
    notices: notificationsApi.summary(),
  };
}

type DashboardData = ReturnType<typeof readDashboard>;

async function ResolvedSection<T>({ source, children }: { source: Promise<T>; children: (value: T) => ReactNode }) {
  return children(await source);
}

function DashboardSection<T>({ stream, source, fallback, children }: {
  stream: boolean; source?: Promise<T>; fallback: ReactNode; children: (value: T) => ReactNode;
}) {
  if (!source) return fallback;
  const section = <ResolvedSection source={source}>{children}</ResolvedSection>;
  return stream ? <Suspense fallback={fallback}>{section}</Suspense> : section;
}

function OnboardingPanel({ profile, loading = false }: {
  profile?: Awaited<DashboardData["profile"]>; loading?: boolean;
}) {
  const overview = profile?.status === "ok" ? profile.value : undefined;
  if (!loading && (!overview || overview.verification.completed)) return null;
  const verification = overview?.profile.country ? verificationCopy(overview) : null;
  return <section aria-labelledby="onboarding-title" className={styles.onboardingPanel} aria-busy={loading || undefined}>
    <div className={styles.onboarding}>
      <Image src="/customer/identity-verification.png" alt="" width={38} height={48} className={styles.badge} />
      <div>
        <h2 id="onboarding-title">{loading ? <><span className="sr-only">Onboarding</span><SkeletonText width={19} /></> : verification?.title ?? "Complete Onboarding"}</h2>
        <p>{loading ? <SkeletonText width={56} /> : verification?.detail ?? "Verify your account to unlock splitting and get a dedicated account number."}</p>
      </div>
      <Link href="/onboarding" className={buttonVariants({ className: styles.onboardingAction })}>
        Continue onboarding <span aria-hidden="true">→</span>
      </Link>
    </div>
  </section>;
}

function SalaryBalance({ customer, result, loading = false }: {
  customer: DashboardCustomer; result?: Awaited<DashboardData["salary"]>; loading?: boolean;
}) {
  const salary = result?.status === "ok" ? result.value : undefined;
  return <li className={styles.balance} aria-busy={loading || undefined}>
    <h2>{metricLabels[0]}</h2>
    <div className={styles.balanceValue}>
      {loading ? <SkeletonText width={8} /> : <BalanceValue value={money(salary?.balanceMinor)} />}
    </div>
    {salary?.heldMinor && salary.heldMinor !== "0" && <p className="text-sm">
      {money(salary.availableMinor)} available · {money(salary.heldMinor)} held
    </p>}
    <div className={styles.metricFoot}>
      <span>{loading ? <SkeletonText width={19} /> : salary?.account
        ? `••••••${salary.account.last4} ${[customer.firstName, customer.lastName].filter(Boolean).join(" ")}`
        : "Salary account"}</span>
      <Link href="/salary-account" className={styles.actionLink}>View Account Details</Link>
    </div>
  </li>;
}

function PendingNotices() {
  return <ul className={styles.pendingNotices} aria-hidden="true">
    {[0, 1, 2].map((slot) => <li key={slot}>
      <i /><SkeletonText width={18} /><SkeletonText width={6} />
    </li>)}
  </ul>;
}

function PendingActivityRows() {
  return [0, 1, 2, 3, 4].map((slot) => <tr key={slot} inert>
    <th scope="row"><span className={ledgerStyles.rowLink}>
      <span className={ledgerStyles.direction} /><SkeletonText width={19} />
    </span></th>
    <td><span className={ledgerStyles.category}><SkeletonText width={8} /></span></td>
    <td><SkeletonText width={12} /></td>
    <td><span className={ledgerStyles.status}><SkeletonText width={8} /></span></td>
    <td><SkeletonText width={9} /></td>
  </tr>);
}
function DashboardView({ customer, filters, now, data, stream }: {
  customer: DashboardCustomer; filters: DashboardFilters; now: Date; data?: DashboardData; stream: boolean;
}) {
  const { month, activity } = filters;
  const href = (values: DashboardFilters, anchor: string) => dashboardHref(values, anchor, !stream);
  const localHour = Number(hour.format(now));
  const greeting = localHour < 12 ? "Good Morning" : localHour < 18 ? "Good Afternoon" : "Good Evening";

  return <div className={styles.dashboard}>
    {!data && <p className="sr-only" role="status">Loading dashboard data</p>}
    <header className={styles.banner}>
      <div className={styles.greeting}>
        <div className={styles.greetingText}>
          <h1>{greeting}{customer.firstName ? `, ${customer.firstName}!` : "!"}</h1>
          <p>{date.format(now)}</p>
        </div>
        <section className={styles.notice} aria-labelledby="dashboard-notifications">
          <div><h2 id="dashboard-notifications">Notifications</h2><Link href="/notifications" aria-label="View all notifications" prefetch={false}>View all <span className={styles.chevron} aria-hidden="true" /></Link></div>
          <DashboardSection stream={stream} source={data?.notices} fallback={<PendingNotices />}>
            {(notices) => notices.status === "ok" ? (notices.value.items.length ? <NoticeList items={notices.value.items} preview /> :
              <p>No notifications yet.</p>) : <p>Notifications are temporarily unavailable.</p>}
          </DashboardSection>
        </section>
        <Link href="/wallets/new" className={buttonVariants({ className: styles.createWallet })}><span aria-hidden="true">+</span> Create Wallet</Link>
      </div>
    </header>
    <DashboardSection stream={stream} source={data?.profile} fallback={<OnboardingPanel loading />}>
      {(profile) => <OnboardingPanel profile={profile} />}
    </DashboardSection>
    <SummaryCarousel labels={metricLabels}>
      <DashboardSection stream={stream} source={data?.salary} fallback={<SalaryBalance customer={customer} loading />}>
        {(result) => <SalaryBalance customer={customer} result={result} />}
      </DashboardSection>
      <DashboardSection stream={stream} source={data?.execution} key={month} fallback={
        <Metric label={metricLabels[1]} href="/split-rules/history" value={<SkeletonText width={8} />}>
          <SkeletonText width={11} /><SkeletonText width={8} />
        </Metric>
      }>
        {(result) => {
          const execution = result.status === "ok" ? result.value : undefined;
          const latest = execution?.latest;
          return <Metric label={metricLabels[1]} href="/split-rules/history" value={money(execution ? latest?.allocatedMinor ?? "0" : undefined)}>
            <span>{latest ? "Latest split" : execution ? "No split yet" : "Unavailable"}</span>
            {latest && <span>{executionStatus[latest.status]}</span>}
          </Metric>;
        }}
      </DashboardSection>
      <DashboardSection stream={stream} source={data?.wallets} fallback={
        <Metric label={metricLabels[2]} href="/wallets" value={<SkeletonText width={8} />}>
          <SkeletonText width={12} /><SkeletonText width={12} />
        </Metric>
      }>
        {(wallets) => <Metric label={metricLabels[2]} href="/wallets" value={money(wallets?.balance)}>
          <span>{wallets ? `${wallets.count} active ${wallets.count === 1 ? "wallet" : "wallets"}` : "Unavailable"}</span>
          {wallets && <span>{wallets.count ? `${wallets.targets} target ${wallets.targets === 1 ? "wallet" : "wallets"}` : "No wallet created"}</span>}
        </Metric>}
      </DashboardSection>
      <DashboardSection stream={stream} source={data?.salary} fallback={
        <Metric label={metricLabels[3]} href="/salary-account#salary-income" value={<SkeletonText width={10} />}>
          <span>Fund Status</span><span className={styles.fundStatus}><SkeletonText width={9} /></span>
        </Metric>
      }>
        {(result) => {
          const salary = result.status === "ok" ? result.value : undefined;
          return <Metric label={metricLabels[3]} href="/salary-account#salary-income" value={salary?.nextExpectedDate ? formatSalaryDate(salary.nextExpectedDate) : "—"}>
            <span>Fund Status</span>
            <span className={styles.fundStatus} data-awaiting={Boolean(salary?.awaitingDate)}>
              {salary?.awaitingDate ? "Awaiting salary" : salary?.nextExpectedDate ? "Expected" : "Unavailable"}
            </span>
          </Metric>;
        }}
      </DashboardSection>
    </SummaryCarousel>
    <div className={styles.splitActions}>
      <Link href="/transactions?statement=1&source=dashboard" className={ledgerStyles.exportSecondary}>Export statement</Link>
      <DashboardSection stream={stream} source={data?.eligibility} fallback={null}>
        {(eligible) => eligible.status === "ok" && eligible.value.items.length > 0 &&
          <Link href="/split-rules/run-now?from=dashboard" className={buttonVariants()}>Run Now</Link>}
      </DashboardSection>
    </div>
    <div className={styles.panels}>
      <div className={styles.charts}>
        <DashboardSection stream={stream} source={data?.execution} key={month} fallback={<CashFlow loading />}>
          {(result) => {
            const execution = result.status === "ok" ? result.value : undefined;
            return <CashFlow key={execution?.months[0]?.month} months={execution?.months}
              previousHref={execution?.previousMonth ? href({ month: execution.previousMonth, activity }, "cash-flow") : undefined}
              nextHref={execution?.nextMonth ? href({ month: execution.nextMonth, activity }, "cash-flow") : undefined} />;
          }}
        </DashboardSection>
        <DashboardSection stream={stream} source={data?.forecast} fallback={<SalaryPartition forecast={null} loading />}>
          {(result) => <SalaryPartition forecast={result.status === "ok" ? result.value : null} unavailable={result.status !== "ok"} />}
        </DashboardSection>
      </div>
      <div className={styles.desktopDetails}>
        <ActivityPanel data={data?.activity} filters={filters} stream={stream} />
        <DashboardSection stream={stream} source={data?.wallets} fallback={<WalletPreview loading />}>
          {(wallets) => <WalletPreview wallets={wallets?.preview} />}
        </DashboardSection>
      </div>
    </div>
  </div>;
}

function ActivityPanel({ data, filters, stream }: { data?: DashboardData["activity"]; filters: DashboardFilters; stream: boolean }) {
  const { month, activity } = filters;
  return <section className={styles.activity} aria-labelledby="activity-heading" id="recent-activity">
    <header className={ledgerStyles.heading}>
      <h2 id="activity-heading">Recent Activity &amp; Splits</h2>
      <TransactionTabs category={activity} href={(filter) => dashboardHref({ month, activity: filter }, "recent-activity", !stream)} />
    </header>
    <DashboardSection stream={stream} source={data} key={activity} fallback={<>
      <TransactionTable items={[]} pendingRows={<PendingActivityRows />} detailHref={() => "/transactions"} />
      <ActivityFooter count={<SkeletonText width={22} />} />
    </>}>
      {(feed) => <>
        <TransactionTable items={feed.status === "ok" ? feed.value.items : []} unavailable={feed.status !== "ok"}
          detailHref={(transaction) => `/transactions?${new URLSearchParams({ transaction, source: "dashboard", ...(activity ? { category: activity } : {}) })}`} />
        <ActivityFooter count={feed.status === "ok" ? `Showing ${feed.value.items.length} of ${feed.value.total} activity entries` : undefined} />
      </>}
    </DashboardSection>
  </section>;
}

function ActivityFooter({ count }: { count?: ReactNode }) {
  return <footer className={ledgerStyles.footer}>
    {count && <span>{count}</span>}
    <Link href="/transactions" className={styles.activityLink}>View Full Ledger <span aria-hidden="true">→</span></Link>
  </footer>;
}

async function AuthorizedDashboard({ filters, now, data, stream }: {
  filters: DashboardFilters; now: Date; data: DashboardData; stream: boolean;
}) {
  const customer = await requireCustomer();
  if (!customer) return <AccountUnavailable />;
  return <DashboardView customer={customer} filters={filters} now={now} data={data} stream={stream} />;
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [customer, requested] = await Promise.all([requireCustomer({ allowSalaryReview: true }), searchParams]);
  if (!customer) return <AccountUnavailable />;
  const filters = {
    month: salaryMonth.safeParse(requested.month).data,
    activity: transactionCategory.safeParse(requested.activity).data,
  };
  const stream = requested.render !== "complete";
  const now = new Date();
  const data = readDashboard(filters);
  const dashboard = <AuthorizedDashboard filters={filters} now={now} data={data} stream={stream} />;
  return <CustomerShell page="dashboard" streamNotifications={stream}>
    {stream ? <>
      <noscript><meta httpEquiv="refresh" content={`0;url=${dashboardHref(filters, undefined, true)}`} /></noscript>
      <Suspense fallback={<DashboardView customer={customer} filters={filters} now={now} stream />}>
        {dashboard}
      </Suspense>
    </> : dashboard}
  </CustomerShell>;
}
