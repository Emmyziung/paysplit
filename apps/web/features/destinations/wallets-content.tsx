import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonVariants } from "../../components/ui/button";
import { destinationsApi } from "../../lib/server/destinations-api";
import { DestinationTabs } from "./destination-tabs";
import { WalletCarousel } from "./wallet-carousel";
import { WalletActivity, WalletCard } from "./wallet-view";
import styles from "./wallet-view.module.css";

export async function WalletsContent({ after }: { after?: string }) {
  const result = await destinationsApi.list("wallet", after);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found" && after) redirect("/wallets");
  const create = <Link href="/wallets/new" className={buttonVariants({ className: styles.brandButton })}>Create Wallet</Link>;
  return result.status === "ok" ? (
    <div className={styles.panel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <DestinationTabs current="wallet" /><div className="hidden sm:block">{create}</div>
      </div>
      {result.value.items.length ? (
        <WalletCarousel>
          {result.value.items.map((wallet) => wallet.kind === "wallet" && <WalletCard key={wallet.id} wallet={wallet} />)}
        </WalletCarousel>
      ) : <p className="rounded-2xl bg-white p-5 text-muted-foreground">No Wallets yet.</p>}
      <div className="flex justify-center sm:hidden">{create}</div>
      {result.value.nextCursor && <Link className="text-link" href={`/wallets?after=${result.value.nextCursor}`}>More Wallets</Link>}
      <WalletActivity />
    </div>
  ) : <p role="alert">Could not load Wallets. <Link className="text-link underline" href="/wallets">Try again</Link></p>;
}
