import type { Metadata } from "next";
import { Suspense } from "react";
import { BrandLoader } from "../../../../components/ui/brand-loader";
import { CustomerDialog } from "../../../../features/customer/customer-dialog";
import { AccountUnavailable } from "../../../../features/customer/customer-shell";
import { WalletForm } from "../../../../features/destinations/wallet-form";
import { WalletScreen } from "../../../../features/destinations/wallet-view";
import { WalletsContent } from "../../../../features/destinations/wallets-content";
import { requireCustomer } from "../../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Create Wallet" };

export default async function NewWalletPage() {
  if (!await requireCustomer()) return <AccountUnavailable path="/wallets" />;
  return (
    <WalletScreen title="Destinations">
      <Suspense fallback={<BrandLoader label="Loading Wallets…" />}><WalletsContent /></Suspense>
      <CustomerDialog title="Create Wallet" closeHref="/wallets"><WalletForm /></CustomerDialog>
    </WalletScreen>
  );
}
