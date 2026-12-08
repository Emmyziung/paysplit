import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "../../../components/ui/button";
import { AccountUnavailable, CustomerShell } from "../../../features/customer/customer-shell";
import { requireCustomer } from "../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Dashboard" };
export const maxDuration = 90;

export default async function DashboardPage() {
  const customer = await requireCustomer();
  if (!customer) return <AccountUnavailable path="/dashboard" />;
  return (
    <CustomerShell>
      <h1 className="text-3xl font-semibold">Dashboard</h1>
      {customer.firstName && <p className="mt-2 text-muted-foreground">Welcome, {customer.firstName}.</p>}
      <section aria-labelledby="onboarding-title" className="mt-7 rounded-[20px] border border-[#e4e7ec] bg-background p-6">
        <h2 id="onboarding-title" className="text-xl font-semibold">Complete onboarding</h2>
        <p className="mt-2 max-w-md text-muted-foreground">Your email is verified. Complete your profile and identity verification to unlock salary splitting.</p>
        <Link href="/onboarding" className={buttonVariants({ className: "mt-4" })}>Continue onboarding</Link>
      </section>
    </CustomerShell>
  );
}
