import { LandingPage } from "../features/landing/landing-page";
import { hostingStatus } from "../lib/server/api";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

export default async function Page() {
  const status = await hostingStatus();
  return (
    <>
      <LandingPage />
      <p className="sr-only">Hosting check — {status}</p>
    </>
  );
}
