import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { buttonVariants } from "../../../components/ui/button";
import { AccountUnavailable, CustomerShell } from "../../../features/customer/customer-shell";
import { requireCustomer } from "../../../lib/server/require-customer";
import styles from "./dashboard.module.css";

export const metadata: Metadata = { title: "Dashboard" };
export const maxDuration = 90;

export default async function DashboardPage() {
  const customer = await requireCustomer();
  if (!customer) return <AccountUnavailable path="/dashboard" />;
  return (
    <CustomerShell page="dashboard">
      <header className={styles.banner}>
        <div className={styles.greeting}>
          <h1>{customer.firstName ? `Welcome, ${customer.firstName}` : "Dashboard"}</h1>
        </div>
      </header>
      <section aria-labelledby="onboarding-title" className={styles.panel}>
        <div className={styles.onboarding}>
          <Image src="/customer/identity-verification.png" alt="" width={38} height={48} className={styles.badge} />
          <div>
            <h2 id="onboarding-title" className="text-link text-base leading-6 font-semibold">Complete onboarding</h2>
            <p className="text-sm leading-6 text-muted-foreground">Your email is verified. Complete your profile and identity verification to unlock salary splitting.</p>
          </div>
          <Link href="/onboarding" className={buttonVariants({ className: styles.action })}>Continue onboarding</Link>
        </div>
      </section>
    </CustomerShell>
  );
}
