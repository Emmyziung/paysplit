import { resourceId } from "@paysplit/contracts/destinations";
import { NavigationLink as Link } from "../../components/ui/navigation-link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { BrandLoader } from "../../components/ui/brand-loader";
import { destinationsApi } from "../../lib/server/destinations-api";
import { requireCustomer } from "../../lib/server/require-customer";
import { AccountUnavailable } from "../customer/customer-shell";
import { CustomerDialog } from "../customer/customer-dialog";
import { BeneficiariesContent } from "./beneficiaries-content";
import { BankChangeForm, BeneficiaryForm } from "./beneficiary-form";
import { WalletScreen } from "./wallet-view";

async function NewRecipientFields() {
  const banks = await destinationsApi.banks();
  if (banks.status === "signed-out") redirect("/sign-in");
  if (banks.status !== "ok") return <p role="alert">Could not load supported banks. Refresh to retry.</p>;
  return <BeneficiaryForm banks={banks.value.items} />;
}

export async function NewBeneficiary() {
  if (!await requireCustomer()) return <AccountUnavailable />;
  return (
    <WalletScreen title="Destinations">
      <Suspense fallback={<BrandLoader label="Loading Beneficiaries…" />}><BeneficiariesContent /></Suspense>
      <CustomerDialog title="Add Beneficiary" closeHref="/beneficiaries">
        <Suspense fallback={<BrandLoader label="Loading supported banks…" />}><NewRecipientFields /></Suspense>
      </CustomerDialog>
    </WalletScreen>
  );
}

export async function BeneficiaryEditor({ mode, id }: { mode: "edit" | "bank"; id: string }) {
  if (!await requireCustomer()) return <AccountUnavailable />;
  const parsed = resourceId.safeParse(id);
  if (!parsed.success) notFound();
  const [details, banks] = await Promise.all([
    destinationsApi.read(parsed.data),
    mode !== "edit" ? destinationsApi.banks() : Promise.resolve(undefined),
  ]);
  if (details?.status === "signed-out" || banks?.status === "signed-out") redirect("/sign-in");
  if (details?.status === "not-found" || (details?.status === "ok" && details.value.kind !== "beneficiary")) notFound();
  const beneficiary = details?.status === "ok" && details.value.kind === "beneficiary" ? details.value : undefined;
  const title = mode === "bank" ? "Change bank account" : "Edit Beneficiary";

  return (
    <WalletScreen title={title}>
      <div className="mx-auto max-w-[678px]">
        {!beneficiary ? <p role="alert">Could not load Beneficiary details.</p>
          : mode !== "edit" && banks?.status !== "ok" ? <p role="alert">Could not load supported banks. Refresh to retry.</p>
            : mode === "bank" && beneficiary ? <BankChangeForm beneficiary={beneficiary} banks={banks?.status === "ok" ? banks.value.items : []} />
              : <BeneficiaryForm beneficiary={beneficiary} banks={banks?.status === "ok" ? banks.value.items : []} />}
        <Link className="mt-4 inline-block text-link" href={beneficiary ? `/beneficiaries/${beneficiary.id}` : "/beneficiaries"}>Cancel</Link>
      </div>
    </WalletScreen>
  );
}
