import { resourceId } from "@paysplit/contracts/destinations";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { buttonVariants } from "../../../../components/ui/button";
import { AccountUnavailable } from "../../../../features/customer/customer-shell";
import { RemoveBeneficiaryForm } from "../../../../features/destinations/beneficiary-form";
import styles from "../../../../features/destinations/wallet-view.module.css";
import { WalletScreen } from "../../../../features/destinations/wallet-view";
import { destinationsApi } from "../../../../lib/server/destinations-api";
import { requireCustomer } from "../../../../lib/server/require-customer";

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
    <WalletScreen title={beneficiary.name} action={<Link href={`/beneficiaries/${id}/edit`} className={buttonVariants({ variant: "outline" })}>Edit Beneficiary</Link>}>
      <div className={styles.panel}>
        <section className="grid gap-4 rounded-2xl border border-border bg-card p-5" aria-label="Bank details">
          <h2 className="font-semibold">Bank details</h2>
          <dl className="grid gap-4 sm:grid-cols-2">
            <div><dt className="text-sm text-muted-foreground">Category</dt><dd>{beneficiary.category}</dd></div>
            <div><dt className="text-sm text-muted-foreground">Bank</dt><dd>{beneficiary.bank.name}</dd></div>
            <div><dt className="text-sm text-muted-foreground">Account number</dt><dd>{beneficiary.maskedAccountNumber}</dd></div>
            <div><dt className="text-sm text-muted-foreground">Account name</dt><dd className="break-words">{beneficiary.accountName}</dd></div>
            <div><dt className="text-sm text-muted-foreground">Date added</dt><dd><time dateTime={beneficiary.createdAt}>{date}</time></dd></div>
            {beneficiary.narration && <div><dt className="text-sm text-muted-foreground">Payment narration</dt><dd className="break-words">{beneficiary.narration}</dd></div>}
          </dl>
          <Link href={`/beneficiaries/${id}/bank`} className="text-link">Change bank account</Link>
        </section>
        <section className="rounded-2xl border border-border bg-card p-5" aria-label="Linked split rule">
          <h2 className="mb-2 font-semibold">Split rule</h2>
          <Link className="text-link" href={beneficiary.linkedRule ? `/split-rules/${beneficiary.linkedRule.id}` : `/split-rules/new?destination=${id}`}>
            {beneficiary.linkedRule?.name ?? "Create split rule"}
          </Link>
        </section>
        <section className="rounded-2xl border border-border bg-muted/50 p-5" aria-label="Transfer history">
          <h2 className="font-semibold">Transfer history</h2>
          <p className="mt-3 text-sm text-muted-foreground">No transfers yet.</p>
        </section>
        <RemoveBeneficiaryForm beneficiary={beneficiary} />
      </div>
    </WalletScreen>
  );
}
