import type { RuleBudget, SplitRuleView } from "@paysplit/contracts/split-rules";
import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonVariants } from "../../components/ui/button";
import { splitRulesApi } from "../../lib/server/split-rules-api";
import { formatNaira } from "../destinations/money";
import destinationStyles from "../destinations/wallet-view.module.css";
import { formatAllocation } from "./split-rule-summary";
import styles from "./split-rules-content.module.css";

const filters = [
  { label: "All", status: undefined }, { label: "Active", status: "active" },
  { label: "Paused", status: "paused" }, { label: "Draft", status: "draft" },
] as const;

type Status = typeof filters[number]["status"];
const date = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeZone: "Africa/Lagos" });

export function AddRuleLink() {
  return <Link className={buttonVariants({ className: `${styles.addRule} ${destinationStyles.brandButton}` })} href="/split-rules/new">
    <span aria-hidden="true">+</span> Add new rule
  </Link>;
}

function AllocationProgress({ budget }: { budget: RuleBudget }) {
  const percent = budget.basisPoints / 100;
  return (
    <section className={styles.allocation} aria-label="Allocation progress">
      <div className={styles.allocationHeading}>
        <div><h2>Active percentage</h2><strong>{percent}%</strong></div>
        <div><h2>Active fixed amount</h2><strong>{formatNaira(budget.fixedMinor)}</strong></div>
      </div>
      <div className={styles.progressLabel}><span>Allocation progress</span><span>{percent}% of confirmed salary</span></div>
      <progress className={styles.progress} aria-label="Percentage of salary assigned to active rules" value={Math.min(budget.basisPoints, 10_000)} max={10_000} />
      {budget.basisPoints > 0 && budget.fixedMinor !== "0" && <p>Affordability depends on the salary received.</p>}
    </section>
  );
}

function RulesTable({ rules }: { rules: SplitRuleView[] }) {
  return (
    <div className={styles.tableCard}>
      <table className={styles.table} aria-label="Salary rules">
        <thead>
          <tr>
            <th scope="col">Rule name</th><th scope="col">Destination</th><th scope="col">Allocation</th>
            <th scope="col">Priority</th><th scope="col">Date created</th><th scope="col">Status</th><th scope="col">Action</th>
          </tr>
        </thead>
        <tbody>
          {rules.map((rule) => (
            <tr key={rule.id}>
              <th scope="row"><Link href={`/split-rules/${rule.id}`} className={styles.ruleLink}>{rule.name}</Link></th>
              <td className={styles.destination}>{rule.destination.name} · {rule.destination.kind === "wallet" ? "Wallet" : "Beneficiary"}</td>
              <td className={styles.method}>{formatAllocation(rule.allocation)}</td>
              <td className={styles.priority}><span className={styles.mobileOnly}>Priority </span>{rule.priority}</td>
              <td className={styles.created}><time dateTime={rule.createdAt}>{date.format(new Date(rule.createdAt))}</time></td>
              <td className={styles.status}>
                <span className={styles.badge} data-status={rule.status}>{rule.status}</span>
                {rule.status === "active" && !rule.activationAllowed && <span className={styles.restricted}>Eligibility restricted</span>}
              </td>
              <td className={styles.edit}><Link href={`/split-rules/${rule.id}/edit`} aria-label={`Edit ${rule.name}`} className="text-link">Edit</Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export async function SplitRulesContent({ status, after }: { status?: Status; after?: string }) {
  const query = new URLSearchParams();
  if (status) query.set("status", status);
  if (after) query.set("after", after);
  const result = await splitRulesApi.list(query);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found" && after) redirect("/split-rules");
  return (
    <div className={styles.summaryPanel}>
      {result.status === "ok" && <AllocationProgress budget={result.value.activeBudget} />}
      <section className={styles.savedRules} aria-labelledby="salary-rules-title">
        <div className={styles.tools}>
          <h2 id="salary-rules-title">All Salary Rules</h2>
          <nav className={styles.filters} aria-label="Rule status">
            {filters.map((filter) => (
              <Link key={filter.label} aria-current={status === filter.status ? "page" : undefined}
                href={filter.status ? `/split-rules?status=${filter.status}` : "/split-rules"}>{filter.label}</Link>
            ))}
          </nav>
          <div className={styles.mobileOnly}><AddRuleLink /></div>
        </div>
        {result.status === "ok" ? <>
          {result.value.items.length ? <RulesTable rules={result.value.items} /> : <p className={styles.empty}>No {status ? `${status} ` : ""}split rules yet.</p>}
          {result.value.nextCursor && <Link className="text-link"
            href={`/split-rules?${new URLSearchParams({ ...(status ? { status } : {}), after: result.value.nextCursor })}`}>More rules</Link>}
        </> : <p role="alert" className={styles.empty}>Could not load split rules. Refresh to try again.</p>}
      </section>
    </div>
  );
}
