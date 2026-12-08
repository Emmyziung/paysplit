import Link from "next/link";
import { buttonVariants } from "../components/ui/button";
import { hostingStatus } from "../lib/server/api";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

export default async function Page() {
  const status = await hostingStatus();
  return (
    <main className="mx-auto max-w-3xl px-5 py-12 sm:py-20">
      <h1 className="text-4xl font-semibold">PaySplit sandbox</h1>
      <nav aria-label="Account access" className="mt-6 flex flex-wrap gap-3">
        <Link href="/sign-up" className={buttonVariants()}>Create an account</Link>
        <Link href="/sign-in" className={buttonVariants({ variant: "outline" })}>Sign in</Link>
      </nav>
      <p className="mt-4 text-sm text-muted-foreground">Hosting check — {status}</p>
    </main>
  );
}
