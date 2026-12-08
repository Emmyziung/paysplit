import type { Metadata } from "next";
import Link from "next/link";
import { AccountUnavailable, CustomerShell } from "../../../features/customer/customer-shell";
import { SetupSteps } from "../../../features/customer/setup-steps";
import { requireCustomer } from "../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Onboarding" };
export const maxDuration = 90;

export default async function OnboardingPage() {
  if (!await requireCustomer()) return <AccountUnavailable path="/onboarding" />;
  return (
    <CustomerShell>
      <h1 className="text-3xl font-semibold">Onboarding</h1>
      <p className="mt-2 mb-6 text-muted-foreground">Email verified. Profile and identity verification are next.</p>
      <SetupSteps />
      <Link href="/dashboard" className="mt-5 inline-flex min-h-11 items-center text-link underline">Back to dashboard</Link>
    </CustomerShell>
  );
}
