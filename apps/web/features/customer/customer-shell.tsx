import "@fontsource-variable/arimo";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./customer-shell.module.css";
import { SignOutButton } from "./sign-out-button";

export function CustomerShell({ page, children }: { page: "dashboard" | "onboarding" | "wallets" | "split-rules"; children: ReactNode }) {
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <nav aria-label="Account navigation" className={styles.navigation}>
          <Link href="/dashboard" className={styles.brand} aria-label="PaySplit dashboard">
            <Image src="/landing/brand-mark.svg" alt="" width={30} height={30} /> Paysplit
          </Link>
          <div className={styles.tabs}>
            <Link href="/dashboard" className={styles.dashboardLink} aria-current={page === "dashboard" ? "page" : undefined}>
              Dashboard
            </Link>
            <Link href="/wallets" className={styles.dashboardLink} aria-current={page === "wallets" ? "page" : undefined}>
              Destinations
            </Link>
            <Link href="/split-rules" className={styles.dashboardLink} aria-current={page === "split-rules" ? "page" : undefined}>
              Split Rules
            </Link>
          </div>
          <SignOutButton />
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
}

export function AccountUnavailable({ path }: { path: "/dashboard" | "/onboarding" | "/welcome" | "/wallets" | "/beneficiaries" | "/split-rules" }) {
  return (
    <main className="mx-auto max-w-lg px-5 py-12">
      <h1 className="text-2xl font-semibold">Account access is temporarily unavailable</h1>
      <Link href={path} className="mt-3 inline-block text-link underline">Try again</Link>
    </main>
  );
}
