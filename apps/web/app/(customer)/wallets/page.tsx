import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountUnavailable } from "../../../features/customer/customer-shell";
import { WalletsContent, WalletsSkeleton } from "../../../features/destinations/wallets-content";
import { WalletScreen } from "../../../features/destinations/wallet-view";
import { requireCustomer } from "../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Wallets" };

export default async function WalletsPage({ searchParams }: { searchParams: Promise<{ after?: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable />;
  const after = resourceId.safeParse((await searchParams).after).data;
  return (
    <WalletScreen title="Destinations">
      <Suspense key={after} fallback={<WalletsSkeleton />}><WalletsContent after={after} /></Suspense>
    </WalletScreen>
  );
}
