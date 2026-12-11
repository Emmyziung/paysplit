import type { Metadata } from "next";
import Image from "next/image";
import { NavigationLink as Link } from "../../../components/ui/navigation-link";
import { buttonVariants } from "../../../components/ui/button";
import { AccountModal } from "../../../features/auth/account-modal";
import { AccountUnavailable } from "../../../features/customer/customer-shell";
import { SetupSteps } from "../../../features/customer/setup-steps";
import { WelcomeArt } from "../../../features/customer/welcome-art";
import { requireCustomer } from "../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Welcome" };
export const maxDuration = 90;

export default async function WelcomePage() {
  const customer = await requireCustomer();
  if (!customer) return <AccountUnavailable />;
  return (
    <AccountModal layout="welcome" labelledBy="welcome-title">
      <WelcomeArt />
      <div className="space-y-4 px-5 pt-6 pb-5 sm:px-6">
        <header className="mx-auto max-w-[511px] text-center">
          <h1 id="welcome-title" className="text-2xl leading-7 font-medium">Welcome to PaySplit{customer.firstName ? `, ${customer.firstName}` : ""}</h1>
          <p className="mt-1 text-sm leading-5 text-muted-foreground">Your email is verified. You can go to your dashboard or continue setting up your profile and salary partitions.</p>
        </header>
        <SetupSteps />
      </div>
      <Image src="/brand/welcome-divider.svg" alt="" width={803} height={25} className="h-auto" />
      <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2 sm:px-6 sm:pb-6">
        <Link href="/dashboard" className={buttonVariants({ variant: "outline", className: "min-h-[60px] rounded-xl text-base font-normal" })}>Go to Dashboard</Link>
        <Link href="/onboarding" className={buttonVariants({ className: "min-h-[60px] rounded-xl text-base font-normal" })}>Continue onboarding</Link>
      </div>
    </AccountModal>
  );
}
