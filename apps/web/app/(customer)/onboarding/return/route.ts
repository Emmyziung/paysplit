import { NextResponse } from "next/server";
import { webOrigin } from "../../../../lib/server/web-origin";

export function GET() {
  const response = NextResponse.redirect(new URL("/onboarding?returned=1", webOrigin()), 303);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
