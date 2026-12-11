import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import { NavigationLink as Link } from "../../../../components/ui/navigation-link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { BrandLoader } from "../../../../components/ui/brand-loader";
import { buttonVariants } from "../../../../components/ui/button";
import { RetryButton } from "../../../../components/ui/retry-button";
import { ScreenState } from "../../../../components/ui/screen-state";
import { CustomerDialog } from "../../../../features/customer/customer-dialog";
import { AccountUnavailable } from "../../../../features/customer/customer-shell";
import { formatNaira } from "../../../../features/destinations/money";
import { RemoveWalletForm } from "../../../../features/destinations/wallet-form";
import { WalletActivity, WalletScreen, WalletTarget } from "../../../../features/destinations/wallet-view";
import { WalletsContent } from "../../../../features/destinations/wallets-content";
import { destinationsApi } from "../../../../lib/server/destinations-api";
import { requireCustomer } from "../../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Wallet details" };

export default async function WalletPage({ params }: { params: Promise<{ walletId: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable />;
  const parsedId = resourceId.safeParse((await params).walletId);
  if (!parsedId.success) notFound();
  const result = await destinationsApi.read(parsedId.data);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found" || (result.status === "ok" && result.value.kind !== "wallet")) notFound();
  if (result.status !== "ok" || result.value.kind !== "wallet") {
    return <WalletScreen title="Wallet details">
      <ScreenState description="We couldn’t load this Wallet." back={{ href: "/wallets", label: "Back to Wallets" }}>
        <RetryButton />
      </ScreenState>
    </WalletScreen>;
  }
  const wallet = result.value;
  return (
    <WalletScreen title="Destinations">
      <div inert>
        <Suspense fallback={<BrandLoader label="Loading Wallets…" />}><WalletsContent /></Suspense>
      </div>
      <CustomerDialog title={wallet.name} closeHref="/wallets" closeLabel="Back to Wallets">
        <div className="grid min-w-0 gap-4">
          <div className="grid gap-1">
            <p className="text-sm text-muted-foreground">{wallet.category}</p>
            {wallet.description && <p className="whitespace-pre-wrap wrap-anywhere">{wallet.description}</p>}
          </div>
          <section className="grid gap-3 sm:grid-cols-2" aria-label="Wallet overview">
            <div className="rounded-2xl bg-[#eaf6ff] p-4">
              <h3 className="text-sm text-muted-foreground">Available balance</h3>
              <p className="mt-2 wrap-anywhere text-2xl font-semibold">{formatNaira(wallet.balanceMinor)}</p>
            </div>
            {wallet.targetMinor && <div className="rounded-2xl bg-field p-4">
              <h3 className="mb-3 text-sm text-muted-foreground">Goal progress</h3>
              <WalletTarget wallet={wallet} />
            </div>}
          </section>
          <section className="rounded-2xl bg-field p-4" aria-label="Linked split rule">
            <h3 className="mb-2 font-medium">Split rule</h3>
            {wallet.linkedRule ? (
              <Link href={`/split-rules/${wallet.linkedRule.id}`} className="text-link">{wallet.linkedRule.name}</Link>
            ) : (
              <Link href={`/split-rules/new?destination=${wallet.id}`} className="text-link">Create split rule</Link>
            )}
          </section>
          <WalletActivity wallet={wallet} />
          <div className="flex flex-wrap items-start justify-between gap-3">
            <Link className={buttonVariants()} href={`/wallets/${wallet.id}/edit`}>Edit Wallet</Link>
            {wallet.balanceMinor === "0" && <RemoveWalletForm wallet={wallet} />}
          </div>
        </div>
      </CustomerDialog>
    </WalletScreen>
  );
}
