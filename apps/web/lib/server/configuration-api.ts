import "server-only";

import { authHeaders, problemDetails } from "@paysplit/contracts";
import type { z } from "zod";
import { sandboxApi } from "./api";
import { readSessionCookie } from "./auth-cookies";
import { trustedClientIp } from "./web-origin";

export async function configurationRequest<T>(
  path: string, schema: z.ZodType<T>, method: "GET" | "PUT" | "POST", body?: unknown,
) {
  const credential = await readSessionCookie();
  if (!credential) return { status: "signed-out" } as const;
  try {
    const headers = new Headers({ [authHeaders.session]: credential });
    if (method !== "GET") headers.set(authHeaders.clientIp, await trustedClientIp());
    if (body !== undefined) headers.set("Content-Type", "application/json");
    const response = await sandboxApi(path, { headers, method, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!response) return { status: "failed" } as const;
    if (response.status === 404) return { status: "not-found" } as const;
    const payload: unknown = response.status === 204 ? undefined : await response.json();
    if (!response.ok) {
      const problem = problemDetails.safeParse(payload).data;
      if (response.status === 401 && problem?.code !== "INVALID_CREDENTIALS") return { status: "signed-out" } as const;
      const retryAfter = Number(response.headers.get("Retry-After")) || undefined;
      return { status: "failed", problem, retryAfter } as const;
    }
    const parsed = schema.safeParse(payload);
    if (parsed.success) return { status: "ok", value: parsed.data } as const;
  } catch {
    return { status: "failed" } as const;
  }
  return { status: "failed" } as const;
}
