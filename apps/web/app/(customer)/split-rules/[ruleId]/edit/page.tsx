import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { BrandLoader } from "../../../../../components/ui/brand-loader";
import { RetryButton } from "../../../../../components/ui/retry-button";
import { ScreenState } from "../../../../../components/ui/screen-state";
import { AccountUnavailable } from "../../../../../features/customer/customer-shell";
import { WalletScreen } from "../../../../../features/destinations/wallet-view";
import { SplitRuleForm } from "../../../../../features/split-rules/split-rule-form";
import { SplitRulesContent } from "../../../../../features/split-rules/split-rules-content";
import { destinationsApi } from "../../../../../lib/server/destinations-api";
import { requireCustomer } from "../../../../../lib/server/require-customer";
import { splitRulesApi } from "../../../../../lib/server/split-rules-api";

export const metadata: Metadata = { title: "Edit split rule" };

export default async function EditSplitRulePage({ params }: { params: Promise<{ ruleId: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable />;
  const id = resourceId.safeParse((await params).ruleId).data;
  if (!id) notFound();
  const [rule, list] = await Promise.all([splitRulesApi.read(id), destinationsApi.list()]);
  if (rule.status === "signed-out" || list.status === "signed-out") redirect("/sign-in");
  if (rule.status === "not-found") notFound();
  if (rule.status !== "ok" || list.status !== "ok") return <WalletScreen area="split-rules" title="Edit split rule">
    <ScreenState description="We couldn’t load this split rule." back={{ href: "/split-rules", label: "Back to Split Rules" }}>
      <RetryButton />
    </ScreenState>
  </WalletScreen>;
  const selected = rule.value.destination;
  const choices = list.value.items.some((item) => item.id === selected.id) ? list.value.items : [selected, ...list.value.items];
  return (
    <WalletScreen area="split-rules" title="Split Rules">
      <div inert>
        <Suspense fallback={<BrandLoader label="Loading split rules…" />}><SplitRulesContent /></Suspense>
      </div>
      <SplitRuleForm rule={rule.value} destinations={choices} />
    </WalletScreen>
  );
}
