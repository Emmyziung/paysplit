import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AccountUnavailable } from "../../../../../features/customer/customer-shell";
import { WalletScreen } from "../../../../../features/destinations/wallet-view";
import { SplitRuleForm } from "../../../../../features/split-rules/split-rule-form";
import { destinationsApi } from "../../../../../lib/server/destinations-api";
import { requireCustomer } from "../../../../../lib/server/require-customer";
import { splitRulesApi } from "../../../../../lib/server/split-rules-api";

export const metadata: Metadata = { title: "Edit split rule" };

export default async function EditSplitRulePage({ params }: { params: Promise<{ ruleId: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable path="/wallets" />;
  const id = resourceId.safeParse((await params).ruleId).data;
  if (!id) notFound();
  const [rule, list] = await Promise.all([splitRulesApi.read(id), destinationsApi.list()]);
  if (rule.status === "signed-out" || list.status === "signed-out") redirect("/sign-in");
  if (rule.status === "not-found") notFound();
  if (rule.status !== "ok" || list.status !== "ok") return <WalletScreen area="split-rules" title="Edit split rule"><p role="alert">Could not load this split rule.</p></WalletScreen>;
  const selected = rule.value.destination;
  const choices = list.value.items.some((item) => item.id === selected.id) ? list.value.items : [selected, ...list.value.items];
  return (
    <WalletScreen area="split-rules" title="Edit split rule">
      <div className="mx-auto max-w-[678px]"><SplitRuleForm rule={rule.value} destinations={choices} /></div>
    </WalletScreen>
  );
}
