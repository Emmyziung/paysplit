import Link from "next/link";
import { hostingStatus } from "../lib/server/api";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

export default async function Page() {
  const status = await hostingStatus();
  return (
    <main>
      <h1>PaySplit sandbox</h1>
      <p>Hosting check — {status}</p>
      <Link href="/sandbox-auth">Account access check</Link>
    </main>
  );
}
