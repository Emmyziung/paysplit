import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { buttonVariants } from "../../../components/ui/button";
import { AccountUnavailable, CustomerShell } from "../../../features/customer/customer-shell";
import { verificationCopy } from "../../../features/onboarding/verification-status";
import { SalarySummary } from "../../../features/salary-account/salary-summary";
import { salaryAccountApi } from "../../../lib/server/salary-account-api";
import { onboardingApi } from "../../../lib/server/onboarding-api";
import { requireCustomer } from "../../../lib/server/require-customer";
import styles from "./dashboard.module.css";

export const metadata: Metadata = { title: "Dashboard" };
export const maxDuration = 90;

export default async function DashboardPage() {
  const customer = await requireCustomer();
  if (!customer) return <AccountUnavailable path="/dashboard" />;
  const [result, salary] = await Promise.all([onboardingApi.overview(), salaryAccountApi.overview()]);
  const view = result.status === "ok" ? result.value : undefined;
  const verified = view?.verification.status === "approved" && !view.verification.checking;
  const status = view?.profile.country ? verificationCopy(view) : null;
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
            <h2 id="onboarding-title" className="text-link text-base leading-6 font-semibold">
              {verified ? "Identity verified" : status ? status.title : "Complete onboarding"}
            </h2>
            <p className="text-sm leading-6 text-muted-foreground">
              {verified
                ? view.capabilities.disburse
                  ? "Your account meets the verification requirement for salary accounts and transfers."
                  : "Verification is complete. Salary accounts and transfers are unavailable for your country."
                : status?.detail ?? "Your email is verified. Complete your profile and identity verification to unlock eligible actions."}
            </p>
            {!verified && status && <p className="text-sm leading-6 text-muted-foreground">Salary accounts, splits, and transfers remain locked.</p>}
          </div>
          <Link href="/onboarding" className={buttonVariants({ className: styles.action })}>
            {verified ? "View verification" : "Continue onboarding"}
          </Link>
        </div>
      </section>
      <SalarySummary view={salary.status === "ok" ? salary.value : undefined} />
    </CustomerShell>
  );
}
