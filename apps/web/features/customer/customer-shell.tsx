import "@fontsource-variable/arimo";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { accountApi } from "../../lib/server/auth-api";
import { notificationsApi } from "../../lib/server/notifications-api";
import styles from "./customer-shell.module.css";
import { ProfileMenu } from "./profile-menu";

const mobileDestinations = [
  { page: "dashboard", href: "/dashboard", icon: "dashboard", label: "Home" },
  { page: "transactions", href: "/transactions", icon: "transactions", label: "Transactions" },
  { page: "wallets", href: "/wallets", icon: "destinations", label: "Destinations" },
  { page: "split-rules", href: "/split-rules", icon: "split-rules", label: "Split Rules" },
] as const;

export async function CustomerShell({ page, children }: {
  page: "dashboard" | "onboarding" | "wallets" | "split-rules" | "transactions" | "notifications"; children: ReactNode;
}) {
  const financial = page === "wallets" || page === "split-rules" || page === "transactions";
  const bottomNavigation = financial || page === "dashboard" || page === "notifications";
  const [session, notices] = await Promise.all([accountApi.readSession(), notificationsApi.summary()]);
  const customer = session.status === "signed-in" ? session.session.customer : undefined;
  const name = [customer?.firstName, customer?.lastName].filter(Boolean).join(" ");
  const initials = [customer?.firstName, customer?.lastName].map(value => value?.trim().slice(0, 1)).join("").toUpperCase();
  const unread = notices.status === "ok" ? notices.value.unreadCount : 0;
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
          <div className={styles.headerActions}>
            <Link href="/notifications" className={styles.headerIcon} prefetch={false}
              aria-current={page === "notifications" ? "page" : undefined}
              aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
              <Image src="/customer/navigation/notifications.png" width={22} height={22} alt="" unoptimized />
              {unread > 0 && <span className={styles.unread} aria-hidden="true" />}
            </Link>
            <ProfileMenu name={name || "Your profile"} shortName={customer?.firstName || "Profile"} initials={initials || "P"} />
          </div>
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

export function AccountUnavailable({ path }: { path: "/dashboard" | "/onboarding" | "/welcome" | "/wallets" | "/beneficiaries" | "/split-rules" | "/salary-account" | "/salary-account/review" | "/transactions" | "/notifications" }) {
  return (
    <main className="mx-auto max-w-lg px-5 py-12">
      <h1 className="text-2xl font-semibold">Account access is temporarily unavailable</h1>
      <Link href={path} className="mt-3 inline-block text-link underline">Try again</Link>
    </main>
  );
}
