import { resourceId } from "@paysplit/contracts/destinations";
import { splitRuleQuery } from "@paysplit/contracts/split-rules";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "../../../components/ui/button";
import { BrandLoader } from "../../../components/ui/brand-loader";
import { AccountUnavailable } from "../../../features/customer/customer-shell";
import { WalletScreen } from "../../../features/destinations/wallet-view";
import { AddRuleLink, SplitRulesContent } from "../../../features/split-rules/split-rules-content";
import { SalaryForecast } from "../../../features/salary-account/salary-summary";
import { splitExecutionApi } from "../../../lib/server/split-execution-api";
import { salaryAccountApi } from "../../../lib/server/salary-account-api";
import { requireCustomer } from "../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Split Rules" };

export default async function SplitRulesPage({ searchParams }: { searchParams: Promise<{ status?: string; after?: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable path="/split-rules" />;
  const [requested, salary, eligible] = await Promise.all([searchParams, salaryAccountApi.overview(), splitExecutionApi.receipts(undefined, "1")]);
  const status = splitRuleQuery.shape.status.safeParse(requested.status).data;
  const after = resourceId.safeParse(requested.after).data;
  return (
    <WalletScreen area="split-rules" title="Split Rules" action={<span className="max-[600px]:hidden"><AddRuleLink /></span>}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link href="/split-rules/history" className={buttonVariants({ variant: "outline" })}>Split History</Link>
        {eligible.status === "ok" && eligible.value.items.length > 0 &&
          <Link href="/split-rules/run-now" className={buttonVariants()}>Run Now</Link>}
      </div>
      {salary.status === "ok" && <SalaryForecast view={salary.value} split />}
      <Suspense key={`${status ?? "all"}:${after ?? "first"}`} fallback={<BrandLoader label="Loading split rules…" />}>
        <SplitRulesContent status={status} after={after} />
      </Suspense>
    </WalletScreen>
  );
}
