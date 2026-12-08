import { resourceId } from "@paysplit/contracts/destinations";
import { splitRuleQuery } from "@paysplit/contracts/split-rules";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonVariants } from "../../../components/ui/button";
import { AccountUnavailable } from "../../../features/customer/customer-shell";
import { WalletScreen } from "../../../features/destinations/wallet-view";
import { ActiveBudget, formatAllocation } from "../../../features/split-rules/split-rule-summary";
import { requireCustomer } from "../../../lib/server/require-customer";
import { splitRulesApi } from "../../../lib/server/split-rules-api";

export const metadata: Metadata = { title: "Split Rules" };

function AllocationProgress({ allocation }: { allocation: { basisPoints: number; fixedMinor: string; currency: "NGN"; overallocated: boolean } }) {
  return (
    <section className="grid gap-3 rounded-2xl border border-[#dceefa] bg-[#edf8ff] p-4" aria-label="Allocation progress">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Allocation progress</h2>
        <ActiveBudget value={allocation} />
      </div>
      <progress className="block h-3 w-full accent-primary" aria-label="Percentage of salary assigned to active rules"
        value={Math.min(allocation.basisPoints, 10_000)} max={10_000} />
      {allocation.basisPoints > 0 && allocation.fixedMinor !== "0" && (
        <p className="text-sm text-muted-foreground">Affordability depends on the salary received.</p>
      )}
    </section>
  );
}

const filters = [
  { label: "All", status: undefined }, { label: "Active", status: "active" },
  { label: "Paused", status: "paused" }, { label: "Draft", status: "draft" },
] as const;

export default async function SplitRulesPage({ searchParams }: { searchParams: Promise<{ status?: string; after?: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable path="/split-rules" />;
  const requested = await searchParams;
  const status = splitRuleQuery.shape.status.safeParse(requested.status).data;
  const after = resourceId.safeParse(requested.after).data;
  const query = new URLSearchParams();
  if (status) query.set("status", status);
  if (after) query.set("after", after);
  const result = await splitRulesApi.list(query);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found" && after) redirect("/split-rules");
  return (
    <WalletScreen area="split-rules" title="Split Rules">
      <div className="grid gap-5">
      {result.status === "ok" && <AllocationProgress allocation={result.value.activeBudget} />}
      <section className="grid gap-4 rounded-2xl border border-border bg-card p-4 sm:p-6" aria-label="Saved split rules">
        <h2 className="font-semibold">Salary rules</h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-1 rounded-xl bg-muted/50 p-1" aria-label="Rule status">
          {filters.map((filter) => (
            <Link key={filter.label} aria-current={status === filter.status ? "page" : undefined}
              href={filter.status ? `/split-rules?status=${filter.status}` : "/split-rules"}
              className="inline-flex min-h-10 items-center rounded-lg px-3 text-sm aria-[current=page]:bg-muted aria-[current=page]:font-semibold">
              {filter.label}
            </Link>
          ))}
        </nav>
        <Link className={buttonVariants()} href="/split-rules/new">Add new rule</Link>
        </div>
        {result.status === "ok" ? <>
          {result.value.items.length ? <ul className="grid gap-3">
            {result.value.items.map((rule) => (
              <li key={rule.id} className="grid min-w-0 gap-2 rounded-xl border border-border p-4 sm:grid-cols-4">
                <h2 className="min-w-0 break-words font-semibold"><Link className="text-link" href={`/split-rules/${rule.id}`}>{rule.name}</Link></h2>
                <span className="break-words">{rule.destination.name}</span>
                <span>{formatAllocation(rule.allocation)} · Priority {rule.priority}</span>
                <span className="capitalize">{rule.status}</span>
                {rule.status === "active" && !rule.activationAllowed && (
                  <p className="text-sm text-muted-foreground sm:col-span-4">Financial eligibility is currently restricted.</p>
                )}
              </li>
            ))}
          </ul> : <p>No {status ? `${status} ` : ""}split rules yet.</p>}
          {result.value.nextCursor && <Link className="text-link"
            href={`/split-rules?${new URLSearchParams({ ...(status ? { status } : {}), after: result.value.nextCursor })}`}>More rules</Link>}
        </> : <p role="alert">Could not load split rules. Refresh to try again.</p>}
      </section>
      </div>
    </WalletScreen>
  );
}
