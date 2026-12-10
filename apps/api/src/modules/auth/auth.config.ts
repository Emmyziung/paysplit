import type { PrismaClient } from "../../generated/prisma/client.ts";
import { supabaseAuth } from "../../infrastructure/auth/supabase-auth.ts";
import { createAuthService } from "./auth.service.ts";
import { createAuthRateLimit } from "./rate-limit.ts";
import { createSessionRepository } from "./session.repository.ts";

export function authSettings(env: NodeJS.ProcessEnv) {
  const { BFF_TOKEN: token, SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key, PAY_SPLIT_WEB_ORIGIN: origin } = env;
  if (!token || !url || !key || !origin) return undefined;
  const web = new URL(origin);
  const supabase = new URL(url);
  const localWeb = web.protocol === "http:" && ["localhost", "127.0.0.1"].includes(web.hostname);
  if ((!localWeb && web.protocol !== "https:") || web.origin !== origin ||
      supabase.protocol !== "https:" || !supabase.hostname.endsWith(".supabase.co") || supabase.origin !== url.replace(/\/$/, "")) {
    throw new Error("Use trusted PaySplit and Supabase Auth origins.");
  }
  return { token, url, key, origin };
}

export function configureAuth(db: PrismaClient, env: NodeJS.ProcessEnv) {
  const settings = authSettings(env);
  if (!settings) return undefined;
  return createAuthService({
    provider: supabaseAuth(settings.url, settings.key, new URL("/auth/callback", settings.origin).href),
    repository: createSessionRepository(db),
    limit: createAuthRateLimit(db, settings.token),
  });
}
