import Image from "next/image";
import { NavigationLink as Link } from "../../components/ui/navigation-link";
import { SkeletonText, skeletonSlots } from "../../components/ui/skeleton-text";
import listStyles from "../../components/ui/list-viewport.module.css";
import type { ReactNode } from "react";
import type { ExecutionResult } from "@paysplit/contracts/split-execution";
import { redirectAuthenticatedAdmin } from "../../lib/server/guest-auth";
import { formatNaira } from "../destinations/money";

export const panel = "min-w-0 rounded-xl border border-slate-200 bg-white p-5";
export const statPanel = "min-w-0 rounded-2xl bg-linear-to-b from-[#e8f5ff] to-transparent p-5 sm:min-h-36";
export const textLink = "font-medium text-link underline underline-offset-2";
const date = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" });
export const adminDate = (value: string) => date.format(new Date(value));
export const eligibilityLabel: Record<string, string> = {
  eligible: "Eligible for test pay-in", verification_pending: "Verification in progress", not_verified: "Verification required",
  market_unavailable: "Sandbox pay-in unavailable", account_unavailable: "No active test salary account",
  account_restricted: "Account restricted", reconciliation_block: "Reconciliation required", already_pending: "Pay-in already pending",
};
export const runLabel = { pending: "Awaiting confirmation", confirmed: "Deposit confirmed", failed: "Failed" } as const;
export const splitLabel: Record<string, string> = {
  awaiting_deposit: "Awaiting deposit", awaiting_salary_review: "Waiting for customer salary review",
  not_salary: "Customer classified this as a non-salary deposit", awaiting_month_review: "Waiting for customer month selection",
  queued: "Split queued", run_now: "Available for customer Run Now", blocked: "Split on hold", execution_recorded: "Split recorded",
};
export const statusLabel = (status: string) => status.replaceAll("_", " ");

export function AdminBrand() {
  return <span className="flex items-center gap-2 text-lg font-semibold">
    <Image src="/landing/brand-mark.svg" width={30} height={30} alt="" /> PaySplit
  </span>;
}

export async function AdminAuthCard({ title, children }: { title: string; children: ReactNode }) {
  await redirectAuthenticatedAdmin();
  return <div data-auth-screen="" className="grid min-h-dvh grid-rows-[auto_1fr_auto] bg-[#f9fafb] sm:p-5">
    <header className="flex items-center border-b border-slate-200 bg-white px-5 py-4 sm:px-8"><AdminBrand /></header>
    <main className="grid place-items-center bg-white px-4 py-10">
      <section className="grid w-full max-w-[33.75rem] gap-6 px-2 sm:px-6">
        <h1 className="text-center text-2xl font-semibold text-slate-950">{title}</h1>{children}
      </section>
    </main>
    <footer className="border-t border-slate-200 bg-white px-5 py-4 text-sm text-muted-foreground sm:px-8">PaySplit</footer>
  </div>;
}

export function AdminTable({ title, columns, rows, reserve = 0, fill = false, loading = false }: {
  title: string; columns: string[]; rows: { key: string; cells: ReactNode[] }[]; reserve?: number; fill?: boolean; loading?: boolean;
}) {
  const empty = <p className="py-3 text-sm text-muted-foreground">No {title.toLowerCase()} to show.</p>;
  const renderedRows = loading ? skeletonSlots(reserve).map((key) => ({
    key,
    cells: columns.map((label, column) => <SkeletonText key={label} width={column === 0 ? 17 : 10} />),
  })) : rows;
  if (!renderedRows.length && !reserve && !fill) return empty;
  const table = renderedRows.length ? <table className="w-full border-collapse text-left text-sm">
      <caption className="sr-only">{title}</caption>
      <thead><tr className="bg-slate-50">{columns.map(column => <th className="px-3 py-2 font-medium text-slate-700" scope="col" key={column}>{column}</th>)}</tr></thead>
      <tbody>{renderedRows.map(row => <tr inert={loading || undefined} key={row.key} className="border-b border-slate-100 align-top">
        {row.cells.map((value, index) => <td className="min-w-20 break-words px-3 py-3" key={columns[index]}>{value}</td>)}
      </tr>)}</tbody>
    </table> : empty;
  // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to scroll wide tables at narrow viewport widths.
  return <section aria-label={`${title} table`} tabIndex={0} aria-busy={loading || undefined}
    style={reserve && !fill ? { minBlockSize: 37 + reserve * 45 } : undefined}
    className={`max-w-full overflow-x-auto focus-visible:outline-2 focus-visible:outline-ring ${fill ? listStyles.viewport : ""}`}>
    {loading && fill ? <div className={listStyles.placeholder}>{table}</div> : table}
  </section>;
}

export function ExecutionInfo({ execution }: { execution: ExecutionResult }) {
  return <div className="grid gap-4">
    <p>Split <strong className="capitalize">{statusLabel(execution.status)}</strong> · {execution.source.month} · {execution.trigger}</p>
    <dl className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
      <div><dt className="text-muted-foreground">Allocated</dt><dd>{formatNaira(execution.allocatedMinor)}</dd></div>
      <div><dt className="text-muted-foreground">Held for payout</dt><dd>{formatNaira(execution.heldMinor ?? "0")}</dd></div>
      <div><dt className="text-muted-foreground">Remaining salary</dt><dd>{formatNaira(execution.remainderMinor)}</dd></div>
    </dl>
    <AdminTable title="Rule outcomes" columns={["Destination", "Requested", "Allocated", "Status", "Reason"]}
      rows={execution.outcomes.map(outcome => ({ key: outcome.ruleId, cells: [
        outcome.destinationName, formatNaira(outcome.requestedMinor), formatNaira(outcome.actualMinor),
        statusLabel(outcome.status ?? "pending"), outcome.reason ? statusLabel(outcome.reason) : "—",
      ] }))} />
  </div>;
}

export function NextPage({ path, cursor, query }: { path: string; cursor: string | null; query?: Record<string, string | undefined> }) {
  if (!cursor) return null;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) if (value) params.set(key, value);
  params.set("after", cursor);
  return <Link className={textLink} href={`${path}?${params}`}>Next page</Link>;
}
