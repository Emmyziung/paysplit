import type { NextConfig } from "next";

const privateRoutes = ["/sign-in", "/sign-up", "/verify-email", "/resend-confirmation", "/forgot-password", "/reset-password",
  "/auth/callback", "/welcome", "/dashboard", "/onboarding", "/onboarding/return", "/wallets/:path*", "/beneficiaries/:path*", "/split-rules/:path*", "/admin/:path*"];
const config: NextConfig = {
  transpilePackages: ["@paysplit/contracts"],
  poweredByHeader: false,
  async headers() {
    return privateRoutes.map((source) => ({
      source,
      headers: [
        { key: "Cache-Control", value: "private, no-store" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Content-Security-Policy", value: `frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'${source === "/onboarding" ? " https://verify.didit.me" : ""}` },
      ],
    }));
  },
};
export default config;
