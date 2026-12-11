import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { redirectAuthenticatedCustomer } from "../../lib/server/guest-auth";
import { AccountModal, type AccountModalLayout } from "./account-modal";

export async function AuthCard({ title, details, invalid = false, layout = "recovery", children }: {
  title: string;
  details: string;
  invalid?: boolean;
  layout?: AccountModalLayout;
  children: ReactNode;
}) {
  await redirectAuthenticatedCustomer();
  return (
    <AccountModal layout={layout} labelledBy="auth-title">
      <Link href="/" aria-label="Back to PaySplit home" className="absolute top-4 right-4 grid size-11 place-items-center rounded-lg hover:bg-muted">
        <Image src="/brand/close.svg" alt="" width={24} height={24} />
      </Link>
      <header className="px-5 pt-6 pb-5 text-center sm:px-6">
        <Image src="/brand/paysplit-mark.svg" alt="PaySplit" width={48} height={48} className="mx-auto mb-4" />
        <h1 id="auth-title" className="text-2xl leading-7 font-medium text-black">{title}</h1>
        <p role={invalid ? "alert" : undefined} className={invalid ? "mt-1 text-sm leading-5 text-destructive" : "mt-1 text-sm leading-5 text-muted-foreground"}>{details}</p>
      </header>
      {children}
    </AccountModal>
  );
}
