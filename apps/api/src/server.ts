import { PrismaPg } from "@prisma/adapter-pg";
import * as Sentry from "@sentry/node";
import pino from "pino";
import { createApp } from "./app.ts";
import { sandboxDatabaseUrl, validateDatabaseTarget } from "./database-config.ts";
import { PrismaClient } from "./generated/prisma/client.ts";
import { configureAuth } from "./modules/auth/auth.config.ts";
import { createAuthRateLimit } from "./modules/auth/rate-limit.ts";
import { configureOnboarding } from "./modules/onboarding/onboarding.config.ts";
import { paystackTestKey } from "./security.ts";

const env = process.env;
if (!env.DATABASE_URL) throw new Error("Set DATABASE_URL before starting the sandbox API.");
validateDatabaseTarget(env.DATABASE_URL, env.PAY_SPLIT_DATABASE_TARGET ?? (env.RENDER === "true" ? "assessment" : undefined));
if (env.PAYSTACK_TEST_SECRET_KEY && !paystackTestKey(env.PAYSTACK_TEST_SECRET_KEY)) {
  throw new Error("PaySplit requires a Paystack test secret key.");
}
const serviceTokens = [env.BFF_TOKEN, env.CRON_TOKEN]
  .filter((token): token is string => Boolean(token));
if (serviceTokens.some((token) => token.length < 32) || new Set(serviceTokens).size !== serviceTokens.length) {
  throw new Error("Use separate random secrets of at least 32 characters for the BFF and cron.");
}

const db = new PrismaClient({ adapter: new PrismaPg({
  connectionString: sandboxDatabaseUrl(env.DATABASE_URL, "node-postgres"),
  connectionTimeoutMillis: 12_000,
  max: 3,
}) });
const log = pino();
if (env.SENTRY_API_DSN) {
  Sentry.init({
    dsn: env.SENTRY_API_DSN, environment: "sandbox", defaultIntegrations: false, sendDefaultPii: false,
    beforeSend: (event) => ({
      type: event.type, event_id: event.event_id, environment: "sandbox", platform: "node",
      level: "error", message: "PaySplit sandbox API error",
    }),
  });
}
const app = createApp(db, {
  auth: configureAuth(db, env),
  onboarding: configureOnboarding(db, env),
  onboardingLimit: env.BFF_TOKEN ? createAuthRateLimit(db, env.BFF_TOKEN) : undefined,
  reportAuthError: (requestId) => {
    log.warn({ requestId }, "Account access unavailable");
    if (env.SENTRY_API_DSN) Sentry.captureMessage("PaySplit account access unavailable", "error");
  },
  bffToken: env.BFF_TOKEN,
  cronToken: env.CRON_TOKEN,
  paystackKey: env.PAYSTACK_TEST_SECRET_KEY,
  paystackWebhookSecret: env.PAYSTACK_TEST_WEBHOOK_SECRET,
  diditWebhookSecret: env.DIDIT_SANDBOX_WEBHOOK_SECRET,
  report: (data) => log.info(data, "HTTP request completed"),
});
const port = Number(env.PORT || 4000);
const server = app.listen(port, "0.0.0.0", () => log.info({ port }, "Sandbox API ready"));
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => server.close(() => void db.$disconnect()));
}
