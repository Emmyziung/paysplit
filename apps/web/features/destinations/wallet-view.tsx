import type { DestinationView } from "@paysplit/contracts/destinations";
import Link from "next/link";
import type { ReactNode } from "react";
import { buttonVariants } from "../../components/ui/button";
import { CustomerShell } from "../customer/customer-shell";
import { formatNaira } from "./money";
import styles from "./wallet-view.module.css";

export type Wallet = Extract<DestinationView, { kind: "wallet" }>;

export function WalletScreen({ title, action, children, area = "wallets", back }: {
  title: string; action?: ReactNode; children: ReactNode; area?: "wallets" | "split-rules" | "transactions";
  back?: { href: string; label: string; breadcrumb: string };
}) {
  return (
    <CustomerShell page={area}>
      <div className={styles.page}>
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
    </CustomerShell>
  );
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
          aria-label={`View Wallet ${wallet.name}`}>View Wallet <span aria-hidden="true" className="ml-2">→</span></Link>
      </div>
    </li>
  );
}

export function WalletActivity({ wallet }: { wallet?: Wallet }) {
  return (
    <section className="rounded-2xl bg-white p-5" aria-label="Wallet activity">
      <h2 className="mb-2 font-medium">Wallet activity</h2>
      {wallet?.balanceMinor === "0" && <p className="mb-2 text-sm text-muted-foreground">No Wallet activity yet.</p>}
      <Link href={wallet ? `/split-rules/history?walletId=${wallet.id}` : "/split-rules/history"} className="text-link">
        {wallet ? "View Wallet split history" : "View split history"}
      </Link>
    </section>
  );
}

export function WalletEditLink({ wallet }: { wallet: Wallet }) {
  return <Link className={buttonVariants({ variant: "outline" })} href={`/wallets/${wallet.id}/edit`}>Edit Wallet</Link>;
}
