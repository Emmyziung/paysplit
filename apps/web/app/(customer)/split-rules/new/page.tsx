import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import { NavigationLink as Link } from "../../../../components/ui/navigation-link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { BrandLoader } from "../../../../components/ui/brand-loader";
import { CustomerDialog } from "../../../../features/customer/customer-dialog";
import { AccountUnavailable } from "../../../../features/customer/customer-shell";
import { WalletScreen } from "../../../../features/destinations/wallet-view";
import { SplitRuleForm } from "../../../../features/split-rules/split-rule-form";
import { SplitRulesContent } from "../../../../features/split-rules/split-rules-content";
import { destinationsApi } from "../../../../lib/server/destinations-api";
import { onboardingApi } from "../../../../lib/server/onboarding-api";
import { requireCustomer } from "../../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Create split rule" };

async function NewRuleFields({ selectedId }: { selectedId?: string }) {
  const [list, selection, onboarding] = await Promise.all([
    destinationsApi.list(), selectedId ? destinationsApi.read(selectedId) : undefined, onboardingApi.overview(),
  ]);
  if (list.status === "signed-out" || selection?.status === "signed-out" || onboarding.status === "signed-out") redirect("/sign-in");
  if (selection?.status === "not-found") notFound();
  if (selection?.status === "ok" && selection.value.linkedRule) redirect(`/split-rules/${selection.value.linkedRule.id}/edit`);
  const choices = list.status === "ok" ? list.value.items : [];
  if (selection?.status === "ok" && !choices.some((item) => item.id === selection.value.id)) choices.push(selection.value);
  if (choices.length) return <SplitRuleForm destinations={choices} selected={selectedId}
    canActivate={onboarding.status === "ok" && onboarding.value.capabilities.activateRules} />;
  return (
    <CustomerDialog title="Create split rule" closeHref="/split-rules">
      <p>{list.status === "ok" ? "Create a destination before saving a rule." : "Could not load destinations."}{" "}
        <Link href="/wallets" className="text-link">Go to Wallets</Link>
      </p>
    </CustomerDialog>
  );
}

export default async function NewSplitRulePage({ searchParams }: { searchParams: Promise<{ destination?: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable />;
  const selectedId = resourceId.safeParse((await searchParams).destination).data;
  return (
    <WalletScreen area="split-rules" title="Split Rules">
      <Suspense fallback={<BrandLoader label="Loading split rules…" />}><SplitRulesContent /></Suspense>
      <Suspense fallback={<CustomerDialog title="Create split rule" closeHref="/split-rules"><BrandLoader label="Loading destinations…" /></CustomerDialog>}>
        <NewRuleFields selectedId={selectedId} />
      </Suspense>
    </WalletScreen>
  );
}
