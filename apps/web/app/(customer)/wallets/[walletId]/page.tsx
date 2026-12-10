import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AccountUnavailable } from "../../../../features/customer/customer-shell";
import { formatNaira } from "../../../../features/destinations/money";
import { RemoveWalletForm } from "../../../../features/destinations/wallet-form";
import { WalletActivity, WalletScreen, WalletTarget, WalletEditLink } from "../../../../features/destinations/wallet-view";
import styles from "../../../../features/destinations/wallet-view.module.css";
import { destinationsApi } from "../../../../lib/server/destinations-api";
import { requireCustomer } from "../../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Wallet details" };

export default async function WalletPage({ params }: { params: Promise<{ walletId: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable path="/wallets" />;
  const parsedId = resourceId.safeParse((await params).walletId);
  if (!parsedId.success) notFound();
  const result = await destinationsApi.read(parsedId.data);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found" || (result.status === "ok" && result.value.kind !== "wallet")) notFound();
  if (result.status !== "ok" || result.value.kind !== "wallet") {
    return <WalletScreen title="Wallet details"><p role="alert">Could not load the Wallet. <Link className="text-link underline" href="/wallets">Back to Wallets</Link></p></WalletScreen>;
  }
  const wallet = result.value;
  return (
    <WalletScreen title={wallet.name} action={<WalletEditLink wallet={wallet} />}
      back={{ href: "/wallets", label: "Back to Wallets", breadcrumb: "Destinations" }}>
      <div className={`${styles.panel} ${styles.detailPanel}`}>
        <p className="text-sm text-muted-foreground">{wallet.category}</p>
        {wallet.description && <p className="whitespace-pre-wrap break-words">{wallet.description}</p>}
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: The mobile stats carousel must be keyboard scrollable. */}
        <section className={styles.stats} aria-label="Wallet overview" tabIndex={0}>
          <div className={styles.stat}>
            <h2 className="text-sm text-muted-foreground">Available balance</h2>
            <p className="mt-2 break-words text-2xl font-semibold">{formatNaira(wallet.balanceMinor)}</p>
          </div>
          {wallet.targetMinor && <div className={styles.stat}>
            <h2 className="mb-3 text-sm text-muted-foreground">Goal progress</h2>
            <WalletTarget wallet={wallet} />
          </div>}
        </section>
        <section className="rounded-2xl bg-white p-5" aria-label="Linked split rule">
          <h2 className="mb-2 font-medium">Split rule</h2>
          {wallet.linkedRule ? (
            <Link href={`/split-rules/${wallet.linkedRule.id}`} className="text-link">{wallet.linkedRule.name}</Link>
          ) : (
            <Link href={`/split-rules/new?destination=${wallet.id}`} className="text-link">Create split rule</Link>
          )}
        </section>
        <WalletActivity wallet={wallet} />
        {wallet.balanceMinor === "0" && <RemoveWalletForm wallet={wallet} />}
      </div>
    </WalletScreen>
  );
}
