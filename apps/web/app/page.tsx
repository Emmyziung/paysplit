import { Suspense } from "react";
import { LandingPage } from "../features/landing/landing-page";
import { hostingStatus } from "../lib/server/api";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

async function HostingStatus() {
  const status = await hostingStatus();
  return <p className="sr-only">Hosting check — {status}</p>;
}

export default function Page() {
  return (
    <>
      <LandingPage />
      <Suspense fallback={null}><HostingStatus /></Suspense>
    </>
  );
}
