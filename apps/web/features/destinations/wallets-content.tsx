import { NavigationLink as Link } from "../../components/ui/navigation-link";
import { redirect } from "next/navigation";
import { RetryButton } from "../../components/ui/retry-button";
import { ScreenState } from "../../components/ui/screen-state";
import { buttonVariants } from "../../components/ui/button";
import { destinationsApi } from "../../lib/server/destinations-api";
import { cn } from "../../lib/utils";
import { DestinationTabs } from "./destination-tabs";
import { WalletCarousel } from "./wallet-carousel";
import { WalletActivity, WalletCard, WalletCardSkeleton } from "./wallet-view";
import type { ReactNode } from "react";
import styles from "./wallet-view.module.css";

function WalletsPanel({ children, footer, loading = false }: { children: ReactNode; footer?: ReactNode; loading?: boolean }) {
  const create = (
    <Link href="/wallets/new" className={cn(buttonVariants(), "min-h-9 px-3 py-1")}>
      <span aria-hidden="true" className="text-base leading-none">+</span> Create Wallet
    </Link>
  );
  return (
    <div className={styles.panel} aria-busy={loading || undefined}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <DestinationTabs current="wallet" /><div className="hidden sm:block">{create}</div>
      </div>
      <div className={styles.walletCollection}>{children}</div>
      <div className="flex justify-center pt-3 sm:hidden">{create}</div>
      <div className={styles.collectionFooter}>{footer}</div>
      <WalletActivity />
    </div>
  );
}

export function WalletsSkeleton() {
  return <WalletsPanel loading>
    <p role="status" className="sr-only">Loading wallets…</p>
    <div className={styles.carouselControls} aria-hidden="true"><button type="button" disabled>←</button><button type="button" disabled>→</button></div>
    <ul className={styles.walletCarousel} inert>{[0, 1, 2].map((slot) => <WalletCardSkeleton key={slot} />)}</ul>
  </WalletsPanel>;
}

export async function WalletsContent({ after }: { after?: string }) {
  const result = await destinationsApi.list("wallet", after);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found" && after) redirect("/wallets");
  return <WalletsPanel footer={result.status === "ok" && result.value.nextCursor &&
    <Link className="text-link" href={`/wallets?after=${result.value.nextCursor}`}>More Wallets</Link>}>
    {result.status !== "ok" ? <ScreenState description="We couldn’t load your wallets."><RetryButton /></ScreenState>
      : result.value.items.length ? <WalletCarousel>
        {result.value.items.map((wallet) => wallet.kind === "wallet" && <WalletCard key={wallet.id} wallet={wallet} />)}
      </WalletCarousel> : <p className="rounded-2xl bg-white p-5 text-muted-foreground">No Wallets yet.</p>}
  </WalletsPanel>;
}
