import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { buttonVariants } from "../../../../components/ui/button";
import { AccountUnavailable } from "../../../../features/customer/customer-shell";
import { SplitRuleControls } from "../../../../features/split-rules/split-rule-controls";
import { formatAllocation } from "../../../../features/split-rules/split-rule-summary";
import { WalletScreen } from "../../../../features/destinations/wallet-view";
import { requireCustomer } from "../../../../lib/server/require-customer";
import { splitRulesApi } from "../../../../lib/server/split-rules-api";

export const metadata: Metadata = { title: "Split rule" };

export default async function SplitRulePage({ params }: { params: Promise<{ ruleId: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable path="/split-rules" />;
  const id = resourceId.safeParse((await params).ruleId).data;
  if (!id) notFound();
  const result = await splitRulesApi.read(id);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found") notFound();
  if (result.status !== "ok") return <WalletScreen area="split-rules" title="Split rule"><p role="alert">Could not load this split rule.</p></WalletScreen>;
  const rule = result.value;
  return (
    <WalletScreen area="split-rules" title={rule.name} action={<Link className={buttonVariants({ variant: "outline" })} href={`/split-rules/${id}/edit`}>Edit rule</Link>}
      back={{ href: "/split-rules", label: "Back to Split Rules", breadcrumb: "Split Rules" }}>
      <div className="grid max-w-[678px] gap-4">
      <section className="grid gap-4 rounded-2xl border border-border bg-card p-5" aria-label="Rule details">
        <dl className="grid gap-3">
          <div><dt className="text-sm text-muted-foreground">Destination</dt><dd>{rule.destination.name} · {rule.destination.category}</dd></div>
          <div><dt className="text-sm text-muted-foreground">Allocation</dt><dd>{formatAllocation(rule.allocation)}</dd></div>
          <div><dt className="text-sm text-muted-foreground">Priority</dt><dd>{rule.priority}</dd></div>
          <div><dt className="text-sm text-muted-foreground">Status</dt><dd className="capitalize">{rule.status[0].toUpperCase() + rule.status.slice(1)}</dd></div>
        </dl>
        {rule.status !== "active" && rule.projectedBudget?.overallocated && <p role="status">This draft would exceed the active allocation budget.</p>}
        {!rule.activationAllowed && <p>Activation requires identity verification and a supported payment rail.{" "}
          <Link href="/onboarding" className="text-link">Check verification</Link>
        </p>}
      </section>
      <Link href={`/split-rules/history?ruleId=${rule.id}`} className="inline-flex min-h-11 items-center text-link">View rule history</Link>
      <SplitRuleControls key={rule.revision} rule={rule} />
      </div>
    </WalletScreen>
  );
}
