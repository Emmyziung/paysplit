import "@fontsource-variable/arimo";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./customer-shell.module.css";
import { SignOutButton } from "./sign-out-button";

const mobileDestinations = [
  { page: "dashboard", href: "/dashboard", icon: "dashboard", label: "Home" },
  { page: "transactions", href: "/transactions", icon: "transactions", label: "Transactions" },
  { page: "wallets", href: "/wallets", icon: "destinations", label: "Destinations" },
  { page: "split-rules", href: "/split-rules", icon: "split-rules", label: "Split Rules" },
] as const;

export function CustomerShell({ page, children }: { page: "dashboard" | "onboarding" | "wallets" | "split-rules" | "transactions"; children: ReactNode }) {
  const financial = page === "wallets" || page === "split-rules" || page === "transactions";
  const bottomNavigation = financial || page === "dashboard";
  return (
    <div className={`${styles.shell} ${financial ? styles.financial : ""} ${bottomNavigation ? styles.withBottomNavigation : ""}`}>
      <header className={styles.header}>
        <nav aria-label="Account navigation" className={styles.navigation}>
          <Link href="/dashboard" className={styles.brand} aria-label="PaySplit dashboard">
            <Image src="/landing/brand-mark.svg" alt="" width={30} height={30} /> Paysplit
          </Link>
          <div className={styles.tabs}>
            <Link href="/dashboard" className={styles.dashboardLink} aria-current={page === "dashboard" ? "page" : undefined}>
              Dashboard
            </Link>
            <Link href="/transactions" className={styles.dashboardLink} aria-current={page === "transactions" ? "page" : undefined}>
              Transactions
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
      {bottomNavigation && <nav aria-label="Mobile navigation" className={styles.mobileNavigation}>
        {mobileDestinations.map(({ page: item, href, icon, label }) => (
          <Link key={item} href={href} aria-current={page === item ? "page" : undefined} className={styles.mobileTab}>
            <Image src={`/customer/navigation/${icon}${page === item && item !== "transactions" ? "-active" : ""}.png`} alt="" width={24} height={24} unoptimized />
            <span>{label}</span>
          </Link>
        ))}
      </nav>}
    </div>
  );
}

export function AccountUnavailable({ path }: { path: "/dashboard" | "/onboarding" | "/welcome" | "/wallets" | "/beneficiaries" | "/split-rules" | "/salary-account" | "/salary-account/review" | "/transactions" }) {
  return (
    <main className="mx-auto max-w-lg px-5 py-12">
      <h1 className="text-2xl font-semibold">Account access is temporarily unavailable</h1>
      <Link href={path} className="mt-3 inline-block text-link underline">Try again</Link>
    </main>
  );
}
