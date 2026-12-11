import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import { NavigationLink as Link } from "../../../../components/ui/navigation-link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { BrandLoader } from "../../../../components/ui/brand-loader";
import { RetryButton } from "../../../../components/ui/retry-button";
import { ScreenState } from "../../../../components/ui/screen-state";
import { AccountUnavailable } from "../../../../features/customer/customer-shell";
import { WalletScreen } from "../../../../features/destinations/wallet-view";
import { SplitRuleControls } from "../../../../features/split-rules/split-rule-controls";
import { formatAllocation } from "../../../../features/split-rules/split-rule-summary";
import { SplitRulesContent } from "../../../../features/split-rules/split-rules-content";
import { requireCustomer } from "../../../../lib/server/require-customer";
import { splitRulesApi } from "../../../../lib/server/split-rules-api";

export const metadata: Metadata = { title: "Split rule" };

export default async function SplitRulePage({ params }: { params: Promise<{ ruleId: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable />;
  const id = resourceId.safeParse((await params).ruleId).data;
  if (!id) notFound();
  const result = await splitRulesApi.read(id);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found") notFound();
  if (result.status !== "ok") return <WalletScreen area="split-rules" title="Split rule">
    <ScreenState description="We couldn’t load this split rule." back={{ href: "/split-rules", label: "Back to Split Rules" }}>
      <RetryButton />
    </ScreenState>
  </WalletScreen>;
  const rule = result.value;
  return (
    <WalletScreen area="split-rules" title="Split Rules">
      <div inert>
        <Suspense fallback={<BrandLoader label="Loading split rules…" />}><SplitRulesContent /></Suspense>
      </div>
      <SplitRuleControls key={rule.revision} rule={rule}>
        <section className="grid gap-4 rounded-2xl bg-field p-4" aria-label="Rule details">
          <dl className="grid gap-3 sm:grid-cols-2">
            <div><dt className="text-sm text-muted-foreground">Destination</dt><dd className="wrap-anywhere">{rule.destination.name} · {rule.destination.category}</dd></div>
            <div><dt className="text-sm text-muted-foreground">Allocation</dt><dd>{formatAllocation(rule.allocation)}</dd></div>
            <div><dt className="text-sm text-muted-foreground">Priority</dt><dd>{rule.priority}</dd></div>
            <div><dt className="text-sm text-muted-foreground">Status</dt><dd>{rule.status[0].toUpperCase() + rule.status.slice(1)}</dd></div>
          </dl>
          {rule.status !== "active" && rule.projectedBudget?.overallocated && <p role="status">This draft would exceed the active allocation budget.</p>}
          {!rule.activationAllowed && <p>Activation requires identity verification and a supported payment rail.{" "}
            <Link href="/onboarding" className="text-link">Check verification</Link>
          </p>}
        </section>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-medium text-link">
          <Link href={`/split-rules/${id}/edit`} className="inline-flex min-h-11 items-center">Edit rule</Link>
          <Link href={`/split-rules/history?ruleId=${id}`} className="inline-flex min-h-11 items-center">View rule history</Link>
        </div>
      </SplitRuleControls>
    </WalletScreen>
  );
}
