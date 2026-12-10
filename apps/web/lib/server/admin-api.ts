import "server-only";

import { authHeaders, emailProof, problemDetails, sessionCredential } from "@paysplit/contracts";
import { adminPaths, adminSession, adminSessionHeader } from "@paysplit/contracts/admin";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { NextResponse } from "next/server";
import type { z } from "zod";
import { sandboxApi } from "./api";
import { trustedClientIp, webOrigin } from "./web-origin";

type Cookie = "session" | "mfa" | "recovery";
function options(kind: Cookie) {
  const secure = webOrigin().protocol === "https:";
  return { name: `${secure ? "__Host-" : ""}paysplit-admin-${kind}`, path: "/", secure, httpOnly: true,
    sameSite: kind === "recovery" ? "lax" as const : "strict" as const };
}

export async function adminCookie(kind: Cookie) {
  const schema = kind === "recovery" ? emailProof : sessionCredential;
  const parsed = schema.safeParse((await cookies()).get(options(kind).name)?.value);
  return parsed.success ? parsed.data : undefined;
}

export async function saveAdminCookie(kind: "session" | "mfa", value: string, expiresAt: string) {
  (await cookies()).set({ ...options(kind), value, expires: new Date(expiresAt) });
}

export async function clearAdminCookie(kind: Cookie) {
  (await cookies()).set({ ...options(kind), value: "", maxAge: 0 });
}

export function stageAdminRecovery(response: NextResponse, tokenHash: string) {
  response.cookies.set({ ...options("recovery"), value: tokenHash, maxAge: 15 * 60 });
}

export async function adminApi<Output>(path: string, schema: z.ZodType<Output> | null, input?: unknown,
  method = input === undefined ? "GET" : "POST", authenticated = true): Promise<
    { ok: true; value: Output } | { ok: false; status?: number; problem?: z.infer<typeof problemDetails> }
  > {
  const credential = authenticated ? await adminCookie("session") : undefined;
  if (authenticated && !credential) return { ok: false, status: 401 };
  try {
    const headers = new Headers();
    if (credential) headers.set(adminSessionHeader, credential);
    if (input !== undefined) {
      headers.set("Content-Type", "application/json");
      headers.set(authHeaders.clientIp, await trustedClientIp());
    }
    const res = await sandboxApi(path, { method, headers, body: input === undefined ? undefined : JSON.stringify(input) });
    if (res?.ok && schema === null && res.status === 204) return { ok: true, value: undefined as Output };
    if (!res) return { ok: false };
    const payload: unknown = await res.json();
    if (!res.ok) {
      const parsed = problemDetails.safeParse(payload);
      return { ok: false, status: res.status, problem: parsed.success ? parsed.data : undefined };
    }
    const parsed = schema?.safeParse(payload);
    return parsed?.success ? { ok: true, value: parsed.data } : { ok: false };
  } catch {
    return { ok: false };
  }
}

export async function adminData<T>(path: string, schema: z.ZodType<T>) {
  const result = await adminApi(path, schema);
  if (result.ok) return result.value;
  if (result.status === 401) redirect("/admin/sign-in");
  if (result.status === 404 || result.status === 422) notFound();
  throw new Error("Admin data is temporarily unavailable.");
}

export function requireAdmin() { return adminData(adminPaths.session, adminSession); }

export function adminQuery(path: string, values: Record<string, string | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value) search.set(key, value);
  return search.size ? `${path}?${search}` : path;
}
