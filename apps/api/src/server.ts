import { createTransactions } from "./modules/transactions/transactions.service.ts";
import { createSplitExecution } from "./modules/split-execution/split-execution.service.ts";
import { PrismaPg } from "@prisma/adapter-pg";
import * as Sentry from "@sentry/node";
import pino from "pino";
import { createApp } from "./app.ts";
import { sandboxDatabaseUrl, validateDatabaseTarget } from "./database-config.ts";
import { type Prisma, PrismaClient } from "./generated/prisma/client.ts";
import { demoBankPayer, paystackSalary } from "./infrastructure/payments/paystack-salary.ts";
import { brevoMailer } from "./infrastructure/email/brevo.ts";
import { paystackRecipients } from "./infrastructure/payments/paystack-recipients.ts";
import { paystackPayouts } from "./infrastructure/payments/paystack-payouts.ts";
import { authSettings, configureAuth } from "./modules/auth/auth.config.ts";
import { supabaseAdminAuth } from "./infrastructure/auth/supabase-admin-auth.ts";
import { createAdminAuth } from "./modules/admin/admin-auth.service.ts";
import { createAdminRouter } from "./modules/admin/admin.routes.ts";
import { createAdminService } from "./modules/admin/admin.service.ts";
import { createAuthRateLimit } from "./modules/auth/rate-limit.ts";
import { createBankChangesService } from "./modules/destinations/bank-changes.service.ts";
import { recipientEncryption } from "./modules/destinations/recipient-encryption.ts";
import { destinationsRepository } from "./modules/destinations/destinations.repository.ts";
import { createDestinationsService } from "./modules/destinations/destinations.service.ts";
import { configureOnboarding, onboardingSettings } from "./modules/onboarding/onboarding.config.ts";
import { salaryProvisioning } from "./modules/salary/salary-account.service.ts";
import { salaryDeposits } from "./modules/salary/salary-deposits.service.ts";
import { salaryPayerMatcher } from "./modules/salary/salary-payer.ts";
import { salaryRepository } from "./modules/salary/salary.repository.ts";
import { createSplitRuleReviews } from "./modules/split-rules/split-rule-reviews.service.ts";
import { createSplitRulesService } from "./modules/split-rules/split-rules.service.ts";
import { paystackTestKey } from "./security.ts";
import { payoutWorker } from "./modules/payouts/payout-worker.ts";
import { createNotifications } from "./modules/notifications/notifications.service.ts";
import { createCustomerClosure } from "./modules/customer-settings/closure.service.ts";
import { customerClosureWorker } from "./modules/customer-settings/closure-worker.ts";
import { notificationEmailWorker } from "./modules/notifications/email-worker.ts";
import { scanSalaryNoticeReminders } from "./modules/notifications/reminders.ts";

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
const onboarding = configureOnboarding(db, env);
const eligibility = onboardingSettings(env);
const auth = configureAuth(db, env);
const limit = env.BFF_TOKEN ? createAuthRateLimit(db, env.BFF_TOKEN) : undefined;
const mailer = brevoMailer(env);
const sendNoticeEmail = mailer ? notificationEmailWorker(db, mailer, {
  retryUncertain: env.BREVO_IDEMPOTENCY_VERIFIED === "true",
}) : undefined;
const adminSettings = authSettings(env);
const adminProvider = adminSettings && supabaseAdminAuth(adminSettings.url, adminSettings.key,
  new URL("/admin/auth/callback", adminSettings.origin).href);
const adminAuth = adminSettings && adminProvider && limit ? createAdminAuth(db, adminProvider, limit, adminSettings.token) : undefined;
const destinations = destinationsRepository(db);
const encryption = recipientEncryption(env.PAY_SPLIT_RECIPIENT_ENCRYPTION_KEY);
const salaryProvider = paystackSalary(env.PAYSTACK_TEST_SECRET_KEY);
const payoutProvider = paystackPayouts(env.PAYSTACK_TEST_SECRET_KEY);
const payoutsConfigured = Boolean(payoutProvider && encryption);
async function payoutGate(tx: Prisma.TransactionClient) {
  if (!payoutsConfigured || env.PAYSTACK_TEST_PAYOUTS_ENABLED === "false") return false;
  const [gate] = await tx.$queryRaw<{ enabled: boolean }[]>`SELECT "sandbox"."payout_dispatch_allowed"() AS enabled`;
  return Boolean(gate?.enabled);
}
const provider = paystackRecipients(env.PAYSTACK_TEST_SECRET_KEY, fetch, payoutsConfigured);
const salary = salaryRepository(
  db, eligibility, encryption, salaryPayerMatcher(env.PAY_SPLIT_RECIPIENT_ENCRYPTION_KEY), salaryProvider ? demoBankPayer : undefined,
);
const closureWork = salaryProvider && encryption ? customerClosureWorker(db, salaryProvider, salary, encryption) : undefined;
const app = createApp(db, {
  admin: adminSettings && adminAuth ? createAdminRouter(db, adminAuth, adminSettings.token,
    createAdminService(db, adminAuth, eligibility, encryption, Boolean(salaryProvider))) : undefined,
  salary,
  salaryProvisioning: salaryProvider && encryption ? salaryProvisioning(db, eligibility, salaryProvider, encryption) : undefined,
  salaryDeposits: salaryProvider && encryption ? salaryDeposits(db, salary, salaryProvider) : undefined,
  auth,
  onboarding,
  transactions: createTransactions(db, limit),
  notifications: createNotifications(db),
  customerClosure: auth ? createCustomerClosure(db, auth, Boolean(closureWork)) : undefined,
  closureWork,
  notificationWork: async () => {
    const reminders = await scanSalaryNoticeReminders(db, eligibility);
    const email = await sendNoticeEmail?.();
    if (email && (email.uncertain || email.failed)) log.warn({ failed: email.failed, uncertain: email.uncertain }, "PaySplit notification email delivery");
    return { reminders, email };
  },
  splitRules: createSplitRulesService(db, onboarding),
  splitExecution: auth ? createSplitExecution(db, eligibility, auth, payoutGate) : undefined,
  payouts: payoutProvider && encryption ? payoutWorker(db, eligibility, payoutProvider, encryption, {
    enabled: payoutGate,
    report: (issue) => log.warn({ issue }, "Sandbox payout reconciliation"),
  }) : undefined,
  ruleReviews: auth ? createSplitRuleReviews(db, eligibility, auth) : undefined,
  destinations: createDestinationsService(destinations, { encryption, provider, limit }),
  bankChanges: auth && encryption && provider ? createBankChangesService(destinations, encryption, eligibility, auth) : undefined,
  onboardingLimit: limit,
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
