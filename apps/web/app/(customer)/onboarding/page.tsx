import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { AccountUnavailable, CustomerShell } from "../../../features/customer/customer-shell";
import { requireCustomer } from "../../../lib/server/require-customer";
import styles from "./onboarding.module.css";

export const metadata: Metadata = { title: "Onboarding" };
export const maxDuration = 90;

const profileSteps = ["Profile Basics", "Identity Verification", "Biometrics Liveness"];

export default async function OnboardingPage() {
  if (!await requireCustomer()) return <AccountUnavailable path="/onboarding" />;
  return (
    <CustomerShell page="onboarding">
      <header className={styles.header}>
        <h1>Onboarding</h1>
        <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
          <Link href="/dashboard" className="text-link">Dashboard</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Onboarding</span>
        </nav>
      </header>
      <div className={styles.layout}>
        <aside aria-label="Profile and identity verification steps" className={styles.steps}>
          <Image src="/customer/identity-verification.png" alt="" width={144} height={144} className={styles.illustration} />
          <ol>
            {profileSteps.map((step, index) => (
              <li key={step}>
                <span className={styles.stepNumber}>{index + 1}</span>
                {step}
              </li>
            ))}
          </ol>
        </aside>
        <section className={styles.detail} aria-labelledby="profile-title">
          <div className={styles.content}>
            <h2 id="profile-title" className="text-xl font-semibold">Profile and identity verification</h2>
            <p className="mt-2 text-muted-foreground">Email verified. Profile and identity verification are next.</p>
            <Link href="/dashboard" className="mt-4 inline-flex min-h-11 items-center text-link underline">Back to dashboard</Link>
          </div>
        </section>
      </div>
    </CustomerShell>
  );
}
