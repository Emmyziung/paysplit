import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

export function AuthCard({ title, details, invalid = false, children }: { title: string; details: string; invalid?: boolean; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-backdrop p-3 py-6 sm:p-6">
      <section aria-labelledby="auth-title" className="relative w-full max-w-[540px] overflow-hidden rounded-[20px] bg-background shadow-xl">
        <Link href="/" aria-label="Back to PaySplit home" className="absolute top-4 right-4 grid size-11 place-items-center rounded-lg hover:bg-muted">
          <Image src="/brand/close.svg" alt="" width={20} height={20} />
        </Link>
        <header className="px-5 pt-7 pb-5 text-center sm:px-6">
          <Image src="/brand/paysplit-mark.svg" alt="PaySplit" width={40} height={40} className="mx-auto mb-5" />
          <h1 id="auth-title" className="text-2xl leading-7 font-medium text-black">{title}</h1>
          <p role={invalid ? "alert" : undefined} className={invalid ? "mt-1 text-sm leading-5 text-destructive" : "mt-1 text-sm leading-5 text-muted-foreground"}>{details}</p>
        </header>
        {children}
      </section>
    </main>
  );
}
