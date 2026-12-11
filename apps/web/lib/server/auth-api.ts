import "server-only";

import { authHeaders, authPaths, emailAccepted, issuedSession, problemDetails, sessionSummary } from "@paysplit/contracts";
import type { paths } from "@paysplit/contracts/api";
import { cache } from "react";
import type { z } from "zod";
import { sandboxApi } from "./api";
import { readSessionCookie } from "./auth-cookies";
import { trustedClientIp } from "./web-origin";

export type Problem = z.infer<typeof problemDetails>;
type JsonResult<Output> = { ok: true; value: Output } | { ok: false; problem?: Problem };
type EmptyResult = { ok: true } | { ok: false; problem?: Problem };
type PostPath = (typeof authPaths)[Exclude<keyof typeof authPaths, "session">];
type PostBody<Path extends PostPath> = paths[Path]["post"]["requestBody"]["content"]["application/json"];

async function body(response: Response) {
  try { return await response.json() as unknown; } catch { return undefined; }
}

async function problem(response: Response | undefined) {
  const parsed = response && problemDetails.safeParse(await body(response));
  return parsed?.success ? parsed.data : undefined;
}

async function json<Output>(response: Response | undefined, schema: z.ZodType<Output>): Promise<JsonResult<Output>> {
  if (!response?.ok) return { ok: false, problem: await problem(response) };
  const parsed = schema.safeParse(await body(response));
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false };
}

async function send(path: keyof paths, init: RequestInit) {
  try { return await sandboxApi(path, init); } catch { return undefined; }
}

async function post<Path extends PostPath>(path: Path, value: PostBody<Path>, previous?: string) {
  let ip: string;
  try { ip = await trustedClientIp(); } catch { return undefined; }
  const headers = new Headers({ "Content-Type": "application/json", [authHeaders.clientIp]: ip });
  if (previous) headers.set(authHeaders.session, previous);
  return send(path, { method: "POST", headers, body: JSON.stringify(value) });
}

async function empty(response: Response | undefined): Promise<EmptyResult> {
  return response?.status === 204 ? { ok: true } : { ok: false, problem: await problem(response) };
}

export const accountApi = {
  register: async (value: PostBody<typeof authPaths.register>) => json(await post(authPaths.register, value), emailAccepted),
  resend: async (value: PostBody<typeof authPaths.resend>) => json(await post(authPaths.resend, value), emailAccepted),
  confirm: async (value: PostBody<typeof authPaths.confirm>) => empty(await post(authPaths.confirm, value)),
  signIn: async (value: PostBody<typeof authPaths.signIn>) => json(
    await post(authPaths.signIn, value, await readSessionCookie()), issuedSession,
  ),
  requestRecovery: async (value: PostBody<typeof authPaths.recoveryRequest>) => json(await post(authPaths.recoveryRequest, value), emailAccepted),
  completeRecovery: async (value: PostBody<typeof authPaths.recoveryComplete>) => empty(await post(authPaths.recoveryComplete, value)),
  changePassword: async (value: PostBody<typeof authPaths.changePassword>) => json(
    await post(authPaths.changePassword, value, await readSessionCookie()), issuedSession,
  ),
  readSession: cache(async () => {
    const credential = await readSessionCookie();
    if (!credential) return { status: "signed-out" as const };
    const response = await send(authPaths.session, { headers: { [authHeaders.session]: credential } });
    if (response?.status === 401) return { status: "signed-out" as const };
    const result = await json(response, sessionSummary);
    return result.ok ? { status: "signed-in" as const, session: result.value } : { status: "unavailable" as const };
  }),
  async signOut(): Promise<EmptyResult> {
    const credential = await readSessionCookie();
    if (!credential) return { ok: true };
    return empty(await send(authPaths.session, { method: "DELETE", headers: { [authHeaders.session]: credential } }));
  },
};
