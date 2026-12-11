import type { executionDashboard } from "@paysplit/contracts/split-execution";
import { NavigationLink as Link } from "../../../components/ui/navigation-link";
import type { CSSProperties } from "react";
import type { z } from "zod";
import { formatNaira } from "../../../features/destinations/money";
import styles from "./dashboard.module.css";
import { SkeletonText } from "../../../components/ui/skeleton-text";

type Month = z.infer<typeof executionDashboard>["months"][number];
const tickCount = 4;
const monthShort = new Intl.DateTimeFormat("en-NG", { timeZone: "UTC", month: "short", year: "2-digit" });
const monthLong = new Intl.DateTimeFormat("en-NG", { timeZone: "UTC", month: "long", year: "numeric" });
const monthDate = (month: string) => new Date(`${month}-01T00:00:00Z`);

function tickStep(maximum: bigint) {
  const minimum = maximum > 0n ? (maximum + BigInt(tickCount - 1)) / BigInt(tickCount) : 100n;
  const base = 10n ** BigInt(minimum.toString().length - 1);
  return [1n, 2n, 5n, 10n].map((factor) => factor * base).find((step) => step >= minimum) ?? base;
}

function tickMoney(minor: bigint) {
  const units = [[100_000_000_000_000n, "T"], [100_000_000_000n, "B"], [100_000_000n, "M"], [100_000n, "k"]] as const;
  for (const [size, suffix] of units) {
    if (minor >= size) {
      const fraction = minor % size * 10n / size;
      return `₦${minor / size}${fraction ? `.${fraction}` : ""}${suffix}`;
    }
  }
  return formatNaira(String(minor));
}

export function CashFlow({ months, previousHref, nextHref, loading = false }: {
  months?: readonly Month[]; previousHref?: string; nextHref?: string; loading?: boolean;
}) {
  const rows = months ?? [];
  const totalAndMaximum = rows.reduce(({ total, maximum }, row) => {
    const wallet = BigInt(row.walletAllocatedMinor);
    const beneficiary = BigInt(row.beneficiaryTransferredMinor);
    return { total: total + wallet + beneficiary, maximum: [maximum, wallet, beneficiary].reduce((max, value) => value > max ? value : max) };
  }, { total: 0n, maximum: 0n });
  const step = tickStep(totalAndMaximum.maximum);
  const { maximum } = totalAndMaximum;
  const intervals = maximum > 0n ? Number((maximum + step - 1n) / step) : tickCount;
  const peak = step * BigInt(intervals);
  const ticks = Array.from({ length: intervals + 1 }, (_, offset) => step * BigInt(intervals - offset));
  const height = (amount: string) => Number(BigInt(amount) * 1000n / peak) / 10;
  const first = rows[0];
  const last = rows.at(-1);
  const period = first && last ? `${monthShort.format(monthDate(first.month))}${first.month === last.month ? "" : ` – ${monthShort.format(monthDate(last.month))}`}` : null;

  return <section className={styles.flow} aria-labelledby="cash-flow-heading" id="cash-flow" aria-busy={loading || undefined}>
    <h2 id="cash-flow-heading">Salary Allocation &amp; Split Cash Flow</h2>
    <div className={styles.flowHeading}>
      <div><p>{loading ? <SkeletonText width={8} /> : months ? formatNaira(String(totalAndMaximum.total)) : "—"}</p>
        <span className="text-xs text-muted-foreground">Allocated this period</span></div>
      <div className={styles.chartControls}>
        <div className={styles.legend}><span>Wallets</span><span>Beneficiaries</span></div>
        {loading ? <div className={styles.period}><SkeletonText width={13} /></div> : period && <nav className={styles.period} aria-label="Cash flow periods">
          {previousHref && <Link href={previousHref} aria-label="Previous allocation period">‹</Link>}
          <span>{period}</span>
          {nextHref && <Link href={nextHref} aria-label="Next allocation period">›</Link>}
        </nav>}
      </div>
    </div>
    {!loading && rows.length === 0 ? <p className={styles.chartEmpty}>{months ? "No allocations yet" : "Cash flow is temporarily unavailable"}</p> :
      <div className={styles.graph}>
        <ul className={styles.axis} aria-label="Allocation scale in naira">
          {ticks.map((tick) => <li key={String(tick)}>{loading ? <SkeletonText width={5} /> : tickMoney(tick)}</li>)}
        </ul>
        <div className={styles.chartScroll} data-cash-flow-plot>
          <div className={styles.chartGrid} style={{ "--month-count": loading ? 9 : rows.length, "--mobile-columns": Math.max(4, rows.length) } as CSSProperties}>
            <div className={styles.gridLines} data-cash-flow-grid aria-hidden="true">{ticks.map((tick) => <span key={String(tick)} />)}</div>
            {loading && <div className={styles.chartLoadingMonths} aria-hidden="true">
              {[0, 1, 2, 3].map((slot) => <SkeletonText key={slot} width={5} />)}
            </div>}
            {rows.map((row) => {
              const label = monthLong.format(monthDate(row.month));
              const tipId = `cash-flow-${row.month}`;
              const shortLabel = monthShort.formatToParts(monthDate(row.month));
              const walletHeight = height(row.walletAllocatedMinor);
              const beneficiaryHeight = height(row.beneficiaryTransferredMinor);
              return <div className={styles.month} key={row.month} style={{
                "--month-anchor": `--${tipId}`,
                "--bar-tip": `${Math.max(walletHeight, beneficiaryHeight)}%`,
              } as CSSProperties}>
                <button type="button" className={styles.barGroup} popoverTarget={tipId}
                  aria-label={`${label}. Wallet allocations ${formatNaira(row.walletAllocatedMinor)}. Beneficiary transfers ${formatNaira(row.beneficiaryTransferredMinor)}.`}>
                  <span style={{ height: `${walletHeight}%` }} />
                  <span style={{ height: `${beneficiaryHeight}%` }} />
                  <i className={styles.barTipAnchor} aria-hidden="true" />
                </button>
                <span className={styles.monthLabel} aria-hidden="true">{shortLabel.map(({ type, value }) => type === "year"
                  ? <span key={type}>{value}</span> : value)}</span>
                <div id={tipId} className={styles.chartTip} popover="auto" role="status">
                  <strong>{label}</strong>
                  <div><i aria-hidden="true" />Wallet allocations <b>{formatNaira(row.walletAllocatedMinor)}</b></div>
                  <div><i aria-hidden="true" />Beneficiary transfers <b>{formatNaira(row.beneficiaryTransferredMinor)}</b></div>
                </div>
              </div>;
            })}
          </div>
        </div>
      </div>}
  </section>;
}
