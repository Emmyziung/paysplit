import "server-only";

import { isIP } from "node:net";
import { headers } from "next/headers";

export function webOrigin() {
  const { PAY_SPLIT_WEB_ORIGIN, VERCEL, VERCEL_ENV, VERCEL_PROJECT_PRODUCTION_URL } = process.env;
  const production = VERCEL_ENV === "production" && VERCEL_PROJECT_PRODUCTION_URL;
  const configured = PAY_SPLIT_WEB_ORIGIN || (production ? `https://${production}` : undefined) ||
    (VERCEL ? undefined : "http://localhost:3000");
  if (!configured) throw new Error("Configure PAY_SPLIT_WEB_ORIGIN for the PaySplit web app.");
  const url = new URL(configured);
  const loopback = ["localhost", "127.0.0.1"].includes(url.hostname);
  if (url.origin !== configured || (url.protocol !== "https:" && !(loopback && !VERCEL && url.protocol === "http:"))) {
    throw new Error("Use the canonical PaySplit web origin.");
  }
  return url;
}

export async function isSameOrigin() {
  const supplied = (await headers()).get("origin");
  return supplied === webOrigin().origin;
}

export async function trustedClientIp() {
  if (!process.env.VERCEL) return "127.0.0.1";
  const ip = (await headers()).get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (!ip || !isIP(ip)) throw new Error("Client address unavailable.");
  return ip;
}
