import { Suspense } from "react";
import { LandingPage } from "../features/landing/landing-page";
import { hostingStatus } from "../lib/server/api";
import { accountApi } from "../lib/server/auth-api";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

async function HostingStatus() {
  const status = await hostingStatus();
  return <p className="sr-only">Hosting check — {status}</p>;
}

export default async function Page() {
  const session = await accountApi.readSession();
  return (
    <>
      <LandingPage signedIn={session.status === "signed-in"} />
      <Suspense fallback={null}><HostingStatus /></Suspense>
    </>
  );
}
