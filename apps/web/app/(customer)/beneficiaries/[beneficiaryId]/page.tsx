import { resourceId } from "@paysplit/contracts/destinations";
import { NavigationLink as Link } from "../../../../components/ui/navigation-link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { SkeletonText } from "../../../../components/ui/skeleton-text";
import { buttonVariants } from "../../../../components/ui/button";
import { RetryButton } from "../../../../components/ui/retry-button";
import { ScreenState } from "../../../../components/ui/screen-state";
import { CustomerDialog } from "../../../../features/customer/customer-dialog";
import { AccountUnavailable } from "../../../../features/customer/customer-shell";
import { RemoveBeneficiaryForm } from "../../../../features/destinations/beneficiary-form";
import { BeneficiariesContent, BeneficiariesSkeleton } from "../../../../features/destinations/beneficiaries-content";
import { WalletScreen } from "../../../../features/destinations/wallet-view";
import { formatAllocation } from "../../../../features/split-rules/split-rule-summary";
import { TransactionTable, TransactionTableSkeleton } from "../../../../features/transactions/transaction-table";
import { destinationsApi } from "../../../../lib/server/destinations-api";
import { requireCustomer } from "../../../../lib/server/require-customer";
import { splitRulesApi } from "../../../../lib/server/split-rules-api";
import { transactionsApi } from "../../../../lib/server/transactions-api";
import { cn } from "../../../../lib/utils";

function LinkedRuleCard({ ruleId, name, allocation, loading = false }: {
  ruleId: string; name: string; allocation?: string; loading?: boolean;
}) {
  return (
    <div className="grid min-h-36 gap-2 rounded-2xl bg-field p-4 text-sm" aria-busy={loading || undefined}>
      <Link href={`/split-rules/${ruleId}`} className="text-link">{name}</Link>
      <dl className="space-y-1">
        <dt className="text-xs text-muted-foreground">Allocation method and value</dt>
        <dd className="text-xl font-medium">{loading ? <SkeletonText width={10} /> : allocation ?? "—"}</dd>
      </dl>
      <Link href={`/split-rules/${ruleId}/edit`} className={cn(buttonVariants(), "min-h-10 w-full")}>Reconfigure rule</Link>
    </div>
  );
}

async function LinkedRule({ ruleId, name }: { ruleId: string; name: string }) {
  const result = await splitRulesApi.read(ruleId);
  if (result.status === "signed-out") redirect("/sign-in");
  return <LinkedRuleCard ruleId={ruleId} name={name}
    allocation={result.status === "ok" ? formatAllocation(result.value.allocation) : undefined} />;
}

async function TransferHistory({ destinationId }: { destinationId: string }) {
  const query = new URLSearchParams({ category: "beneficiary", destinationId });
  const result = await transactionsApi.list(new URLSearchParams({ ...Object.fromEntries(query), limit: "5" }));
  if (result.status === "signed-out") redirect("/sign-in");
  return <>
    <TransactionTable items={result.status === "ok" ? result.value.items : []} unavailable={result.status !== "ok"}
      detailHref={id => `/transactions?${query}&transaction=${encodeURIComponent(id)}`} />
    {result.status === "ok" && result.value.nextCursor &&
      <Link className="text-sm text-link" href={`/transactions?${query}`}>View all transfers</Link>}
  </>;
}

export default async function BeneficiaryPage({ params }: { params: Promise<{ beneficiaryId: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable />;
  const id = resourceId.safeParse((await params).beneficiaryId).data;
  if (!id) notFound();
  const result = await destinationsApi.read(id);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found" || (result.status === "ok" && result.value.kind !== "beneficiary")) notFound();
  if (result.status !== "ok" || result.value.kind !== "beneficiary") {
    return <WalletScreen title="Beneficiary details">
      <ScreenState description="We couldn’t load this Beneficiary." back={{ href: "/beneficiaries", label: "Back to Beneficiaries" }}>
        <RetryButton />
      </ScreenState>
    </WalletScreen>;
  }
  const beneficiary = result.value;
  const date = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeZone: "Africa/Lagos" }).format(new Date(beneficiary.createdAt));
  return (
    <WalletScreen title="Destinations">
      <div inert>
        <Suspense fallback={<BeneficiariesSkeleton />}><BeneficiariesContent /></Suspense>
      </div>
      <CustomerDialog title={beneficiary.name} closeHref="/beneficiaries" closeLabel="Back to Beneficiaries">
        <div className="grid min-w-0 gap-4">
          <section className="overflow-hidden rounded-2xl bg-field" aria-labelledby="bank-details-title">
            <div className="grid gap-1 bg-gradient-to-b from-[#e7f4fd] to-[#f5fafe] px-4 py-5">
              <h3 id="bank-details-title" className="text-sm text-muted-foreground">Bank details</h3>
              <p className="break-words text-2xl font-semibold">{beneficiary.accountName}</p>
            </div>
            <dl className="grid grid-cols-2 gap-3 px-4 py-4 text-sm">
              <div><dt className="text-xs text-muted-foreground">Account number</dt><dd className="font-medium">{beneficiary.maskedAccountNumber}</dd></div>
              <div className="justify-self-end"><dt className="sr-only">Category</dt><dd className="wrap-anywhere rounded-lg bg-white px-2 py-1">{beneficiary.category}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Bank name</dt><dd>{beneficiary.bank.name}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Date added</dt><dd><time dateTime={beneficiary.createdAt}>{date}</time></dd></div>
              {beneficiary.narration && <div className="col-span-full"><dt className="text-xs text-muted-foreground">Payment narration</dt><dd className="break-words">{beneficiary.narration}</dd></div>}
            </dl>
            <Link href={`/beneficiaries/${id}/bank`} className="inline-flex min-h-11 items-center px-4 text-sm text-link">Change bank account</Link>
            {beneficiary.bank.code === "001" && <p className="px-4 pb-4 text-sm text-muted-foreground">
              For sandbox payouts, switch this Beneficiary to the Zenith Bank test account.
            </p>}
          </section>
          <section aria-labelledby="linked-rule-title">
            <h3 id="linked-rule-title" className="mb-2 text-sm font-medium">Linked rule</h3>
            {beneficiary.linkedRule ? <Suspense fallback={<LinkedRuleCard ruleId={beneficiary.linkedRule.id} name={beneficiary.linkedRule.name} loading />}>
              <LinkedRule ruleId={beneficiary.linkedRule.id} name={beneficiary.linkedRule.name} />
            </Suspense> : <Link className="inline-flex min-h-11 items-center rounded-xl bg-white px-4 text-sm text-link"
              href={`/split-rules/new?destination=${id}`}>Create split rule</Link>}
          </section>
          <section aria-labelledby="transfer-history-title">
            <h3 id="transfer-history-title" className="mb-2 text-sm font-medium">Transfer history</h3>
            <div className="min-h-[300px]">
              <Suspense fallback={<TransactionTableSkeleton count={5} />}><TransferHistory destinationId={id} /></Suspense>
            </div>
          </section>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <Link href={`/beneficiaries/${id}/edit`} className={buttonVariants()}>Edit Beneficiary</Link>
            <RemoveBeneficiaryForm beneficiary={beneficiary} />
          </div>
        </div>
      </CustomerDialog>
    </WalletScreen>
  );
}
