import "server-only";

import { authHeaders, problemDetails } from "@paysplit/contracts";
import { onboardingPaths, onboardingView, verificationStart, type ProfileInput } from "@paysplit/contracts/onboarding";
import type { z } from "zod";
import { sandboxApi } from "./api";
import { readSessionCookie } from "./auth-cookies";
import { trustedClientIp } from "./web-origin";

async function send<T>(
  path: (typeof onboardingPaths)[keyof typeof onboardingPaths],
  output: z.ZodType<T>,
  method: "GET" | "PUT" | "POST",
  profile?: ProfileInput,
) {
  const credential = await readSessionCookie();
  if (!credential) return { status: "signed-out" } as const;
  try {
    const headers = new Headers({ [authHeaders.session]: credential });
    if (method !== "GET") headers.set(authHeaders.clientIp, await trustedClientIp());
    if (profile) headers.set("Content-Type", "application/json");
    const response = await sandboxApi(path, { headers, method, ...(profile ? { body: JSON.stringify(profile) } : {}) });
    if (response?.status === 401) return { status: "signed-out" } as const;
    if (!response) return { status: "failed" } as const;
    const body: unknown = await response.json();
    if (!response.ok) return { status: "failed", problem: problemDetails.safeParse(body).data } as const;
    const data = output.safeParse(body);
    if (data.success) return { status: "ok", value: data.data } as const;
  } catch {
    return { status: "failed" } as const;
  }
  return { status: "failed" } as const;
}

export const onboardingApi = {
  overview: () => send(onboardingPaths.overview, onboardingView, "GET"),
  save: (profile: ProfileInput) => send(onboardingPaths.profile, onboardingView, "PUT", profile),
  start: () => send(onboardingPaths.start, verificationStart, "POST"),
  refresh: () => send(onboardingPaths.refresh, onboardingView, "POST"),
};
