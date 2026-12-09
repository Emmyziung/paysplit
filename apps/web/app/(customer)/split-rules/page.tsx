import { resourceId } from "@paysplit/contracts/destinations";
import { splitRuleQuery } from "@paysplit/contracts/split-rules";
import type { Metadata } from "next";
import { Suspense } from "react";
import { BrandLoader } from "../../../components/ui/brand-loader";
import { AccountUnavailable } from "../../../features/customer/customer-shell";
import { WalletScreen } from "../../../features/destinations/wallet-view";
import { AddRuleLink, SplitRulesContent } from "../../../features/split-rules/split-rules-content";
import { requireCustomer } from "../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Split Rules" };

export default async function SplitRulesPage({ searchParams }: { searchParams: Promise<{ status?: string; after?: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable path="/split-rules" />;
  const requested = await searchParams;
  const status = splitRuleQuery.shape.status.safeParse(requested.status).data;
  const after = resourceId.safeParse(requested.after).data;
  return (
    <WalletScreen area="split-rules" title="Split Rules" action={<span className="max-[600px]:hidden"><AddRuleLink /></span>}>
      <Suspense key={`${status ?? "all"}:${after ?? "first"}`} fallback={<BrandLoader label="Loading split rules…" />}>
        <SplitRulesContent status={status} after={after} />
      </Suspense>
    </WalletScreen>
  );
}
