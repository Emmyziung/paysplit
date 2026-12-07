"use server";

import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { sandboxApi } from "../../lib/server/api";

const cookieName = "paysplit-sandbox-session";

export async function runAuthProbe(_previous: string, form: FormData) {
  const jar = await cookies();
  const action = form.get("action");
  try {
    const current = jar.get(cookieName)?.value;
    if (action === "sentry") {
      if (!await hasProbeSession()) return "Sign in before sending the error check.";
      return await reportSyntheticWebError();
    }
    if (action === "signout") {
      if (current) {
        const response = await sandboxApi("/internal/auth/session", {
          method: "DELETE", headers: { "x-paysplit-session": current },
        });
        if (!response?.ok) return "Could not end the test session. Try again.";
      }
      jar.delete(cookieName);
      return "Signed out.";
    }
    const accessCode = form.get("accessCode");
    if (typeof accessCode !== "string" || accessCode.length > 100) return "Enter the test access code.";
    const response = await sandboxApi("/internal/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-paysplit-auth-probe": accessCode },
      body: JSON.stringify({ action, email: form.get("email"), password: form.get("password"), code: form.get("code") }),
    });
    if (!response || response.status >= 500 || response.status === 404) return "Account access check is unavailable.";
    const result: { token?: unknown; message?: unknown } = await response.json();
    if (response.ok && action === "signin" && typeof result.token === "string" && /^[a-f0-9]{64}$/.test(result.token)) {
      jar.set(cookieName, result.token, {
        httpOnly: true, secure: process.env.NODE_ENV === "production",
        sameSite: "lax", path: "/", maxAge: 15 * 60,
      });
    }
    if (response.ok && action === "reset") jar.delete(cookieName);
    return typeof result.message === "string" ? result.message : "Account access check failed.";
  } catch {
    return "Account access check is unavailable.";
  }
}

async function reportSyntheticWebError() {
  const rawDsn = process.env.SENTRY_WEB_DSN;
  if (!rawDsn) return "Web error reporting is awaiting configuration.";
  const dsn = new URL(rawDsn);
  const projectId = /^\/(\d+)$/.exec(dsn.pathname)?.[1];
  if (dsn.protocol !== "https:" || !dsn.hostname.endsWith(".sentry.io") || !projectId || !dsn.username) {
    return "Web error reporting configuration is invalid.";
  }
  const eventId = randomUUID().replaceAll("-", "");
  const response = await fetch(new URL(`/api/${projectId}/envelope/`, dsn.origin), {
    method: "POST",
    headers: { "Content-Type": "application/x-sentry-envelope" },
    body: [
      { event_id: eventId, dsn: rawDsn },
      { type: "event" },
      {
        event_id: eventId, timestamp: new Date().toISOString(), environment: "sandbox",
        level: "error", platform: "javascript", message: "PaySplit sandbox web synthetic error",
        tags: { check: "module-1" },
      },
    ].map((part) => JSON.stringify(part)).join("\n"),
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  return response.ok ? `Web error sent. Event ID ${eventId}` : "Sentry did not accept the web error.";
}

export async function hasProbeSession() {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token) return false;
  try {
    return (await sandboxApi("/internal/auth/session", {
      headers: { "x-paysplit-session": token },
    }))?.ok === true;
  } catch {
    return false;
  }
}
