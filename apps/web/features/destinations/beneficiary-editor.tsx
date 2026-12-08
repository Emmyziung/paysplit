import { resourceId } from "@paysplit/contracts/destinations";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { destinationsApi } from "../../lib/server/destinations-api";
import { requireCustomer } from "../../lib/server/require-customer";
import { AccountUnavailable } from "../customer/customer-shell";
import { BankChangeForm, BeneficiaryForm } from "./beneficiary-form";
import { WalletScreen } from "./wallet-view";

export async function BeneficiaryEditor({ mode, id }: { mode: "create" | "edit" | "bank"; id?: string }) {
  if (!await requireCustomer()) return <AccountUnavailable path="/beneficiaries" />;
  const parsed = resourceId.safeParse(id);
  if (mode !== "create" && !parsed.success) notFound();
  const [details, banks] = await Promise.all([
    parsed.success ? destinationsApi.read(parsed.data) : Promise.resolve(undefined),
    mode !== "edit" ? destinationsApi.banks() : Promise.resolve(undefined),
  ]);
  if (details?.status === "signed-out" || banks?.status === "signed-out") redirect("/sign-in");
  if (details?.status === "not-found" || (details?.status === "ok" && details.value.kind !== "beneficiary")) notFound();
  const beneficiary = details?.status === "ok" && details.value.kind === "beneficiary" ? details.value : undefined;
  const title = mode === "bank" ? "Change bank account" : mode === "edit" ? "Edit Beneficiary" : "Add Beneficiary";

  return (
    <WalletScreen title={title}>
      <div className="mx-auto max-w-[678px]">
        {mode !== "create" && !beneficiary ? <p role="alert">Could not load Beneficiary details.</p>
          : mode !== "edit" && banks?.status !== "ok" ? <p role="alert">Could not load supported banks. Refresh to retry.</p>
            : mode === "bank" && beneficiary ? <BankChangeForm beneficiary={beneficiary} banks={banks?.status === "ok" ? banks.value.items : []} />
              : <BeneficiaryForm beneficiary={beneficiary} banks={banks?.status === "ok" ? banks.value.items : []} />}
        <Link className="mt-4 inline-block text-link" href={beneficiary ? `/beneficiaries/${beneficiary.id}` : "/beneficiaries"}>Cancel</Link>
      </div>
    </WalletScreen>
  );
}
