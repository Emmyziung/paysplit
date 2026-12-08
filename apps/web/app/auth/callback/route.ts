import { emailProof } from "@paysplit/contracts";
import { NextResponse, type NextRequest } from "next/server";
import { stageProof } from "../../../lib/server/auth-cookies";
import { webOrigin } from "../../../lib/server/web-origin";

export function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const proof = emailProof.safeParse(query.get("token_hash"));
  const type = query.get("type");
  const destination = type === "recovery" ? "/reset-password" : "/verify-email";
  const response = NextResponse.redirect(new URL(destination, webOrigin()), 303);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  if ((type === "email" || type === "recovery") && proof.success &&
      query.getAll("token_hash").length === 1 && query.getAll("type").length === 1) {
    stageProof(response, type, proof.data);
  }
  return response;
}
