import { resourceId } from "@paysplit/contracts/destinations";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { BrandLoader } from "../../../../components/ui/brand-loader";
import { buttonVariants } from "../../../../components/ui/button";
import { AccountUnavailable } from "../../../../features/customer/customer-shell";
import { RemoveBeneficiaryForm } from "../../../../features/destinations/beneficiary-form";
import styles from "../../../../features/destinations/wallet-view.module.css";
import { WalletScreen } from "../../../../features/destinations/wallet-view";
import { formatAllocation } from "../../../../features/split-rules/split-rule-summary";
import { TransactionTable } from "../../../../features/transactions/transaction-table";
import { destinationsApi } from "../../../../lib/server/destinations-api";
import { requireCustomer } from "../../../../lib/server/require-customer";
import { splitRulesApi } from "../../../../lib/server/split-rules-api";
import { transactionsApi } from "../../../../lib/server/transactions-api";
import { cn } from "../../../../lib/utils";

async function LinkedRule({ ruleId, name }: { ruleId: string; name: string }) {
  const result = await splitRulesApi.read(ruleId);
  if (result.status === "signed-out") redirect("/sign-in");
  return (
    <div className="grid gap-2 rounded-2xl bg-white p-4 text-sm">
      <Link href={`/split-rules/${ruleId}`} className="text-link">{name}</Link>
      {result.status === "ok" && <dl className="space-y-1">
        <dt className="text-xs text-muted-foreground">Allocation method and value</dt>
        <dd className="text-xl font-medium">{formatAllocation(result.value.allocation)}</dd>
      </dl>}
      <Link href={`/split-rules/${ruleId}/edit`} className={cn(buttonVariants(), "min-h-10 w-full")}>Reconfigure rule</Link>
    </div>
  );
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
  if (!await requireCustomer()) return <AccountUnavailable path="/beneficiaries" />;
  const id = resourceId.safeParse((await params).beneficiaryId).data;
  if (!id) notFound();
  const result = await destinationsApi.read(id);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found" || (result.status === "ok" && result.value.kind !== "beneficiary")) notFound();
  if (result.status !== "ok" || result.value.kind !== "beneficiary") {
    return <WalletScreen title="Beneficiary"><p role="alert">Could not load Beneficiary details.</p></WalletScreen>;
  }
  const beneficiary = result.value;
  const date = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeZone: "Africa/Lagos" }).format(new Date(beneficiary.createdAt));
  return (
    <WalletScreen title={beneficiary.name} action={<Link href={`/beneficiaries/${id}/edit`} className={buttonVariants({ variant: "outline" })}>Edit Beneficiary</Link>}
      back={{ href: "/beneficiaries", label: "Back to Beneficiaries", breadcrumb: "Beneficiaries" }}>
      <div className={`${styles.panel} ${styles.detailPanel} max-w-3xl`}>
        <section className="overflow-hidden rounded-2xl bg-white" aria-labelledby="bank-details-title">
          <div className="grid gap-1 bg-gradient-to-b from-[#e7f4fd] to-[#f5fafe] px-4 py-5">
            <h2 id="bank-details-title" className="text-sm text-muted-foreground">Bank details</h2>
            <p className="break-words text-2xl font-semibold">{beneficiary.accountName}</p>
          </div>
          <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-4 py-4 text-sm">
            <div><dt className="text-xs text-muted-foreground">Account number</dt><dd className="font-medium">{beneficiary.maskedAccountNumber}</dd></div>
            <div className="justify-self-end"><dt className="sr-only">Category</dt><dd className="rounded-lg bg-[#f0f2f4] px-2 py-1">{beneficiary.category}</dd></div>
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
          <h2 id="linked-rule-title" className="mb-2 text-sm font-medium">Linked rule</h2>
          {beneficiary.linkedRule ? <Suspense fallback={<BrandLoader label="Loading linked rule…" />}>
            <LinkedRule ruleId={beneficiary.linkedRule.id} name={beneficiary.linkedRule.name} />
          </Suspense> : <Link className="inline-flex min-h-11 items-center rounded-xl bg-white px-4 text-sm text-link"
            href={`/split-rules/new?destination=${id}`}>Create split rule</Link>}
        </section>
        <section aria-labelledby="transfer-history-title">
          <h2 id="transfer-history-title" className="mb-2 text-sm font-medium">Transfer history</h2>
          <Suspense fallback={<BrandLoader label="Loading transfers…" />}><TransferHistory destinationId={id} /></Suspense>
        </section>
        <RemoveBeneficiaryForm beneficiary={beneficiary} />
      </div>
    </WalletScreen>
  );
}
