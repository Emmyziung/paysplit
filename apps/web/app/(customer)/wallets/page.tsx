import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonVariants } from "../../../components/ui/button";
import { AccountUnavailable } from "../../../features/customer/customer-shell";
import { DestinationTabs } from "../../../features/destinations/destination-tabs";
import { WalletActivity, WalletCard, WalletScreen } from "../../../features/destinations/wallet-view";
import styles from "../../../features/destinations/wallet-view.module.css";
import { destinationsApi } from "../../../lib/server/destinations-api";
import { requireCustomer } from "../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Wallets" };

export default async function WalletsPage({ searchParams }: { searchParams: Promise<{ after?: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable path="/wallets" />;
  const after = resourceId.safeParse((await searchParams).after).data;
  const result = await destinationsApi.list("wallet", after);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found" && after) redirect("/wallets");
  const create = <Link href="/wallets/new" className={buttonVariants()}>Create Wallet</Link>;
  return (
    <WalletScreen title="Destinations">
      {result.status === "ok" ? (
        <div className={styles.panel}>
          <div className="flex flex-wrap items-center justify-between gap-3"><DestinationTabs current="wallet" />{create}</div>
          {result.value.items.length ? (
            <ul className={styles.cards}>
              {result.value.items.map((wallet) => wallet.kind === "wallet" && <WalletCard key={wallet.id} wallet={wallet} />)}
            </ul>
          ) : <p className="rounded-2xl border border-border bg-card p-5 text-muted-foreground">No Wallets yet.</p>}
          {result.value.nextCursor && (
            <Link className="text-link" href={`/wallets?after=${result.value.nextCursor}`}>More Wallets</Link>
          )}
          <WalletActivity />
        </div>
      ) : <p role="alert">Could not load Wallets. <Link className="text-link underline" href="/wallets">Try again</Link></p>}
    </WalletScreen>
  );
}
