import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AccountUnavailable } from "../../../../features/customer/customer-shell";
import { WalletScreen } from "../../../../features/destinations/wallet-view";
import { SplitRuleForm } from "../../../../features/split-rules/split-rule-form";
import { destinationsApi } from "../../../../lib/server/destinations-api";
import { requireCustomer } from "../../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Create split rule" };

export default async function NewSplitRulePage({ searchParams }: { searchParams: Promise<{ destination?: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable path="/wallets" />;
  const selectedId = resourceId.safeParse((await searchParams).destination).data;
  const [list, selection] = await Promise.all([
    destinationsApi.list(), selectedId ? destinationsApi.read(selectedId) : Promise.resolve(undefined),
  ]);
  if (list.status === "signed-out" || selection?.status === "signed-out") redirect("/sign-in");
  if (selection?.status === "not-found") notFound();
  if (selection?.status === "ok" && selection.value.linkedRule) redirect(`/split-rules/${selection.value.linkedRule.id}/edit`);
  const choices = list.status === "ok" ? list.value.items : [];
  if (selection?.status === "ok" && !choices.some((item) => item.id === selection.value.id)) choices.push(selection.value);
  return (
    <WalletScreen area="split-rules" title="Create split rule">
      <div className="mx-auto max-w-[678px]">
        {choices.length ? <SplitRuleForm destinations={choices} selected={selectedId} /> :
          <p>{list.status === "ok" ? "Create a destination before saving a rule." : "Could not load destinations."}{" "}
            <Link href="/wallets" className="text-link">Go to Wallets</Link>
          </p>}
      </div>
    </WalletScreen>
  );
}
