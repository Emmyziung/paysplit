import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { SignOutButton } from "./sign-out-button";

export function CustomerShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-muted">
      <header className="border-b border-[#e4e7ec] bg-background">
        <nav aria-label="Account navigation" className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-5 py-3">
          <Link href="/dashboard" className="inline-flex min-h-11 items-center gap-2 font-semibold">
            <Image src="/brand/paysplit-mark.svg" alt="" width={24} height={24} /> PaySplit
          </Link>
          <SignOutButton />
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-8 sm:py-12">{children}</main>
    </div>
  );
}

export function AccountUnavailable({ path }: { path: "/dashboard" | "/onboarding" | "/welcome" }) {
  return (
    <main className="mx-auto max-w-lg px-5 py-12">
      <h1 className="text-2xl font-semibold">Account access is temporarily unavailable</h1>
      <Link href={path} className="mt-3 inline-block text-link underline">Try again</Link>
    </main>
  );
}
