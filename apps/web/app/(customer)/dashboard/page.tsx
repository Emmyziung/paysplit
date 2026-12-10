import type { SalaryAccountView } from "@paysplit/contracts/salary-account";
import type { RuleBudget } from "@paysplit/contracts/split-rules";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { buttonVariants } from "../../../components/ui/button";
import { AccountUnavailable, CustomerShell } from "../../../features/customer/customer-shell";
import { decimalFromMinor, formatNaira } from "../../../features/destinations/money";
import type { Wallet } from "../../../features/destinations/wallet-view";
import { verificationCopy } from "../../../features/onboarding/verification-status";
import { BalanceValue } from "../../../features/salary-account/balance-value";
import { DepositActivity } from "../../../features/salary-account/deposit-activity";
import { formatSalaryDate } from "../../../features/salary-account/salary-summary";
import { destinationsApi } from "../../../lib/server/destinations-api";
import { onboardingApi } from "../../../lib/server/onboarding-api";
import { requireCustomer } from "../../../lib/server/require-customer";
import { salaryAccountApi } from "../../../lib/server/salary-account-api";
import { splitRulesApi } from "../../../lib/server/split-rules-api";
import styles from "./dashboard.module.css";
import { SummaryCarousel } from "./summary-carousel";

export const metadata: Metadata = { title: "Dashboard" };
export const maxDuration = 90;

const timeZone = "Africa/Lagos";
const date = new Intl.DateTimeFormat("en-NG", { timeZone, weekday: "long", day: "numeric", month: "long", year: "numeric" });
const hour = new Intl.DateTimeFormat("en-NG", { timeZone, hour: "numeric", hourCycle: "h23" });
const cashflowMonth = new Intl.DateTimeFormat("en-NG", { timeZone: "UTC", month: "short", year: "2-digit" });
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

function allocationValue(budget: RuleBudget | undefined, salary: SalaryAccountView | undefined) {
  if (!budget) return "—";
  const expected = salary?.preferences.expectedAmountMinor;
  if (expected) return money((BigInt(budget.fixedMinor) + BigInt(expected) * BigInt(budget.basisPoints) / 10_000n).toString());
  if (!budget.basisPoints) return money(budget.fixedMinor);
  const percentage = decimalFromMinor(String(budget.basisPoints)).replace(/\.00$/, "");
  return budget.fixedMinor === "0" ? `${percentage}%` : `${percentage}% + ${money(budget.fixedMinor)}`;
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

function CashFlow({ now }: { now: Date }) {
  const local = new Intl.DateTimeFormat("en-NG", { timeZone, year: "numeric", month: "numeric" }).formatToParts(now);
  const year = Number(local.find(({ type }) => type === "year")?.value);
  const month = Number(local.find(({ type }) => type === "month")?.value);
  const months = Array.from({ length: 9 }, (_, index) => cashflowMonth.format(new Date(Date.UTC(year, month - 9 + index, 1))));
  return (
    <section className={styles.flow} aria-labelledby="cash-flow-heading">
      <h2 id="cash-flow-heading">Salary Allocation &amp; Split Cash Flow</h2>
      <div className={styles.flowHeading}>
        <p>{zero}</p>
        <div className={styles.legend}><span>Wallets</span><span>Beneficiaries</span></div>
      </div>
      <div className={styles.plot}>
        <span className={styles.axisZero} aria-hidden="true">₦0</span>
        <p>No completed splits yet</p>
      </div>
      <div className={styles.months} aria-hidden="true">{months.map((label) => <span key={label}>{label}</span>)}</div>
    </section>
  );
}

function SalaryPartition({ balance }: { balance?: string }) {
  return (
    <section className={styles.partition} aria-labelledby="salary-partition-heading">
      <header className={styles.panelHeading}>
        <h2 id="salary-partition-heading">Salary Partition</h2>
        <Link href="/split-rules" className={styles.actionLink}>See rules <span className={styles.chevron} aria-hidden="true" /></Link>
      </header>
      <div className={styles.partitionCard}>
        <div className={styles.ring}>
          <div><span>Salary Remaining</span><strong>{money(balance)}</strong></div>
        </div>
        <div className={styles.partitions}>
          <Link href="/wallets"><strong>{zero}</strong><span>Wallets</span><i className={styles.chevron} aria-hidden="true" /></Link>
          <Link href="/beneficiaries"><strong>{zero}</strong><span>Beneficiaries</span><i className={styles.chevron} aria-hidden="true" /></Link>
        </div>
      </div>
    </section>
  );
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

export default async function DashboardPage() {
  const customer = await requireCustomer();
  if (!customer) return <AccountUnavailable path="/dashboard" />;
  const [result, account, wallets, rules] = await Promise.all([
    onboardingApi.overview(), salaryAccountApi.overview(), walletSummary(),
    splitRulesApi.list(new URLSearchParams({ status: "active", limit: "50" })),
  ]);
  const profile = result.status === "ok" ? result.value : undefined;
  const salary = account.status === "ok" ? account.value : undefined;
  const active = rules.status === "ok" ? rules.value : undefined;
  const now = new Date();
  const localHour = Number(hour.format(now));
  const greeting = localHour < 12 ? "Good Morning" : localHour < 18 ? "Good Afternoon" : "Good Evening";
  const onboarding = profile && !profile.verification.completed;
  const verification = onboarding && profile.profile.country ? verificationCopy(profile) : null;
  const latest = salary?.deposits[0];
  const notice = onboarding ? "Welcome to PaySplit. Complete onboarding to get your dedicated salary account."
    : salary?.awaitingDate ? `Awaiting salary expected on ${formatSalaryDate(salary.awaitingDate)}.`
    : latest ? `${formatNaira(latest.amountMinor)} received on ${formatSalaryDate(latest.paidAt)}.`
    : null;

  return (
    <CustomerShell page="dashboard">
      <div className={styles.dashboard}>
        <header className={styles.banner}>
          <div className={styles.greeting}>
            <div className={styles.greetingText}>
              <h1>{greeting}{customer.firstName ? `, ${customer.firstName}!` : "!"}</h1>
              <p>{date.format(now)}</p>
            </div>
            {notice && <div className={styles.notice}>
              <div><span>Account update</span><Link href={onboarding ? "/onboarding" : latest && !salary?.awaitingDate ? "/salary-account#confirmed-deposits" : "/salary-account#salary-income"}>View <span className={styles.chevron} aria-hidden="true" /></Link></div>
              <p>{notice}</p>
            </div>}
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
            <div className={styles.metricFoot}>
              <span>{salary?.account ? `••••••${salary.account.last4} ${[customer.firstName, customer.lastName].filter(Boolean).join(" ")}` : "Salary account"}</span>
              <Link href="/salary-account" className={styles.actionLink}>View Account Details</Link>
            </div>
          </li>
          <Metric label={metricLabels[1]} href="/split-rules" value={allocationValue(active?.activeBudget, salary)}>
            <span>{active ? active.items.length ? `${active.items.length}${active.nextCursor ? "+" : ""} active ${active.items.length === 1 ? "rule" : "rules"}` : "No set rule" : "Unavailable"}</span>
            {active?.activeBudget.basisPoints ? <span className={styles.percent}>
              {decimalFromMinor(String(active.activeBudget.basisPoints)).replace(/\.00$/, "")}% of salary
            </span> : null}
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

        <div className={styles.panels}>
          <div className={styles.charts}>
            <CashFlow now={now} />
            <SalaryPartition balance={salary?.balanceMinor} />
          </div>
          <div className={styles.desktopDetails}>
            <section className={styles.activity} aria-labelledby="activity-heading">
              <header className={styles.panelHeading}><h2 id="activity-heading">Recent Activity &amp; Splits</h2></header>
              <DepositActivity mode="recent" deposits={salary?.deposits.slice(0, 3) ?? []} unavailable={!salary} />
              {latest && <Link href="/salary-account#confirmed-deposits" className={styles.activityLink}>View Confirmed Deposits <span aria-hidden="true">→</span></Link>}
            </section>
            <WalletPreview wallets={wallets?.preview} />
          </div>
        </div>
      </div>
    </CustomerShell>
  );
}
