import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandLoader } from "../../../components/ui/brand-loader";
import { AccountUnavailable, CustomerShell } from "../../../features/customer/customer-shell";
import { ProfileForm } from "../../../features/onboarding/profile-form";
import { VerificationControls } from "../../../features/onboarding/verification-controls";
import { verificationCopy } from "../../../features/onboarding/verification-status";
import { onboardingApi } from "../../../lib/server/onboarding-api";
import { requireCustomer } from "../../../lib/server/require-customer";
import styles from "./onboarding.module.css";

export const metadata: Metadata = { title: "Onboarding" };
export const maxDuration = 90;

const profileSteps = ["Profile Basics", "Identity Verification", "Biometrics Liveness"];

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ edit?: string; returned?: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable path="/onboarding" />;
  const result = await onboardingApi.overview();
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status !== "ok") return <AccountUnavailable path="/onboarding" />;
  const view = result.value;
  const query = await searchParams;
  const hasProfile = Boolean(view.profile.country && view.profile.phone);
  const showProfile = !hasProfile || query.edit === "1";
  const approved = view.verification.status === "approved" && !view.verification.checking;
  const status = verificationCopy(view);
  const activeStep = showProfile ? 0 : approved ? undefined : 1;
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
              <li key={step} aria-current={activeStep === index ? "step" : undefined}>
                <span className={styles.stepNumber} aria-hidden="true">{index + 1}</span>
                {step}
              </li>
            ))}
          </ol>
        </aside>
        <section className={styles.detail} aria-labelledby="profile-title">
          <div className={styles.detailNavigation}>
            {hasProfile && showProfile && <Link href="/onboarding" className="text-link">Back to verification</Link>}
            {hasProfile && !showProfile && <Link href="/onboarding?edit=1" className="text-link">Edit profile</Link>}
            <Link href="/dashboard" className="ml-auto text-link">Back to dashboard</Link>
          </div>
          <div className={styles.content}>
            <h2 id="profile-title" className="text-2xl font-medium sm:text-[28px]">
              {showProfile ? "Profile Basics" : "Identity Verification"}
            </h2>
            {showProfile ? <>
              <p className="mt-1 mb-8 text-muted-foreground sm:mb-10">Choose your country and enter your mobile phone number.</p>
              <ProfileForm profile={view.profile} editing={hasProfile} />
            </> : <>
              <div role="status" className="mt-8 rounded-xl border border-[#e4e7ec] p-4 sm:p-6">
                <h3 className="text-base font-semibold sm:text-lg">{status.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground sm:text-base">{status.detail}</p>
                {view.verification.checking && <span className="mt-3 block"><BrandLoader label="Checking the latest Didit result…" inline /></span>}
              </div>
              {!approved && view.verification.nextAction !== "unavailable" && (
                <p className="mt-5 text-sm text-muted-foreground sm:text-base">
                  {view.profile.country === "NG"
                    ? "Choose either BVN or NIN in Didit, then follow the camera instructions."
                    : "Have your passport ready and allow camera access when Didit asks."}
                </p>
              )}
              <VerificationControls verification={view.verification} returned={query.returned === "1"} />
            </>}
          </div>
        </section>
      </div>
    </CustomerShell>
  );
}
