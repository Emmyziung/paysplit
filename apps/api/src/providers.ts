import { randomUUID } from "node:crypto";
import type { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "./generated/prisma/client.ts";
import { paystackTestKey } from "./security.ts";

type ProbeDatabase = Pick<PrismaClient, "check" | "providerEvent">;
const fixture = z.enum(["bvn", "nin"]);
const reference = z.string().regex(/^[a-zA-Z0-9_-]{6,80}$/);
const minorAmount = z.int().positive().max(1_000_000);
const diditPath = z.enum(["bvn", "nin", "international"]);
const customer = z.object({ id: z.int(), customer_code: z.string() });
const account = z.object({
  id: z.int(),
  account_number: z.string().regex(/^\d{10}$/),
  bank: z.object({ name: z.string(), slug: z.string() }),
  currency: z.literal("NGN"),
  active: z.literal(true),
  assigned: z.literal(true),
});
const customerAssignment = customer.extend({ dedicated_account: account.nullish() });

async function callProvider<T>(
  url: string, headers: Record<string, string>, schema: z.ZodType<T>, body?: object,
) {
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { ...headers, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Provider returned HTTP ${response.status}`);
  }
  return schema.parse(await response.json());
}

function createPaystack(env: NodeJS.ProcessEnv) {
  return async <T>(path: string, schema: z.ZodType<T>, body?: object) => {
    const token = paystackTestKey(env.PAYSTACK_TEST_SECRET_KEY);
    if (!token) throw new Error("Set the Paystack test secret key.");
    const result = await callProvider(
      `https://api.paystack.co${path}`,
      { Authorization: `Bearer ${token}` },
      z.object({ status: z.literal(true), data: schema }),
      body,
    );
    return result.data;
  };
}

export function registerProviderChecks(router: Router, db: ProbeDatabase, env: NodeJS.ProcessEnv) {
  const paystack = createPaystack(env);

  async function readAssignment(customerCode: string) {
    return paystack(`/customer/${encodeURIComponent(customerCode)}`, customerAssignment);
  }

  function matchesTestAccount(current: z.infer<typeof account>, assigned: z.infer<typeof account> | null | undefined) {
    // Sandbox account details can echo a different customer. Verify the customer-side assignment.
    return current.bank.slug === "test-bank" && assigned?.bank.slug === "test-bank" &&
      current.id === assigned.id && current.account_number === assigned.account_number;
  }

  async function salaryAccount(path: z.infer<typeof fixture>) {
    const email = `sandbox-${path}@example.com`;
    const owner = await paystack("/customer", customer, {
      email, first_name: "PaySplit", last_name: `Sandbox ${path.toUpperCase()}`,
    });
    let assignment = await readAssignment(owner.customer_code);
    if (assignment.id !== owner.id || assignment.customer_code !== owner.customer_code) {
      throw new Error("Dedicated test account customer mismatch.");
    }
    let assigned = assignment.dedicated_account;
    if (!assigned) {
      const provided = await paystack("/dedicated_account", account, { customer: owner.id, preferred_bank: "test-bank" });
      assignment = await readAssignment(owner.customer_code);
      assigned = assignment.dedicated_account;
      if (assignment.id !== owner.id || assignment.customer_code !== owner.customer_code ||
          !matchesTestAccount(provided, assigned)) {
        throw new Error("New dedicated test account ownership or bank mismatch.");
      }
    }
    if (!assigned) throw new Error("Dedicated test account assignment is missing.");
    const current = await paystack(`/dedicated_account/${assigned.id}`, account);
    if (!matchesTestAccount(current, assigned)) {
      throw new Error("Dedicated test account ownership or bank mismatch.");
    }
    return current;
  }

  router.post("/paystack/accounts/:path", async (req, res) => {
    const path = fixture.safeParse(req.params.path);
    if (!path.success) {
      res.status(400).json({ error: "Use a documented test fixture." });
      return;
    }
    const current = await salaryAccount(path.data);
    res.json({ id: current.id, accountNumber: current.account_number, bank: current.bank.name });
  });

  router.post("/paystack/receipts", async (req, res) => {
    const input = z.object({
      accountId: z.int().positive(), reference, amountMinor: minorAmount,
    }).safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ error: "Invalid test receipt request." });
      return;
    }
    const args = input.data;
    const current = await paystack(`/dedicated_account/${args.accountId}`, account);
    const transaction = await paystack(`/transaction/verify/${encodeURIComponent(args.reference)}`, z.object({
      domain: z.literal("test"),
      status: z.literal("success"),
      reference,
      currency: z.literal("NGN"),
      amount: minorAmount,
      customer: z.object({ customer_code: z.string() }),
      authorization: z.object({
        channel: z.literal("dedicated_nuban"),
        receiver_bank_account_number: z.string(),
      }),
    }));
    if (current.id !== args.accountId || current.bank.slug !== "test-bank" || transaction.reference !== args.reference ||
        transaction.amount !== args.amountMinor ||
        transaction.authorization.receiver_bank_account_number !== current.account_number) {
      res.status(409).json({ error: "The provider receipt does not match the expected test deposit." });
      return;
    }
    const assignment = await readAssignment(transaction.customer.customer_code);
    if (assignment.customer_code !== transaction.customer.customer_code ||
        !matchesTestAccount(current, assignment.dedicated_account)) {
      res.status(409).json({ error: "The provider receipt does not match the expected test deposit." });
      return;
    }
    await db.providerEvent.createMany({
      data: { provider: "paystack", type: "receipt.verified", reference: transaction.reference },
      skipDuplicates: true,
    });
    res.json({ status: "verified", amountMinor: transaction.amount, currency: transaction.currency });
  });

  const transferResult = z.object({
    domain: z.literal("test"), status: z.string(), reference, amount: z.literal(10_000),
  });
  router.post("/paystack/payouts", async (req, res) => {
    const input = z.object({ reference }).safeParse(req.body);
    if (!input.success || !input.data.reference.startsWith("paysplit-")) {
      res.status(400).json({ error: "Use a reference starting with paysplit-." });
      return;
    }
    const transferReference = input.data.reference;
    const probeKey = `paystack-payout:${transferReference}`;
    let transfer;
    const prior = await db.check.findUnique({ where: { key: probeKey } });
    if (!prior) {
      const recipient = await paystack("/transferrecipient", z.object({
        recipient_code: z.string(),
      }), {
        type: "nuban", name: "PaySplit test recipient",
        account_number: "1000000001", bank_code: "057", currency: "NGN",
      });
      const claim = await db.check.createMany({ data: { key: probeKey, kind: "payout" }, skipDuplicates: true });
      if (claim.count === 1) {
        transfer = await paystack("/transfer", transferResult, {
          source: "balance", amount: 10_000, reference: transferReference,
          recipient: recipient.recipient_code,
        });
      }
    }
    transfer ??= await paystack(`/transfer/verify/${encodeURIComponent(transferReference)}`, transferResult);
    if (transfer.reference !== transferReference) throw new Error("Payout reference mismatch.");
    if (transfer.status === "success") {
      await db.check.updateMany({
        where: { key: probeKey, completedAt: null }, data: { completedAt: new Date() },
      });
    }
    res.json({ reference: transfer.reference, status: transfer.status });
  });

  const workflows = {
    bvn: env.DIDIT_BVN_WORKFLOW_ID,
    nin: env.DIDIT_NIN_WORKFLOW_ID,
    international: env.DIDIT_INTERNATIONAL_WORKFLOW_ID,
  };
  router.post("/didit/sessions", async (req, res) => {
    const input = z.object({
      path: diditPath,
      scenario: z.enum([
        "approve", "decline_database_no_match", "decline_document_expired", "decline_liveness_attack",
        "lookup_no_match", "lookup_provider_error",
      ]).default("approve"),
    }).safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ error: "Invalid Didit test scenario." });
      return;
    }
    const workflow = workflows[input.data.path];
    const apiKey = env.DIDIT_SANDBOX_API_KEY;
    if (!workflow || !apiKey) {
      res.status(503).json({ error: "Configure the selected Didit sandbox workflow." });
      return;
    }
    const handle = randomUUID();
    const session = await callProvider(
      "https://verification.didit.me/v3/session/", { "x-api-key": apiKey },
      z.object({ session_id: z.uuid(), url: z.url({ protocol: /^https$/ }) }),
      { workflow_id: workflow, vendor_data: handle, sandbox_scenario: input.data.scenario },
    );
    await db.check.create({
      data: { key: `didit:${session.session_id}:${handle}`, kind: `didit:${input.data.path}` },
    });
    res.status(201).json({ sessionId: session.session_id, handle, url: session.url });
  });

  router.get("/didit/sessions/:id/:handle", async (req, res) => {
    const input = z.object({ id: z.uuid(), handle: z.uuid() }).safeParse(req.params);
    const apiKey = env.DIDIT_SANDBOX_API_KEY;
    if (!input.success || !apiKey) {
      res.status(400).json({ error: "Invalid or unconfigured test session." });
      return;
    }
    const { id, handle } = input.data;
    const record = await db.check.findUnique({ where: { key: `didit:${id}:${handle}` } });
    if (!record) {
      res.sendStatus(404);
      return;
    }
    const path = diditPath.safeParse(record.kind.slice("didit:".length));
    if (!record.kind.startsWith("didit:") || !path.success || !workflows[path.data]) {
      res.status(409).json({ error: "The test session no longer matches a configured Didit workflow." });
      return;
    }
    const workflow = workflows[path.data];
    const check = z.object({ status: z.string() });
    const identityCheck = check.extend({
      issuing_state: z.string().nullish(),
      verification_method: z.string().nullish(),
      document_type: z.string().nullish().catch(undefined),
      identifier_type: z.string().nullish().catch(undefined),
      id_lookup: z.object({
        source: z.string().nullish(),
        outcome: z.string().nullish(),
        identifier_type: z.string().nullish().catch(undefined),
        comparison: z.array(z.object({
          field: z.string().nullish(),
          label: z.string().nullish(),
        })).nullish().catch(undefined),
      }).nullish(),
    });
    const decision = await callProvider(
      `https://verification.didit.me/v3/session/${id}/decision/`, { "x-api-key": apiKey },
      z.object({
        session_id: z.literal(id), vendor_data: z.literal(handle), status: z.string(), workflow_id: z.string(),
        expires_at: z.iso.datetime({ offset: true }).nullish(),
        environment: z.literal("sandbox").optional(),
        id_verifications: z.array(identityCheck).nullish(),
        liveness_checks: z.array(check).nullish(),
      }),
    );
    const identity = decision.id_verifications?.at(-1);
    const source = identity?.id_lookup?.source ?? "";
    const isBvnSource = /\b(?:NIBSS|BVN)\b/i.test(source);
    const isNinSource = /\b(?:NIMC|NIN)\b/i.test(source);
    const matchesRegistry = path.data === "bvn" ? isBvnSource && !isNinSource : isNinSource && !isBvnSource;
    const identifierLabels = [identity?.document_type, identity?.identifier_type, identity?.id_lookup?.identifier_type,
      ...(identity?.id_lookup?.comparison ?? []).flatMap(({ field, label }) => [field, label]),
    ].map((label) => label?.trim().replaceAll("_", " ").toUpperCase());
    const checks = {
      workflowMatches: decision.workflow_id === workflow,
      sessionCurrent: !decision.expires_at || Date.parse(decision.expires_at) > Date.now(),
      sessionApproved: decision.status.toUpperCase() === "APPROVED",
      identityApproved: identity?.status.toUpperCase() === "APPROVED",
      livenessApproved: decision.liveness_checks?.at(-1)?.status.toUpperCase() === "APPROVED",
      ...(path.data === "international" ? {} : {
        issuingCountryMatches: identity?.issuing_state === "NGA",
        lookupUsed: identity?.verification_method === "id_lookup",
        lookupMatched: identity?.id_lookup?.outcome === "match",
        registryMatches: matchesRegistry,
      }),
    };
    res.json({
      status: decision.status,
      approved: Object.values(checks).every(Boolean),
      ...(req.query.diagnostics === "true" ? {
        checks,
        evidence: {
          livenessRecorded: Boolean(decision.liveness_checks?.length),
          registrySourceRecorded: Boolean(source),
          bvnRegistryNamed: isBvnSource,
          ninRegistryNamed: isNinSource,
          bvnIdentifierNamed: identifierLabels.some((label) => label === "BVN" || label === "BANK VERIFICATION NUMBER"),
          ninIdentifierNamed: identifierLabels.some((label) => label === "NIN" || label === "NATIONAL IDENTIFICATION NUMBER"),
        },
      } : {}),
    });
  });

  router.post("/email", async (_req, res) => {
    const { BREVO_API_KEY: key, BREVO_SENDER_EMAIL: sender, SANDBOX_TEST_INBOX: recipient } = env;
    if (!key || !sender || !recipient) {
      res.status(503).json({ error: "Configure the Brevo sender and test inbox." });
      return;
    }
    await callProvider("https://api.brevo.com/v3/smtp/email", { "api-key": key },
      z.object({ messageId: z.string() }), {
        sender: { name: "PaySplit sandbox", email: sender },
        to: [{ email: recipient }], subject: "PaySplit sandbox test",
        textContent: "This message confirms that PaySplit can send a test notification.",
      });
    res.status(202).json({ status: "accepted by Brevo" });
  });
}
