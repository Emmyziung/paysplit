import "server-only";

import { authHeaders, problemDetails } from "@paysplit/contracts";
import { sandboxApi } from "./api";
import { readSessionCookie } from "./auth-cookies";
import { isSameOrigin, trustedClientIp } from "./web-origin";

const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export function downloadProblem(status: number, title: string) {
  return Response.json({ title, status }, { status, headers: { ...privateHeaders, "Content-Type": "application/problem+json" } });
}

export async function customerDownload(path: string, mediaType: string, input?: object) {
  const session = await readSessionCookie();
  if (!session) return downloadProblem(401, "Sign in to download this file.");
  try {
    if (input && !await isSameOrigin()) return downloadProblem(403, "Open this download from PaySplit.");
    const headers = new Headers({ [authHeaders.session]: session, [authHeaders.clientIp]: await trustedClientIp() });
    if (input) headers.set("Content-Type", "application/json");
    const upstream = await sandboxApi(path, { headers, method: input ? "POST" : "GET", body: input ? JSON.stringify(input) : undefined });
    if (!upstream) return downloadProblem(503, "Downloads are temporarily unavailable.");
    if (!upstream.ok) {
      const parsed = problemDetails.safeParse(await upstream.json());
      if (!parsed.success) return downloadProblem(503, "Downloads are temporarily unavailable.");
      const responseHeaders = new Headers({ ...privateHeaders, "Content-Type": "application/problem+json" });
      const retryAfter = upstream.headers.get("Retry-After");
      if (retryAfter && /^\d+$/.test(retryAfter)) responseHeaders.set("Retry-After", retryAfter);
      return Response.json(parsed.data, { status: upstream.status, headers: responseHeaders });
    }
    const contentType = upstream.headers.get("Content-Type");
    const disposition = upstream.headers.get("Content-Disposition");
    if (!upstream.body || !contentType || contentType.split(";")[0] !== mediaType || !disposition?.startsWith("attachment;")) {
      return downloadProblem(503, "Downloads are temporarily unavailable.");
    }
    return new Response(upstream.body, { headers: { ...privateHeaders, "Content-Type": contentType, "Content-Disposition": disposition } });
  } catch {
    return downloadProblem(503, "Downloads are temporarily unavailable.");
  }
}
