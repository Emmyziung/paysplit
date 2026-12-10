import { emailProof } from "@paysplit/contracts";
import { NextResponse, type NextRequest } from "next/server";
import { stageAdminRecovery } from "../../../../lib/server/admin-api";
import { webOrigin } from "../../../../lib/server/web-origin";

export function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const token = emailProof.safeParse(query.get("token_hash"));
  const response = NextResponse.redirect(new URL("/admin/reset-password", webOrigin()), 303);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  if (query.get("type") === "recovery" && query.getAll("type").length === 1 &&
      query.getAll("token_hash").length === 1 && token.success) stageAdminRecovery(response, token.data);
  return response;
}
