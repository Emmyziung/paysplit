import type { DestinationView } from "@paysplit/contracts/destinations";
import { NavigationLink as Link } from "../../components/ui/navigation-link";
import type { ReactNode } from "react";
import { CustomerShell, CustomerShellSkeleton } from "../customer/customer-shell";
import { SkeletonText } from "../../components/ui/skeleton-text";
import { formatNaira } from "./money";
import styles from "./wallet-view.module.css";

export type Wallet = Extract<DestinationView, { kind: "wallet" }>;

export function WalletScreen({ title, action, children, area = "wallets", back, loading = false, fill = false }: {
  title: string; action?: ReactNode; children: ReactNode; area?: "wallets" | "split-rules" | "transactions";
  back?: { href: string; label: string; breadcrumb: string };
  loading?: boolean; fill?: boolean;
}) {
  const Shell = loading ? CustomerShellSkeleton : CustomerShell;
  return (
    <Shell page={area} fill={fill}>
      <div className={fill ? `${styles.page} ${styles.fill}` : styles.page}>
        <header className={styles.heading}>
          <div className={`${styles.titleRow} ${!action ? styles.centeredTitle : ""}`}>
            {back && <Link className={styles.mobileBack} href={back.href}><span aria-hidden="true">←</span> {back.label}</Link>}
            <h1 className="min-w-0 break-words text-2xl font-medium">{title}</h1>
            {action}
          </div>
          <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
            <Link href="/dashboard" className="text-link">Dashboard</Link>
            <span aria-hidden="true">/</span>
            {back ? <><Link href={back.href} className="text-link">{back.breadcrumb}</Link>
              <span aria-hidden="true">/</span><span aria-current="page">{title}</span></>
              : area === "split-rules" && title !== "Split Rules" ? <Link href="/split-rules" className="text-link">Split Rules</Link>
              : area === "split-rules" || area === "transactions" || title === "Destinations" ? <span aria-current="page">{title}</span>
                : <Link href="/wallets" className="text-link">Destinations</Link>}
          </nav>
        </header>
        {children}
      </div>
    </Shell>
  );
}

export function WalletCardSkeleton() {
  return <li className={styles.walletCard} inert>
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="font-medium"><SkeletonText width={13} /></p>
        <p className="text-sm"><SkeletonText width={8} /></p>
      </div>
      <p className="text-2xl font-medium"><SkeletonText width={7} /></p>
    </div>
    <div className="space-y-1.5">
      <p className="flex justify-between gap-2 text-xs"><SkeletonText width={11} /><SkeletonText width={4} /></p>
      <div className={styles.progress} />
    </div>
    <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-2">
      <span className="text-xs"><SkeletonText width={11} /></span>
      <span className="inline-flex min-h-11 items-center text-sm">View Wallet <span className="mx-2">→</span></span>
    </div>
  </li>;
}

export function WalletTarget({ wallet }: { wallet: Wallet }) {
  if (!wallet.targetMinor) return null;
  const percentage = BigInt(wallet.balanceMinor) * 100n / BigInt(wallet.targetMinor);
  const fill = Number(percentage > 100n ? 100n : percentage);
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>Target {formatNaira(wallet.targetMinor)}</span><span className="text-sm font-semibold text-foreground">{percentage.toString()}%</span>
      </div>
      <progress aria-label="Wallet target progress" value={fill} max={100} className={styles.progress} />
    </div>
  );
}

export function WalletCard({ wallet }: { wallet: Wallet }) {
  return (
    <li className={styles.walletCard} data-category={wallet.category}>
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words font-medium">{wallet.name}</h2>
          <p className="text-sm text-muted-foreground">{wallet.category}</p>
        </div>
        <p className="break-words text-2xl font-medium">{formatNaira(wallet.balanceMinor)}</p>
      </div>
      <WalletTarget wallet={wallet} />
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 border-t border-border pt-2">
        <time dateTime={wallet.createdAt} className="text-xs text-muted-foreground">
          Created {new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeZone: "Africa/Lagos" }).format(new Date(wallet.createdAt))}
        </time>
        <Link className="inline-flex min-h-11 items-center text-sm text-black" href={`/wallets/${wallet.id}`}
          aria-label={`View Wallet ${wallet.name}`}>View Wallet <span aria-hidden="true" className="mx-2">→</span></Link>
      </div>
    </li>
  );
}

export function WalletActivity({ wallet }: { wallet?: Wallet }) {
  return (
    <section className="rounded-2xl bg-white p-5" aria-label="Wallet activity">
      {wallet ? <h3 className="mb-2 font-medium">Wallet activity</h3> : <h2 className="mb-2 font-medium">Wallet activity</h2>}
      {wallet?.balanceMinor === "0" && <p className="mb-2 text-sm text-muted-foreground">No Wallet activity yet.</p>}
      <Link href={wallet ? `/split-rules/history?walletId=${wallet.id}` : "/split-rules/history"} className="text-link">
        {wallet ? "View Wallet split history" : "View split history"}
      </Link>
    </section>
  );
}
