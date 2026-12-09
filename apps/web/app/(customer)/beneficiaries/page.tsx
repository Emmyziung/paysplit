import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import { Suspense } from "react";
import { BrandLoader } from "../../../components/ui/brand-loader";
import { AccountUnavailable } from "../../../features/customer/customer-shell";
import { BeneficiariesContent } from "../../../features/destinations/beneficiaries-content";
import { WalletScreen } from "../../../features/destinations/wallet-view";
import { requireCustomer } from "../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Beneficiaries" };

export default async function BeneficiariesPage({ searchParams }: { searchParams: Promise<{ after?: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable path="/beneficiaries" />;
  const after = resourceId.safeParse((await searchParams).after).data;
  return (
    <WalletScreen title="Destinations">
      <Suspense key={after} fallback={<BrandLoader label="Loading beneficiaries…" />}><BeneficiariesContent after={after} /></Suspense>
    </WalletScreen>
  );
}
