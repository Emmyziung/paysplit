import type { SplitRuleForecast } from "@paysplit/contracts/split-rules";
import { NavigationLink as Link } from "../../components/ui/navigation-link";
import type { CSSProperties } from "react";
import { SkeletonText } from "../../components/ui/skeleton-text";
import { formatNaira } from "../destinations/money";
import styles from "./split-rules-content.module.css";

const palette = ["#30a6eb", "#26ced7", "#191b1b", "#0c526f", "#183e97", "#2774a6", "#3e657f"];

export function salaryShare(part: string, baseline: string) {
  const total = BigInt(baseline);
  return total > 0n ? Number(BigInt(part) * 100_000n / total) / 1000 : 0;
}

export function AllocationForecast({ forecast, unavailable = false, loading = false }: {
  forecast: SplitRuleForecast; unavailable?: boolean; loading?: boolean;
}) {
  if (loading) return <section className={styles.allocation} aria-label="Allocation progress" aria-busy="true">
    <dl className={styles.allocationHeading}>
      {["Monthly Salary Baseline", "Total Allocated", "Spend Account Remainder"].map((label) =>
        <div key={label}><dt>{label}</dt><dd><SkeletonText width={8} /></dd></div>)}
    </dl>
    <p className={styles.progressLabel}>Allocation Progress <span><SkeletonText width={10} /></span></p>
    <div className={styles.segments} aria-hidden="true" />
    <ul className={styles.segmentLegend} aria-hidden="true">
      {palette.slice(0, 3).map((color) =>
        <li key={color}><span style={{ backgroundColor: color }} /><SkeletonText width={10} /></li>)}
    </ul>
  </section>;
  if (!forecast) return <section className={styles.allocation} aria-label="Allocation progress">
    <h2>Monthly Salary Baseline</h2>
    {unavailable ? <p role="alert">Salary forecast is temporarily unavailable.</p>
      : <Link className="text-link" href="/salary-account#salary-income">Set expected salary</Link>}
  </section>;

  const segments = forecast.allocations.map(({ ruleId, destination, amountMinor }, index) => ({
    id: ruleId, label: destination.name, amountMinor, color: palette[index % palette.length],
  }));
  if (forecast.remainderMinor !== "0") segments.push({ id: "remainder", label: "Spend Balance", amountMinor: forecast.remainderMinor, color: "#e3e5e6" });
  const allocated = Math.round(salaryShare(forecast.allocatedMinor, forecast.baselineMinor));

  return <section className={styles.allocation} aria-label="Allocation progress">
    <dl className={styles.allocationHeading}>
      <div><dt>Monthly Salary Baseline</dt><dd>{formatNaira(forecast.baselineMinor)}</dd></div>
      <div><dt>Total Allocated</dt><dd>{formatNaira(forecast.allocatedMinor)}</dd></div>
      <div><dt>Spend Account Remainder</dt><dd>{formatNaira(forecast.remainderMinor)}</dd></div>
    </dl>
    <p className={styles.progressLabel}>Allocation Progress <span>{allocated}% of Salary</span></p>
    <div className={styles.segments} aria-hidden="true">
      {segments.map((segment) => <span key={segment.id} data-remainder={segment.id === "remainder"} style={{
        "--segment-color": segment.color, width: `${salaryShare(segment.amountMinor, forecast.baselineMinor)}%`,
      } as CSSProperties} />)}
    </div>
    <ul className={styles.segmentLegend} aria-label="Expected allocations by destination">
      {segments.map((segment) => <li key={segment.id}>
        <span style={{ backgroundColor: segment.color }} aria-hidden="true" />
        <span>{segment.label}<span className="sr-only"> {formatNaira(segment.amountMinor)}</span></span>
      </li>)}
    </ul>
  </section>;
}
