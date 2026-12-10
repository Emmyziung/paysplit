import { resourceId } from "@paysplit/contracts/destinations";
import { splitRuleQuery } from "@paysplit/contracts/split-rules";
import type { Metadata } from "next";
import { Suspense } from "react";
import { BrandLoader } from "../../../components/ui/brand-loader";
import { AccountUnavailable } from "../../../features/customer/customer-shell";
import { WalletScreen } from "../../../features/destinations/wallet-view";
import { SplitRulesContent } from "../../../features/split-rules/split-rules-content";
import { SalaryForecast } from "../../../features/salary-account/salary-summary";
import { splitExecutionApi } from "../../../lib/server/split-execution-api";
import { RuleActionsMenu } from "../../../features/split-rules/rule-actions-menu";
import { salaryAccountApi } from "../../../lib/server/salary-account-api";
import { requireCustomer } from "../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Split Rules" };

export default async function SplitRulesPage({ searchParams }: { searchParams: Promise<{ status?: string; after?: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable path="/split-rules" />;
  const [requested, salary, eligible] = await Promise.all([
    searchParams, salaryAccountApi.overview(), splitExecutionApi.receipts(undefined, "1"),
  ]);
  const status = splitRuleQuery.shape.status.safeParse(requested.status).data;
  const after = resourceId.safeParse(requested.after).data;
  return (
    <WalletScreen area="split-rules" title="Split Rules" action={
      <RuleActionsMenu canRun={eligible.status === "ok" && eligible.value.items.length > 0} unavailable={eligible.status !== "ok"} />
    }>
      {salary.status === "ok" && <SalaryForecast view={salary.value} split />}
      <Suspense key={`${status ?? "all"}:${after ?? "first"}`} fallback={<BrandLoader label="Loading split rules…" />}>
        <SplitRulesContent status={status} after={after} />
      </Suspense>
    </WalletScreen>
  );
}
