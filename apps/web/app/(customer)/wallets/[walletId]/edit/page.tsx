import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AccountUnavailable } from "../../../../../features/customer/customer-shell";
import { WalletForm } from "../../../../../features/destinations/wallet-form";
import { WalletScreen } from "../../../../../features/destinations/wallet-view";
import { destinationsApi } from "../../../../../lib/server/destinations-api";
import { requireCustomer } from "../../../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Edit Wallet" };

export default async function EditWalletPage({ params }: { params: Promise<{ walletId: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable path="/wallets" />;
  const parsedId = resourceId.safeParse((await params).walletId);
  if (!parsedId.success) notFound();
  const result = await destinationsApi.read(parsedId.data);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found" || (result.status === "ok" && result.value.kind !== "wallet")) notFound();
  return (
    <WalletScreen title="Edit Wallet">
      {result.status === "ok" && result.value.kind === "wallet" ?
        <div className="mx-auto max-w-[678px] rounded-2xl border border-border bg-card p-5 sm:p-8">
          <WalletForm wallet={result.value} />
        </div> : <p role="alert">Could not load the Wallet. Refresh to try again.</p>}
    </WalletScreen>
  );
}
