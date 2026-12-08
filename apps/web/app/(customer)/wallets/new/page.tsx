import type { Metadata } from "next";
import { AccountUnavailable } from "../../../../features/customer/customer-shell";
import { WalletForm } from "../../../../features/destinations/wallet-form";
import { WalletScreen } from "../../../../features/destinations/wallet-view";
import { requireCustomer } from "../../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Create Wallet" };

export default async function NewWalletPage() {
  if (!await requireCustomer()) return <AccountUnavailable path="/wallets" />;
  return (
    <WalletScreen title="Create Wallet">
      <div className="mx-auto max-w-[678px] rounded-2xl border border-border bg-card p-5 sm:p-8">
        <WalletForm />
      </div>
    </WalletScreen>
  );
}
