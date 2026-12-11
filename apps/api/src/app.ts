import { createTransactionsRouter } from "./modules/transactions/transactions.routes.ts";
import { createNotificationsRouter } from "./modules/notifications/notifications.routes.ts";
import type { createNotifications } from "./modules/notifications/notifications.service.ts";
import { createCustomerClosureRouter } from "./modules/customer-settings/closure.routes.ts";
import type { createCustomerClosure } from "./modules/customer-settings/closure.service.ts";
import type { createTransactions } from "./modules/transactions/transactions.service.ts";
import { randomUUID } from "node:crypto";
import express, { type ErrorRequestHandler, type Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "./generated/prisma/client.ts";
import { diditWebhook } from "./infrastructure/verification/didit-webhook.ts";
import { createAuthRouter } from "./modules/auth/auth.routes.ts";
import type { AuthService } from "./modules/auth/auth.service.ts";
import type { AuthRateLimit } from "./modules/auth/rate-limit.ts";
import type { BankChangesService } from "./modules/destinations/bank-changes.service.ts";
import { createDestinationsRouter } from "./modules/destinations/destinations.routes.ts";
import type { DestinationsService } from "./modules/destinations/destinations.service.ts";
import { createOnboardingRouter } from "./modules/onboarding/onboarding.routes.ts";
import type { OnboardingService } from "./modules/onboarding/onboarding.service.ts";
import { createSplitExecutionRouter } from "./modules/split-execution/split-execution.routes.ts";
import type { createSplitExecution } from "./modules/split-execution/split-execution.service.ts";
import type { payoutWorker } from "./modules/payouts/payout-worker.ts";
import type { SplitRuleReviews } from "./modules/split-rules/split-rule-reviews.service.ts";
import { createSplitRulesRouter, type SplitRulesService } from "./modules/split-rules/split-rules.routes.ts";
import type { salaryProvisioning } from "./modules/salary/salary-account.service.ts";
import type { salaryDeposits } from "./modules/salary/salary-deposits.service.ts";
import type { salaryRepository } from "./modules/salary/salary.repository.ts";
import { createSalaryRouter } from "./modules/salary/salary.routes.ts";
import { requireToken, verifyPaystackSignature } from "./security.ts";

const reference = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const paystackEvent = z.object({
  event: z.enum(["charge.success", "transfer.success", "transfer.failed", "transfer.reversed"]),
  data: z.object({
    reference, domain: z.literal("test").optional(),
    channel: z.string().optional(), authorization: z.object({ channel: z.string().optional() }).nullish(), amount: z.int().positive().max(999_999_999_999_999).optional(),
  }),
});

type AppOptions = {
  admin?: Router;
  auth?: AuthService;
  salary?: ReturnType<typeof salaryRepository>;
  salaryProvisioning?: ReturnType<typeof salaryProvisioning>;
  salaryDeposits?: ReturnType<typeof salaryDeposits>;
  onboarding?: OnboardingService;
  destinations?: DestinationsService;
  bankChanges?: BankChangesService;
  splitRules?: SplitRulesService;
  ruleReviews?: SplitRuleReviews;
  transactions?: ReturnType<typeof createTransactions>;
  notifications?: ReturnType<typeof createNotifications>;
  customerClosure?: ReturnType<typeof createCustomerClosure>;
  closureWork?: () => Promise<object>;
  notificationWork?: () => Promise<object>;
  splitExecution?: ReturnType<typeof createSplitExecution>;
  payouts?: ReturnType<typeof payoutWorker>;
  onboardingLimit?: AuthRateLimit;
  reportAuthError?: (requestId: string) => void;
  bffToken?: string;
  cronToken?: string;
  paystackKey?: string;
  paystackWebhookSecret?: string;
  diditWebhookSecret?: string;
  report?: (data: { id: string; method: string; status: number }) => void;
};

function parseJson(raw: Buffer): unknown {
  try {
    return JSON.parse(raw.toString("utf8"));
  } catch {
    return undefined;
  }
}

export function createApp(db: Pick<PrismaClient, "check" | "providerEvent">, options: AppOptions) {
  const app = express();
  const instanceStartedAt = new Date().toISOString();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    const id = randomUUID();
    res.set("X-Request-Id", id);
    res.set("Cache-Control", "no-store");
    res.set("X-Content-Type-Options", "nosniff");
    res.on("finish", () => options.report?.({ id, method: req.method, status: res.statusCode }));
    next();
  });
  app.get("/healthz", (_req, res) => res.json({ ok: true }));
  if (options.admin) app.use(options.admin);
  app.use(createAuthRouter({ bffToken: options.bffToken, auth: options.auth, reportError: options.reportAuthError }));
  app.use(createOnboardingRouter({
    bffToken: options.bffToken, auth: options.auth, service: options.onboarding, limit: options.onboardingLimit,
  }));

  if (options.splitRules) app.use(createSplitRulesRouter(options.splitRules, options.auth, options.bffToken, options.ruleReviews));
  if (options.destinations) app.use(createDestinationsRouter(options.destinations, options.auth, options.bffToken, options.bankChanges));

  if (options.transactions) app.use(createTransactionsRouter(options.transactions, options.auth, options.bffToken));
  if (options.notifications) app.use(createNotificationsRouter(options.notifications, options.auth, options.bffToken));
  if (options.customerClosure) app.use(createCustomerClosureRouter(options.customerClosure, options.auth, options.bffToken));
  if (options.splitExecution) app.use(createSplitExecutionRouter(options.splitExecution, options.auth, options.bffToken));
  if (options.salary) app.use(createSalaryRouter(options.salary, Boolean(options.salaryProvisioning), options.auth, options.bffToken));

  const callbackBody = express.raw({ type: "application/json", limit: "64kb", inflate: false });
  app.post("/webhooks/paystack", callbackBody, async (req, res) => {
    if (!Buffer.isBuffer(req.body) ||
        !verifyPaystackSignature(req.body, {
          modern: req.get("paystack-signature"),
          legacy: req.get("x-paystack-signature"),
        }, {
          apiKey: options.paystackKey,
          signingSecret: options.paystackWebhookSecret,
          now: Math.floor(Date.now() / 1_000),
        })) {
      res.status(401).json({ error: "Invalid signature" });
      return;
    }
    const event = paystackEvent.safeParse(parseJson(req.body));
    if (event.success) {
      const { event: type, data } = event.data;
      if (type === "charge.success" && options.salaryDeposits) {
        if (data.domain === "test" && (data.channel === "dedicated_nuban" || data.authorization?.channel === "dedicated_nuban")) {
          await options.salaryDeposits.enqueue(data.reference, data.amount ?? null);
        }
      } else if (type !== "charge.success" && options.payouts) {
        await options.payouts.enqueue(type, data.reference);
      } else {
        await db.providerEvent.createMany({
          data: { provider: "paystack", type, reference: data.reference }, skipDuplicates: true,
        });
      }
    }
    res.sendStatus(200);
  });

  app.post("/webhooks/didit", callbackBody, async (req, res) => {
    const result = diditWebhook(req.body, req.get("x-signature"), req.get("x-timestamp"), options.diditWebhookSecret);
    if (!result.valid) {
      res.status(401).json({ error: "Invalid signature" });
      return;
    }
    if ("event" in result && result.event && options.onboarding) {
      await options.onboarding.enqueue(result.event);
    }
    res.sendStatus(200);
  });

  app.get("/internal/hosting", requireToken(options.bffToken), async (_req, res) => {
    const record = await db.check.findUnique({ where: { key: "hosting" } });
    res.json({ database: record?.completedAt ? "verified" : "connected", instanceStartedAt });
  });

  app.post("/internal/cron", requireToken(options.cronToken), async (_req, res) => {
    const payouts = await options.payouts?.recover().catch(() => ({ resolved: 0, pending: 0, errors: 1 }));
    const result = await db.check.updateMany({
      where: { kind: "cron", completedAt: null },
      data: { completedAt: new Date() },
    });
    const onboarding = options.onboarding ? { verificationChecks: await options.onboarding.recover() } : {};
    const salaryAccounts = await options.salaryProvisioning?.();
    const salaryDeposits = await options.salaryDeposits?.recover();
    const splitExecutions = await options.splitExecution?.recover();
    const closures = await options.closureWork?.().catch(() => ({ errors: 1 }));
    const notifications = await options.notificationWork?.().catch(() => ({ errors: 1 }));
    res.json({ completed: result.count, instanceStartedAt, ...onboarding, salaryAccounts, salaryDeposits, splitExecutions, payouts, closures, notifications });
  });

  const onError: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    const parsed = z.object({ status: z.number() }).safeParse(error);
    const status = parsed.success && [400, 413, 415].includes(parsed.data.status) ? parsed.data.status : 500;
    res.status(status).json({ error: status === 500 ? "Sandbox check failed" : "Invalid request" });
  };
  app.use(onError);
  return app;
}
