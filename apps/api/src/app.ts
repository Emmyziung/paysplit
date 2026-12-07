import { createHmac, randomUUID } from "node:crypto";
import express, { type ErrorRequestHandler } from "express";
import { z } from "zod";
import type { PrismaClient } from "./generated/prisma/client.ts";
import { requireToken, safeEqual, verifyPaystackSignature } from "./security.ts";
import { registerProviderChecks } from "./providers.ts";
import { authProbe } from "./auth-probe.ts";

const reference = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const jobRequest = z.object({ reference });
const paystackEvent = z.object({
  event: z.enum(["charge.success", "transfer.success", "transfer.failed", "transfer.reversed"]),
  data: z.object({ reference, domain: z.literal("test").optional() }),
});
const diditEvent = z.object({
  environment: z.literal("sandbox"),
  webhook_type: z.enum(["status.updated", "data.updated"]),
  session_id: z.uuid(),
  status: z.string().max(60),
});

type AppOptions = {
  bffToken?: string;
  cronToken?: string;
  operatorToken?: string;
  paystackKey?: string;
  paystackWebhookSecret?: string;
  diditWebhookSecret?: string;
  providerEnv?: NodeJS.ProcessEnv;
  sendSyntheticError?: () => Promise<{ eventId: string; flushed: boolean }>;
  report?: (data: { id: string; method: string; status: number }) => void;
};

function parseJson(raw: Buffer): unknown {
  try {
    return JSON.parse(raw.toString("utf8"));
  } catch {
    return undefined;
  }
}

export function createApp(db: Pick<PrismaClient, "check" | "providerEvent" | "session">, options: AppOptions) {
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
      await db.providerEvent.createMany({
        data: { provider: "paystack", type: event.data.event, reference: event.data.data.reference },
        skipDuplicates: true,
      });
    }
    res.sendStatus(200);
  });

  app.post("/webhooks/didit", callbackBody, async (req, res) => {
    const sentAt = req.get("x-timestamp");
    const signature = req.get("x-signature");
    const validTime = sentAt && /^\d{10}$/.test(sentAt) &&
      Math.abs(Math.floor(Date.now() / 1_000) - Number(sentAt)) <= 300;
    if (!validTime || !signature || !options.diditWebhookSecret || !Buffer.isBuffer(req.body) ||
        !safeEqual(createHmac("sha256", options.diditWebhookSecret).update(req.body).digest("hex"), signature)) {
      res.status(401).json({ error: "Invalid signature" });
      return;
    }
    const event = diditEvent.safeParse(parseJson(req.body));
    if (event.success) {
      await db.providerEvent.createMany({
        data: {
          provider: "didit",
          type: `${event.data.webhook_type}:${event.data.status}`,
          reference: event.data.session_id,
        },
        skipDuplicates: true,
      });
    }
    res.sendStatus(200);
  });

  app.get("/internal/hosting", requireToken(options.bffToken), async (_req, res) => {
    const record = await db.check.findUnique({ where: { key: "hosting" } });
    res.json({ database: record?.completedAt ? "verified" : "connected", instanceStartedAt });
  });

  const operator = express.Router();
  operator.use(requireToken(options.operatorToken), express.json({ limit: "4kb" }));
  operator.post("/hosting", async (_req, res) => {
    await db.check.createMany({
      data: { key: "hosting", kind: "hosting", completedAt: new Date() },
      skipDuplicates: true,
    });
    const record = await db.check.findUniqueOrThrow({ where: { key: "hosting" } });
    res.json({ recordedAt: record.completedAt });
  });
  operator.post("/jobs", async (req, res) => {
    const input = jobRequest.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ error: "Invalid job reference" });
      return;
    }
    const key = `cron:${input.data.reference}`;
    await db.check.createMany({ data: { key, kind: "cron" }, skipDuplicates: true });
    const record = await db.check.findUniqueOrThrow({ where: { key } });
    res.status(202).json({ reference: input.data.reference, completedAt: record.completedAt });
  });
  operator.get("/jobs/:reference", async (req, res) => {
    const parsed = reference.safeParse(req.params.reference);
    const record = parsed.success
      ? await db.check.findUnique({ where: { key: `cron:${parsed.data}` } })
      : null;
    if (!record) {
      res.sendStatus(404);
      return;
    }
    res.json({ completedAt: record.completedAt });
  });
  if (options.providerEnv) registerProviderChecks(operator, db, options.providerEnv);
  if (options.sendSyntheticError) {
    const send = options.sendSyntheticError;
    operator.post("/sentry", async (_req, res) => {
      const result = await send();
      res.status(result.flushed ? 202 : 502).json(result);
    });
  }
  app.use("/internal/operator", operator);
  if (options.providerEnv?.AUTH_PROBE_TOKEN) {
    app.use("/internal/auth", express.json({ limit: "4kb" }), authProbe(db, options.providerEnv));
  }

  app.post("/internal/cron", requireToken(options.cronToken), async (_req, res) => {
    const result = await db.check.updateMany({
      where: { kind: "cron", completedAt: null },
      data: { completedAt: new Date() },
    });
    res.json({ completed: result.count, instanceStartedAt });
  });

  const onError: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    const parsed = z.object({ status: z.number() }).safeParse(error);
    const status = parsed.success && [400, 413, 415].includes(parsed.data.status) ? parsed.data.status : 500;
    res.status(status).json({ error: status === 500 ? "Sandbox check failed" : "Invalid request" });
  };
  app.use(onError);
  return app;
}
