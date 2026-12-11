import "@fontsource-variable/arimo";
import Image from "next/image";
import { NavigationLink as Link } from "../../components/ui/navigation-link";
import { Suspense, type ReactNode } from "react";
import { RetryButton } from "../../components/ui/retry-button";
import { ScreenState } from "../../components/ui/screen-state";
import { SkeletonText } from "../../components/ui/skeleton-text";
import { cn } from "../../lib/utils";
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

function NotificationsLink({ unread = 0, current }: { unread?: number; current: boolean }) {
  return <Link href="/notifications" className={styles.headerIcon} prefetch={false}
    aria-current={current ? "page" : undefined} aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
    <Image src="/customer/navigation/notifications.png" width={22} height={22} alt="" unoptimized />
    {unread > 0 && <span className={styles.unread} aria-hidden="true" />}
  </Link>;
}

async function HeaderNotifications({ notices, current }: { notices: ReturnType<typeof notificationsApi.summary>; current: boolean }) {
  const result = await notices;
  return <NotificationsLink current={current} unread={result.status === "ok" ? result.value.unreadCount : 0} />;
}

type CustomerPage = "dashboard" | "onboarding" | "wallets" | "split-rules" | "transactions" | "notifications";

type ShellProps = { page: CustomerPage; children: ReactNode; fill?: boolean };

function CustomerFrame({ page, children, actions, fill }: ShellProps & { actions: ReactNode }) {
  const financial = page === "wallets" || page === "split-rules" || page === "transactions";
  const bottomNavigation = financial || page === "dashboard" || page === "notifications";
  return (
    <div className={cn(styles.shell, financial && styles.financial, bottomNavigation && styles.withBottomNavigation, fill && styles.fill)}>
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
          <div className={styles.headerActions}>{actions}</div>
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

export async function CustomerShell({ page, children, fill, streamNotifications = false }: ShellProps & { streamNotifications?: boolean }) {
  const notices = notificationsApi.summary();
  const session = await accountApi.readSession();
  const customer = session.status === "signed-in" ? session.session.customer : undefined;
  const name = [customer?.firstName, customer?.lastName].filter(Boolean).join(" ");
  const initials = [customer?.firstName, customer?.lastName].map(value => value?.trim().slice(0, 1)).join("").toUpperCase();
  const current = page === "notifications";
  const headerNotifications = <HeaderNotifications notices={notices} current={current} />;
  return <CustomerFrame page={page} fill={fill} actions={<>
    {streamNotifications ? <Suspense fallback={<NotificationsLink current={current} />}>{headerNotifications}</Suspense> : headerNotifications}
    <ProfileMenu name={name || "Your profile"} shortName={customer?.firstName || "Profile"} initials={initials || "P"} />
  </>}>{children}</CustomerFrame>;
}

export function CustomerShellSkeleton({ page, children, fill }: ShellProps) {
  return <CustomerFrame page={page} fill={fill} actions={<>
    <NotificationsLink current={page === "notifications"} />
    <span className={styles.profileTrigger} aria-hidden="true">
      <span className={styles.avatar}><SkeletonText width={2} /></span>
      <span className={styles.profileName}><SkeletonText width={6} /></span>
    </span>
  </>}>{children}</CustomerFrame>;
}

export function AccountUnavailable() {
  return <ScreenState page description="Account access is temporarily unavailable. Please try again."
    back={{ href: "/", label: "Back to home" }}><RetryButton /></ScreenState>;
}
