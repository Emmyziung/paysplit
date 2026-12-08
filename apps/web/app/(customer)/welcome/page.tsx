import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { buttonVariants } from "../../../components/ui/button";
import { AccountUnavailable } from "../../../features/customer/customer-shell";
import { SetupSteps } from "../../../features/customer/setup-steps";
import { WelcomeArt } from "../../../features/customer/welcome-art";
import { requireCustomer } from "../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Welcome" };
export const maxDuration = 90;

export default async function WelcomePage() {
  const customer = await requireCustomer();
  if (!customer) return <AccountUnavailable path="/welcome" />;
  return (
    <main className="grid min-h-dvh place-items-center bg-backdrop p-3 py-6 sm:p-6">
      <section aria-labelledby="welcome-title" className="w-full max-w-[803px] overflow-hidden rounded-[20px] bg-background shadow-xl">
        <WelcomeArt />
        <div className="space-y-5 px-5 pb-5 sm:px-6">
          <header className="text-center">
            <h1 id="welcome-title" className="text-2xl font-medium">Welcome to PaySplit{customer.firstName ? `, ${customer.firstName}` : ""}</h1>
            <p className="mt-1 text-sm text-muted-foreground">Your email is verified. Continue onboarding when you’re ready.</p>
          </header>
          <SetupSteps />
        </div>
        <Image src="/brand/welcome-divider.svg" alt="" width={803} height={25} className="h-auto" />
        <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2 sm:px-6 sm:pb-6">
          <Link href="/dashboard" className={buttonVariants({ variant: "outline", className: "min-h-[60px] rounded-xl" })}>Go to dashboard</Link>
          <Link href="/onboarding" className={buttonVariants({ className: "min-h-[60px] rounded-xl" })}>Continue onboarding</Link>
        </div>
      </section>
    </main>
  );
}
