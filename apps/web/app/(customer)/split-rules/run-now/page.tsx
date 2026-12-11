import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import { NavigationLink as Link } from "../../../../components/ui/navigation-link";
import { redirect } from "next/navigation";
import { CustomerDialog } from "../../../../features/customer/customer-dialog";
import { AccountUnavailable, CustomerShell } from "../../../../features/customer/customer-shell";
import { RunNowForm } from "../../../../features/split-execution/run-now-form";
import { requireCustomer } from "../../../../lib/server/require-customer";
import { splitExecutionApi } from "../../../../lib/server/split-execution-api";

export const metadata: Metadata = { title: "Run Now" };

export default async function RunNowPage({ searchParams }: { searchParams: Promise<{ after?: string; from?: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable />;
  const { after, from } = await searchParams;
  const cursor = resourceId.safeParse(after).data;
  const result = await splitExecutionApi.receipts(cursor);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found" && cursor) redirect("/split-rules/run-now");
  return (
    <CustomerShell page="split-rules">
      <CustomerDialog title="Run Now" closeHref={from === "dashboard" ? "/dashboard" : "/split-rules"}>
        {result.status === "ok" && result.value.items.length > 0 ? <RunNowForm key={cursor ?? "first"} deposits={result.value.items} />
          : <p className="rounded-xl bg-[#edf8ff] p-4 text-sm text-muted-foreground">
            {result.status === "ok" ? "There are no eligible salary deposits to split."
              : result.status === "failed" && result.problem?.code === "CAPABILITY_DENIED" ? result.problem.title
              : "Salary deposits are temporarily unavailable. Try again shortly."}
          </p>}
        {result.status === "ok" && result.value.nextCursor && (
          <Link className="mt-4 inline-flex min-h-11 items-center text-link" href={`?after=${result.value.nextCursor}${from === "dashboard" ? "&from=dashboard" : ""}`}>More salary deposits</Link>
        )}
      </CustomerDialog>
    </CustomerShell>
  );
}
