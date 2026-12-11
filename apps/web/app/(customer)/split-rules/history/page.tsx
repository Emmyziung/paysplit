import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import { NavigationLink as Link } from "../../../../components/ui/navigation-link";
import { redirect } from "next/navigation";
import { AccountUnavailable } from "../../../../features/customer/customer-shell";
import { WalletScreen } from "../../../../features/destinations/wallet-view";
import { ExecutionCard } from "../../../../features/split-execution/history";
import { requireCustomer } from "../../../../lib/server/require-customer";
import { splitExecutionApi } from "../../../../lib/server/split-execution-api";

export const metadata: Metadata = { title: "Split History" };

export default async function SplitHistoryPage({ searchParams }: { searchParams: Promise<{ after?: string; ruleId?: string; walletId?: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable />;
  const requested = await searchParams;
  const query = new URLSearchParams();
  for (const key of ["after", "ruleId", "walletId"] as const) {
    const value = resourceId.safeParse(requested[key]).data;
    if (value) query.set(key, value);
  }
  const result = await splitExecutionApi.history(query);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found" && query.has("after")) {
    query.delete("after");
    redirect(`/split-rules/history?${query}`);
  }
  if (result.status === "ok" && result.value.nextCursor) query.set("after", result.value.nextCursor);
  return (
    <WalletScreen area="split-rules" title="Split History" back={{ href: "/split-rules", label: "Back", breadcrumb: "Split Rules" }}>
      <div className="grid gap-3">
        {result.status === "ok" && result.value.items.length
          ? result.value.items.map((run) => <ExecutionCard key={run.id} run={run} />)
          : <p className="rounded-2xl bg-white p-5 text-muted-foreground">{result.status === "ok"
            ? "No split executions yet." : "Split history is temporarily unavailable."}</p>}
        {result.status === "ok" && result.value.nextCursor && (
          <Link href={`?${query}`} className="mt-2 inline-flex min-h-11 w-fit items-center text-link">More splits</Link>
        )}
      </div>
    </WalletScreen>
  );
}
