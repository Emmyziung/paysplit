import { salaryMonth } from "@paysplit/contracts/salary-account";
import type { SplitRuleForecast } from "@paysplit/contracts/split-rules";
import { transactionCategory } from "@paysplit/contracts/transactions";
import type { Metadata } from "next";
import Image from "next/image";
import { NavigationLink as Link } from "../../../components/ui/navigation-link";
import type { CSSProperties, ReactNode } from "react";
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

function SalaryPartition({ forecast, unavailable }: { forecast: SplitRuleForecast; unavailable: boolean }) {
  const wallet = forecast ? salaryShare(forecast.walletMinor, forecast.baselineMinor) : 0;
  const allocated = forecast ? salaryShare(forecast.allocatedMinor, forecast.baselineMinor) : 0;
  return <section className={styles.partition} aria-labelledby="salary-partition-heading">
    <header className={styles.panelHeading}>
      <h2 id="salary-partition-heading">Salary Partition</h2>
      <Link href="/split-rules" className={styles.actionLink}>See rules <span className={styles.chevron} aria-hidden="true" /></Link>
    </header>
    <div className={styles.partitionCard}>
      <div className={`${styles.ring} ${styles.forecastRing}`} style={{ "--wallet": `${wallet}%`, "--allocated": `${allocated}%` } as CSSProperties}>
        <div><span>Salary Remaining</span><strong>{money(forecast?.remainderMinor)}</strong>
          {forecast && <small>{Math.round(100 - allocated)}% left</small>}
        </div>
      </div>
      <div className={styles.partitions}>
        <Link href="/wallets"><strong>{money(forecast?.walletMinor)}</strong><span>Wallets</span><i className={styles.chevron} aria-hidden="true" /></Link>
        <Link href="/beneficiaries"><strong>{money(forecast?.beneficiaryMinor)}</strong><span>Beneficiaries</span><i className={styles.chevron} aria-hidden="true" /></Link>
      </div>
      {!forecast && (unavailable ? <p role="alert" className={styles.forecastMessage}>Salary forecast is temporarily unavailable.</p> :
        <Link className={`${styles.actionLink} ${styles.forecastMessage}`} href="/salary-account#salary-income">Set expected salary</Link>)}
    </div>
  </section>;
}

function WalletPreview({ wallets }: { wallets: Wallet[] | undefined }) {
  return (
    <section className={styles.wallets} aria-labelledby="wallets-heading">
      <header className={styles.panelHeading}>
        <h2 id="wallets-heading">Wallets</h2>
        <Link href="/wallets" className={styles.iconLink} aria-label="View wallets"><span className={styles.chevron} aria-hidden="true" /></Link>
      </header>
      {wallets?.length ? <ul className={styles.walletStack}>
        {wallets.map((wallet) => <li key={wallet.id} data-category={wallet.category}>
          <Link href={`/wallets/${wallet.id}`}>
            <span className={styles.walletIcon} aria-hidden="true"><Image src="/customer/rule-wallet.png" alt="" width={24} height={24} loading="eager" unoptimized /></span>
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

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const customer = await requireCustomer();
  if (!customer) return <AccountUnavailable />;
  const requested = await searchParams;
  const month = salaryMonth.safeParse(requested.month).data;
  const activity = transactionCategory.safeParse(requested.activity).data;
  const activityQuery = new URLSearchParams({ limit: "5" });
  if (activity) activityQuery.set("category", activity);
  const dashboardHref = (values: { month?: string; activity?: ActivityCategory }, anchor: string) => {
    const query = new URLSearchParams();
    if (values.month) query.set("month", values.month);
    if (values.activity) query.set("activity", values.activity);
    return `/dashboard${query.size ? `?${query}` : ""}#${anchor}`;
  };
  const [result, account, wallets, executions, eligible, forecast, feed, notices] = await Promise.all([
    onboardingApi.overview(), salaryAccountApi.overview(), walletSummary(),
    splitExecutionApi.dashboard(month), splitExecutionApi.receipts(undefined, "1"),
    splitRulesApi.forecast(), transactionsApi.list(activityQuery), notificationsApi.summary(),
  ]);
  const profile = result.status === "ok" ? result.value : undefined;
  const salary = account.status === "ok" ? account.value : undefined;
  const execution = executions.status === "ok" ? executions.value : undefined;
  const latestRun = execution?.latest;
  const now = new Date();
  const localHour = Number(hour.format(now));
  const greeting = localHour < 12 ? "Good Morning" : localHour < 18 ? "Good Afternoon" : "Good Evening";
  const onboarding = profile && !profile.verification.completed;
  const verification = onboarding && profile.profile.country ? verificationCopy(profile) : null;

  return (
    <CustomerShell page="dashboard">
      <div className={styles.dashboard}>
        <header className={styles.banner}>
          <div className={styles.greeting}>
            <div className={styles.greetingText}>
              <h1>{greeting}{customer.firstName ? `, ${customer.firstName}!` : "!"}</h1>
              <p>{date.format(now)}</p>
            </div>
            <section className={styles.notice} aria-labelledby="dashboard-notifications">
              <div><h2 id="dashboard-notifications">Notifications</h2><Link href="/notifications" aria-label="View all notifications" prefetch={false}>View all <span className={styles.chevron} aria-hidden="true" /></Link></div>
              {notices.status === "ok" ? (notices.value.items.length ? <NoticeList items={notices.value.items} preview /> :
                <p>No notifications yet.</p>) : <p>Notifications are temporarily unavailable.</p>}
            </section>
            <Link href="/wallets/new" className={buttonVariants({ className: styles.createWallet })}><span aria-hidden="true">+</span> Create Wallet</Link>
          </div>
        </header>
        {onboarding && (
          <section aria-labelledby="onboarding-title" className={styles.onboardingPanel}>
            <div className={styles.onboarding}>
              <Image src="/customer/identity-verification.png" alt="" width={38} height={48} className={styles.badge} />
              <div>
                <h2 id="onboarding-title">{verification?.title ?? "Complete Onboarding"}</h2>
                <p>{verification?.detail ?? "Verify your account to unlock splitting and get a dedicated account number."}</p>
              </div>
              <Link href="/onboarding" className={buttonVariants({ className: styles.onboardingAction })}>Continue onboarding <span aria-hidden="true">→</span></Link>
            </div>
          </section>
        )}
        <SummaryCarousel labels={metricLabels}>
          <li className={styles.balance}>
            <h2>{metricLabels[0]}</h2>
            <div className={styles.balanceValue}><BalanceValue value={money(salary?.balanceMinor)} /></div>
            {salary?.heldMinor && salary.heldMinor !== "0" && <p className="text-sm">
              {money(salary.availableMinor)} available · {money(salary.heldMinor)} held
            </p>}
            <div className={styles.metricFoot}>
              <span>{salary?.account ? `••••••${salary.account.last4} ${[customer.firstName, customer.lastName].filter(Boolean).join(" ")}` : "Salary account"}</span>
              <Link href="/salary-account" className={styles.actionLink}>View Account Details</Link>
            </div>
          </li>
          <Metric label={metricLabels[1]} href="/split-rules/history" value={money(execution ? latestRun?.allocatedMinor ?? "0" : undefined)}>
            <span>{latestRun ? "Latest split" : execution ? "No split yet" : "Unavailable"}</span>
            {latestRun && <span>{executionStatus[latestRun.status]}</span>}
          </Metric>
          <Metric label={metricLabels[2]} href="/wallets" value={money(wallets?.balance)}>
            <span>{wallets ? `${wallets.count} active ${wallets.count === 1 ? "wallet" : "wallets"}` : "Unavailable"}</span>
            {wallets && <span>{wallets.count ? `${wallets.targets} target ${wallets.targets === 1 ? "wallet" : "wallets"}` : "No wallet created"}</span>}
          </Metric>
          <Metric label={metricLabels[3]} href="/salary-account#salary-income" value={salary?.nextExpectedDate ? formatSalaryDate(salary.nextExpectedDate) : "—"}>
            <span>Fund Status</span>
            <span className={styles.fundStatus} data-awaiting={Boolean(salary?.awaitingDate)}>
              {salary?.awaitingDate ? "Awaiting salary" : salary?.nextExpectedDate ? "Expected" : "Unavailable"}
            </span>
          </Metric>
        </SummaryCarousel>

        <div className={styles.splitActions}>
          <Link href="/transactions?statement=1&source=dashboard" className={ledgerStyles.exportSecondary}>Export statement</Link>
          {eligible.status === "ok" && eligible.value.items.length > 0 &&
            <Link href="/split-rules/run-now?from=dashboard" className={buttonVariants()}>Run Now</Link>
          }
        </div>
        <div className={styles.panels}>
          <div className={styles.charts}>
            <CashFlow key={execution?.months[0]?.month} months={execution?.months}
              previousHref={execution?.previousMonth ? dashboardHref({ month: execution.previousMonth, activity }, "cash-flow") : undefined}
              nextHref={execution?.nextMonth ? dashboardHref({ month: execution.nextMonth, activity }, "cash-flow") : undefined} />
            <SalaryPartition forecast={forecast.status === "ok" ? forecast.value : null} unavailable={forecast.status !== "ok"} />
          </div>
          <div className={styles.desktopDetails}>
            <section className={styles.activity} aria-labelledby="activity-heading" id="recent-activity">
              <header className={ledgerStyles.heading}>
                <h2 id="activity-heading">Recent Activity &amp; Splits</h2>
                <TransactionTabs category={activity} href={(filter) => dashboardHref({ month, activity: filter }, "recent-activity")} />
              </header>
              <TransactionTable items={feed.status === "ok" ? feed.value.items : []} unavailable={feed.status !== "ok"}
                detailHref={(transaction) => `/transactions?${new URLSearchParams({ transaction, source: "dashboard", ...(activity ? { category: activity } : {}) })}`} />
              <footer className={ledgerStyles.footer}>
                {feed.status === "ok" && <span>Showing {feed.value.items.length} of {feed.value.total} activity entries</span>}
                <Link href="/transactions" className={styles.activityLink}>View Full Ledger <span aria-hidden="true">→</span></Link>
              </footer>
            </section>
            <WalletPreview wallets={wallets?.preview} />
          </div>
        </div>
      </div>
    </CustomerShell>
  );
}
