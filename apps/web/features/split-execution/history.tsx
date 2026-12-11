import type { ExecutionResult } from "@paysplit/contracts/split-execution";
import { NavigationLink as Link } from "../../components/ui/navigation-link";
import { formatNaira } from "../destinations/money";
import { formatSalaryDate, formatSalaryMonth } from "../salary-account/salary-summary";

export const executionStatus: Record<ExecutionResult["status"], string> = {
  successful: "Successful", partial: "Partially completed", no_allocation: "No allocations",
  pending: "Pending", failed: "Failed", reversed: "Reversed",
};

export function ExecutionTotals({ run }: { run: ExecutionResult }) {
  return (
    <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
      <div><dt className="text-muted-foreground">Salary used</dt><dd className="mt-1 font-semibold">{formatNaira(run.source.amountMinor)}</dd></div>
      <div><dt className="text-muted-foreground">Wallet allocations</dt><dd className="mt-1 font-semibold">{formatNaira(run.walletAllocatedMinor ?? run.allocatedMinor)}</dd></div>
      <div><dt className="text-muted-foreground">Beneficiary transfers</dt><dd className="mt-1 font-semibold">{formatNaira(run.beneficiaryTransferredMinor ?? "0")}</dd></div>
      <div><dt className="text-muted-foreground">Remainder</dt><dd className="mt-1 font-semibold">{formatNaira(run.remainderMinor)}</dd></div>
      {run.heldMinor && run.heldMinor !== "0" && <div><dt className="text-muted-foreground">Held for payout</dt>
        <dd className="mt-1 font-semibold">{formatNaira(run.heldMinor)}</dd></div>}
    </dl>
  );
}

export function ExecutionCard({ run }: { run: ExecutionResult }) {
  return (
    <article className="grid gap-4 rounded-2xl border border-[#dce7ef] bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold"><Link className="text-link hover:underline" href={`/split-rules/history/${run.id}`}>
            {run.trigger === "automatic" ? "Automatic split" : "Run Now split"} · {formatSalaryMonth(run.source.month)}
          </Link></h2>
          <time className="text-sm text-muted-foreground" dateTime={run.executedAt}>{formatSalaryDate(run.executedAt)}</time>
        </div>
        <span className="rounded-full bg-[#eef5fa] px-2.5 py-1 text-xs text-[#344054]">{executionStatus[run.status]}</span>
      </div>
      <ExecutionTotals run={run} />
    </article>
  );
}
