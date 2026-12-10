import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AccountUnavailable } from "../../../../../features/customer/customer-shell";
import { WalletScreen } from "../../../../../features/destinations/wallet-view";
import { formatSalaryDate, formatSalaryMonth } from "../../../../../features/salary-account/salary-summary";
import { executionStatus, ExecutionTotals } from "../../../../../features/split-execution/history";
import { OutcomeBreakdown } from "../../../../../features/split-execution/outcome-breakdown";
import { RefreshExecution } from "../../../../../features/split-execution/refresh-execution";
import { requireCustomer } from "../../../../../lib/server/require-customer";
import { splitExecutionApi } from "../../../../../lib/server/split-execution-api";

export const metadata: Metadata = { title: "Split details" };

export default async function SplitDetailPage({ params }: { params: Promise<{ executionId: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable path="/split-rules" />;
  const id = resourceId.safeParse((await params).executionId).data;
  if (!id) notFound();
  const result = await splitExecutionApi.read(id);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found") notFound();
  return (
    <WalletScreen area="split-rules" title="Split details" back={{ href: "/split-rules/history", label: "Back", breadcrumb: "Split History" }}>
      {result.status === "ok" ? (
        <section className="grid gap-5">
          <header className="grid gap-4 rounded-2xl bg-[#edf8ff] p-4 sm:p-6">
            <div>
              <h2 className="text-lg font-semibold">{result.value.trigger === "automatic" ? "Automatic split" : "Run Now split"} · {formatSalaryMonth(result.value.source.month)}</h2>
              <p className="text-sm text-muted-foreground">{executionStatus[result.value.status]} · {formatSalaryDate(result.value.executedAt)}</p>
            </div>
            <ExecutionTotals run={result.value} />
            {result.value.status === "pending" && <RefreshExecution />}
          </header>
          <OutcomeBreakdown outcomes={result.value.outcomes} />
        </section>
      ) : <p role="alert">Could not load this split. Try again shortly.</p>}
    </WalletScreen>
  );
}
