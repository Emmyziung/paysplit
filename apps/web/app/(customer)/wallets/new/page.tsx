import type { Metadata } from "next";
import { Suspense } from "react";
import { CustomerDialog } from "../../../../features/customer/customer-dialog";
import { AccountUnavailable } from "../../../../features/customer/customer-shell";
import { WalletForm } from "../../../../features/destinations/wallet-form";
import { WalletScreen } from "../../../../features/destinations/wallet-view";
import { WalletsContent, WalletsSkeleton } from "../../../../features/destinations/wallets-content";
import { requireCustomer } from "../../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Create Wallet" };

export default async function NewWalletPage() {
  if (!await requireCustomer()) return <AccountUnavailable />;
  return (
    <WalletScreen title="Destinations">
      <Suspense fallback={<WalletsSkeleton />}><WalletsContent /></Suspense>
      <CustomerDialog title="Create Wallet" closeHref="/wallets"><WalletForm /></CustomerDialog>
    </WalletScreen>
  );
}
