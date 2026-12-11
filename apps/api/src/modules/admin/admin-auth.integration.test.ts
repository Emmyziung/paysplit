import { createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";
import { authHeaders, authPaths } from "@paysplit/contracts";
import { adminPaths, adminSessionHeader } from "@paysplit/contracts/admin";
import { PrismaPg } from "@prisma/adapter-pg";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../../app.ts";
import { sandboxDatabaseUrl, validateDatabaseTarget } from "../../database-config.ts";
import { PrismaClient } from "../../generated/prisma/client.ts";
import type { AdminAuthProvider } from "../../infrastructure/auth/supabase-admin-auth.ts";
import { demoBankPayer, paystackSalary } from "../../infrastructure/payments/paystack-salary.ts";
import { AuthError } from "../auth/auth.errors.ts";
import { createAuthService } from "../auth/auth.service.ts";
import { createSessionRepository } from "../auth/session.repository.ts";
import { createSessionService } from "../auth/session.service.ts";
import { recipientEncryption } from "../destinations/recipient-encryption.ts";
import { approvalLifetimeMs } from "../onboarding/onboarding.domain.ts";
import { salaryDeposits } from "../salary/salary-deposits.service.ts";
import { salaryPayerMatcher } from "../salary/salary-payer.ts";
import { salaryEncryptionScope, salaryRepository } from "../salary/salary.repository.ts";
import { createSplitExecution } from "../split-execution/split-execution.service.ts";
import { createAdminAuth } from "./admin-auth.service.ts";
import { createAdminRouter } from "./admin.routes.ts";
import { createAdminService } from "./admin.service.ts";

function database(raw: string | undefined) {
  if (!raw || process.env.PAY_SPLIT_DATABASE_TARGET !== "test") throw Error("Use the dedicated test database");
  validateDatabaseTarget(raw, "test");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: sandboxDatabaseUrl(raw, "node-postgres"), max: 3 }) });
}

const db = database(process.env.DATABASE_URL);
const owner = database(process.env.MIGRATION_DATABASE_URL);
const goodCode = "012345";
const original = "AdminFixture1!";
const newPassword = "AdminFixture2!";

async function fixture(canPayIn = false) {
  const identity = { supabaseUserId: randomUUID(), email: `operator-${randomUUID()}@example.test`, firstName: "Sandbox", lastName: "Operator" };
  const admin = await owner.admin.create({ data: { ...identity, canPayIn } });
  const factorId = randomUUID();
  const bffToken = randomBytes(32).toString("hex");
  const recoveryLink = randomBytes(25).toString("base64url");
  const tokens = { access_token: "fixture-access-token", refresh_token: "fixture-refresh-token" };
  let factorEnrolled = false;
  let recoveryExpiresAt = 0;
  let currentPassword = original;
  let mails = 0;
  let now = Date.now();
  const clock = () => new Date(now);
  const provider: AdminAuthProvider = {
    async password(email, password) {
      if (email !== identity.email || password !== currentPassword) throw new AuthError("INVALID_CREDENTIALS");
      return { identity, tokens };
    },
    async factor() { return { id: factorId, secret: factorEnrolled ? null : "FIXTUREAUTHENTICATOR" }; },
    async verifyFactor(proof, id, code) {
      if (proof.access_token !== tokens.access_token || id !== factorId || code !== goodCode) throw new AuthError("INVALID_CREDENTIALS");
      factorEnrolled = true;
      return { identity, tokens };
    },
    async requestRecovery() {
      mails++;
      recoveryExpiresAt = now + 60_000;
    },
    async recovery(link) {
      if (link !== recoveryLink || now >= recoveryExpiresAt) throw new AuthError("INVALID_LINK");
      recoveryExpiresAt = 0;
      return { identity, tokens };
    },
    async updatePassword(_, password) { currentPassword = password; },
  };
  const unexpected = async () => { throw Error("Unexpected customer provider call"); };
  const customerAuth = createAuthService({ repository: createSessionRepository(db), limit: async () => {}, provider: {
    register: unexpected, resend: unexpected, confirm: unexpected, verifyRecovery: unexpected,
    verifyPassword: unexpected, requestRecovery: unexpected, signIn: async () => identity,
  } });
  const auth = createAdminAuth(db, provider, async () => {}, bffToken, clock);
  const eligibility = { workflows: { NG: randomUUID() }, nigeriaPayments: true };
  const secret = randomBytes(32).toString("base64url");
  const encryption = recipientEncryption(secret);
  const matcher = salaryPayerMatcher(secret);
  if (!encryption || !matcher) throw Error("Missing test provider bindings");
  const repository = salaryRepository(db, eligibility, encryption, matcher);
  const providerKey = `sk_test_fixture_${randomUUID()}`;
  const cronToken = randomBytes(32).toString("hex");
  const providerRecords = new Map<string, Record<string, unknown>>();
  const listedReferences = new Set<string>();
  const paystack = paystackSalary(providerKey, async input => {
    const path = new URL(String(input)).pathname;
    if (path === "/transaction") return Response.json({ status: true, data: [...listedReferences].map(ref => providerRecords.get(ref)) });
    const reference = path.split("/").at(-1) ?? "";
    const payment = providerRecords.get(reference);
    return payment ? Response.json({ status: true, data: payment }) : new Response(null, { status: 404 });
  });
  if (!paystack) throw Error("Missing test Paystack adapter");
  const adminService = createAdminService(db, auth, eligibility, encryption, true, clock);
  const api = request(createApp(db, { bffToken, cronToken, paystackKey: providerKey, auth: customerAuth,
    admin: createAdminRouter(db, auth, bffToken, adminService), salaryDeposits: salaryDeposits(db, repository, paystack),
    splitExecution: createSplitExecution(db, eligibility, customerAuth),
  }));
  function call(method: "get" | "post" | "put" | "delete", path: string, credential?: string) {
    const call = api[method](path).set("Authorization", `Bearer ${bffToken}`).set(authHeaders.clientIp, "192.0.2.45");
    return credential ? call.set(adminSessionHeader, credential) : call;
  }
  async function begin(password = original) {
    const result = await call("post", adminPaths.signIn).send({ email: identity.email, password }).expect(200);
    return result.body;
  }
  function mfa(challenge: string, code = goodCode) {
    return call("post", adminPaths.verifyMfa).send({ challenge, code });
  }
  async function signIn(password = original) {
    const { challenge } = await begin(password);
    return (await mfa(challenge).expect(200)).body.credential as string;
  }
  const customer = async (approved = true) => {
    const id = randomUUID();
    const email = `pay-in-${id}@example.test`;
    const accountNumber = "0000000049";
    const code = `CUS_${id.replaceAll("-", "")}`;
    await db.customer.create({ data: {
      id, supabaseUserId: randomUUID(), email, phone: "+2348023456789", country: "NG", firstName: "Pay-in", lastName: "Fixture",
      verificationAttempts: { create: { country: "NG", workflowId: eligibility.workflows.NG, reviewedAt: clock(),
        status: approved ? "approved" : "pending_review", method: "nin" } },
      salaryPreference: { create: { expectedAmountMinor: 100_000n, ...matcher(id, demoBankPayer) } },
      salaryAccount: { create: { providerEmail: email, providerCustomerCode: code, status: "active", providerAccountId: randomUUID(),
        bankName: "Test Bank", accountLast4: "0049", activatedAt: new Date(now - 60_000),
        accountDetails: encryption.encrypt(id, salaryEncryptionScope, { accountName: "Test Salary", accountNumber }) } },
    } });
    return { id, email, code, accountNumber };
  };
  function payment(target: Awaited<ReturnType<typeof customer>>, options?: {
    amount?: number; paidAt?: Date; attemptedAt?: Date; status?: string; receiver?: string; listed?: boolean;
  }) {
    const reference = randomUUID();
    const amount = options?.amount ?? 100_000;
    providerRecords.set(reference, { id: randomInt(2 ** 46), reference, status: options?.status ?? "success", amount, currency: "NGN", domain: "test",
      channel: "dedicated_nuban", paid_at: options?.status === "failed" ? null : (options?.paidAt ?? new Date()).toISOString(),
      created_at: options?.attemptedAt?.toISOString(), customer: { customer_code: target.code },
      authorization: { receiver_bank_account_number: options?.receiver ?? target.accountNumber } });
    if (options?.listed) listedReferences.add(reference);
    return { reference, amount };
  }
  const webhook = (data: ReturnType<typeof payment>, signature?: string) => {
    const body = JSON.stringify({ event: "charge.success", data: { ...data, domain: "test", channel: "dedicated_nuban" } });
    return api.post("/webhooks/paystack").type("json")
      .set("x-paystack-signature", signature ?? createHmac("sha512", providerKey).update(body).digest("hex")).send(body);
  };
  return { api, call, admin, identity, recoveryLink, begin, mfa, signIn, customer, payment, webhook,
    cron: () => api.post("/internal/cron").set("Authorization", `Bearer ${cronToken}`).send({}), get mails() { return mails; },
    clock, advance(ms: number) { now += ms; } };
}

afterAll(async () => { await Promise.all([db.$disconnect(), owner.$disconnect()]); });

describe("Module 8 admin access", () => {
  it("requires MFA before creating a session, rejects replay, and isolates admin from customer sign-in", async () => {
    const f = await fixture();
    await f.api.get(adminPaths.session).expect(401);
    const first = await f.begin();
    expect(first.enrollmentSecret).toBe("FIXTUREAUTHENTICATOR");
    expect(JSON.stringify(first)).not.toContain("fixture-access-token");
    await f.call("get", adminPaths.session, first.challenge).expect(401);
    expect((await f.mfa(first.challenge, "999999")).status).toBe(401);
    const success = await f.mfa(first.challenge);
    expect(success.status).toBe(200);
    const { credential } = success.body;
    expect(success.body.admin.permissions).toEqual(["admin:inspect"]);
    expect((await f.mfa(first.challenge)).status).toBe(401);
    await f.call("get", adminPaths.session, credential).expect(200);
    await f.call("post", authPaths.signIn).send({ email: f.identity.email, password: original }).expect(401);
    await f.call("post", authPaths.recoveryRequest).send({ email: f.identity.email }).expect(200);
    expect(await db.customer.count({ where: { supabaseUserId: f.admin.supabaseUserId } })).toBe(0);
    await f.call("delete", adminPaths.session, credential).expect(204);
    await f.call("get", adminPaths.session, credential).expect(401);
  });

  it("expires challenges and idle sessions, and rejects a session from an earlier permission version", async () => {
    const f = await fixture();
    const stale = await f.begin();
    f.advance(5 * 60_000);
    expect((await f.mfa(stale.challenge)).status).toBe(401);
    const credential = await f.signIn();
    f.advance(15 * 60_000);
    await f.call("get", adminPaths.session, credential).expect(401);
    const active = await f.signIn();
    await owner.admin.update({ where: { id: f.admin.id }, data: { credentialVersion: { increment: 1 } } });
    await f.call("get", adminPaths.session, active).expect(401);
  });

  it("audits profile changes and revokes concurrent sessions on single-use password recovery", async () => {
    const f = await fixture();
    const first = await f.signIn();
    const second = await f.signIn();
    await f.call("put", adminPaths.profile, first).send({ firstName: "Demo", lastName: "Operator", phone: "+2348023456789" }).expect(200);
    const profile = await f.call("get", adminPaths.session, second).expect(200);
    expect(profile.body.admin.firstName).toBe("Demo");
    await f.call("post", adminPaths.requestRecovery).send({ email: "unregistered@example.test" }).expect(200);
    await f.call("post", adminPaths.requestRecovery).send({ email: f.identity.email }).expect(200);
    expect(f.mails).toBe(1);
    const reset = { tokenHash: f.recoveryLink, password: newPassword, confirmPassword: newPassword, code: goodCode };
    await f.call("post", adminPaths.completeRecovery).send(reset).expect(204);
    await f.call("post", adminPaths.completeRecovery).send(reset).expect(422);
    await f.call("get", adminPaths.session, first).expect(401);
    await f.call("get", adminPaths.session, second).expect(401);
    await f.call("post", adminPaths.signIn).send({ email: f.identity.email, password: original }).expect(401);
    expect(await f.signIn(newPassword)).toHaveLength(43);
    expect(await owner.adminAudit.findMany({ where: { adminId: f.admin.id }, select: { action: true } })).toEqual(
      expect.arrayContaining([{ action: "profile_updated" }, { action: "password_replaced" }]),
    );
  });

  it("leaves the password and current session intact when the provider recovery link has expired", async () => {
    const f = await fixture();
    const credential = await f.signIn();
    await f.call("post", adminPaths.requestRecovery).send({ email: f.identity.email }).expect(200);
    f.advance(60_000);
    const recovery = await f.call("post", adminPaths.completeRecovery).send({
      tokenHash: f.recoveryLink, password: newPassword, confirmPassword: newPassword, code: goodCode,
    }).expect(422);
    expect(recovery.body.code).toBe("INVALID_LINK");
    await f.call("get", adminPaths.session, credential).expect(200);
    await f.call("post", adminPaths.signIn).send({ email: f.identity.email, password: newPassword }).expect(401);
    expect(await f.signIn()).toHaveLength(43);
    expect(await owner.adminAudit.count({ where: { adminId: f.admin.id, action: "password_replaced" } })).toBe(0);
  });
});

describe("Module 8 admin pay-in and receipt", () => {
  it("denies anonymous and inspection-only commands, and returns only masked inspection details", async () => {
    const f = await fixture();
    const customer = await f.customer();
    const credential = await f.signIn();
    const customerSession = await createSessionService(createSessionRepository(db)).issue(customer.id, 0);
    await f.call("get", adminPaths.overview).expect(401);
    await f.call("get", adminPaths.overview, customerSession.credential).expect(401);
    await f.call("get", authPaths.session).set(authHeaders.session, credential).expect(401);
    await f.call("post", adminPaths.review, credential).send({ customerId: customer.id, amountMinor: "100000" }).expect(403);
    const detail = await f.call("get", adminPaths.customer.replace("{id}", customer.id), credential).expect(200);
    expect(detail.body.account).toEqual({ bankName: "Test Bank", last4: "0049" });
    expect(JSON.stringify(detail.body)).not.toContain(customer.accountNumber);
    const list = await f.call("get", `${adminPaths.customers}?search=${encodeURIComponent(customer.email)}`, credential).expect(200);
    expect(list.body.items).toEqual([expect.objectContaining({ id: customer.id, payInEligibility: "eligible" })]);
  });

  it("rejects revoked verification after review and enforces one pending request across operators", async () => {
    const f = await fixture(true);
    const target = await f.customer();
    const credential = await f.signIn();
    const input = { customerId: target.id, amountMinor: "100000" };
    const review = async (token: string) => (await f.call("post", adminPaths.review, token).send(input).expect(201)).body.id as string;
    const confirm = (token: string, reviewId: string) => f.call("post", adminPaths.confirm, token).send({ reviewId, password: original, code: goodCode });
    const first = await review(credential);
    await db.verificationAttempt.updateMany({ where: { customerId: target.id }, data: { status: "rejected" } });
    await confirm(credential, first).expect(403);
    await db.verificationAttempt.updateMany({ where: { customerId: target.id }, data: { status: "approved" } });
    const secondCredential = await f.signIn();
    const [second, third] = await Promise.all([review(credential), review(secondCredential)]);
    const results = await Promise.all([confirm(credential, second), confirm(secondCredential, third)]);
    expect(results.map(result => result.status).sort()).toEqual([200, 409]);
    expect(await db.adminPayIn.count({ where: { customerId: target.id } })).toBe(1);
  });

  it("rejects incorrect step-up MFA and an approval that expires during pay-in review", async () => {
    const f = await fixture(true);
    const target = await f.customer();
    const credential = await f.signIn();
    const input = { customerId: target.id, amountMinor: "100000" };
    await db.verificationAttempt.updateMany({ where: { customerId: target.id },
      data: { reviewedAt: new Date(f.clock().getTime() - approvalLifetimeMs + 1) } });
    const review = await f.call("post", adminPaths.review, credential).send(input).expect(201);
    const confirmation = { reviewId: review.body.id, password: original };
    await f.call("post", adminPaths.confirm, credential).send({ ...confirmation, code: "999999" }).expect(401);

    f.advance(1);
    const detail = await f.call("get", adminPaths.customer.replace("{id}", target.id), credential).expect(200);
    expect(detail.body).toMatchObject({ verification: "checking", payInEligibility: "verification_pending" });
    await f.call("post", adminPaths.confirm, credential).send({ ...confirmation, code: goodCode }).expect(403);
    await f.call("post", adminPaths.review, credential).send(input).expect(403);
    expect(await db.adminPayIn.count({ where: { customerId: target.id } })).toBe(0);
  });

  it("automatically matches the verified receipt after the operator leaves and preserves the original match on replay", async () => {
    const f = await fixture(true);
    const customer = await f.customer();
    const credential = await f.signIn();
    const reviews = await f.call("post", adminPaths.review, credential).send({ customerId: customer.id, amountMinor: "100000" }).expect(201);
    const body = { reviewId: reviews.body.id, password: original, code: goodCode };
    const result = await f.call("post", adminPaths.confirm, credential).send(body).expect(200);
    const { runId, session } = result.body;
    expect(result.body.account.accountNumber).toBe(customer.accountNumber);
    await f.call("get", adminPaths.session, credential).expect(401);
    const path = adminPaths.run.replace("{id}", runId);
    expect((await f.call("get", path, session.credential).expect(200)).body).toMatchObject({ status: "pending", receipt: null });
    expect((await f.call("post", adminPaths.confirm, session.credential).send(body).expect(200)).body.runId).toBe(runId);
    const older = f.payment(customer, { paidAt: new Date(Date.now() - 30_000) });
    const wrongAmount = f.payment(customer, { amount: 99_900 });
    const failed = f.payment(customer, { status: "failed" });
    await f.webhook(older).expect(200);
    await f.webhook(wrongAmount).expect(200);
    await f.webhook(failed).expect(200);
    await f.cron().expect(200);
    expect((await f.call("get", path, session.credential).expect(200)).body).toMatchObject({ status: "pending", receipt: null });
    expect(await db.salaryReceipt.count({ where: { reference: failed.reference } })).toBe(0);
    const payment = f.payment(customer);
    await f.webhook(payment, "wrong").expect(401);
    await f.webhook(payment).expect(200);
    await f.webhook(payment).expect(200);
    await f.cron().expect(200);
    const confirmed = await f.call("get", path, session.credential).expect(200);
    expect(confirmed.body).toMatchObject({ status: "confirmed", receipt: { providerReference: payment.reference, amountMinor: "100000" } });
    expect(await db.salaryReceipt.count({ where: { reference: payment.reference, journal: { isNot: null } } })).toBe(1);
    expect(await owner.adminAudit.count({ where: { targetId: runId, action: "pay_in_attributed" } })).toBe(1);
    expect(await db.adminPayIn.count({ where: { customerId: customer.id } })).toBe(1);
  });

  it("records a matched Paystack failure in admin history only and ignores incomplete or unrelated evidence", async () => {
    const f = await fixture(true);
    const customer = await f.customer();
    const credential = await f.signIn();
    const review = async (token: string) => f.call("post", adminPaths.review, token)
      .send({ customerId: customer.id, amountMinor: "100000" }).expect(201);
    const initialReview = await review(credential);
    const { body: { runId, session } } = await f.call("post", adminPaths.confirm, credential)
      .send({ reviewId: initialReview.body.id, password: original, code: goodCode }).expect(200);
    const path = adminPaths.run.replace("{id}", runId);
    f.payment(customer, { status: "failed", listed: true });
    f.payment(customer, { status: "failed", attemptedAt: new Date(Date.now() - 30_000), listed: true });
    f.payment(customer, { status: "failed", attemptedAt: new Date(), amount: 99_900, listed: true });
    f.payment(customer, { status: "failed", attemptedAt: new Date(), receiver: "0000000050", listed: true });
    await db.salaryScan.update({ where: { id: 1 }, data: { dueAt: new Date(0), windowEnd: null, page: 1 } });
    await f.cron().expect(200);
    expect((await f.call("get", path, session.credential).expect(200)).body).toMatchObject({ status: "pending", receipt: null });

    const failed = f.payment(customer, { status: "failed", attemptedAt: new Date(), listed: true });
    await db.salaryScan.update({ where: { id: 1 }, data: { dueAt: new Date(0) } });
    await f.cron().expect(200);
    expect((await f.call("get", path, session.credential).expect(200)).body).toMatchObject({
      status: "failed", receipt: null, failureReason: "Paystack confirmed that the test transfer failed.",
    });
    await review(session.credential);
    await db.salaryScan.update({ where: { id: 1 }, data: { dueAt: new Date(0) } });
    await f.cron().expect(200);
    expect(await db.salaryReceipt.count({ where: { customerId: customer.id } })).toBe(0);
    expect(await db.ledgerJournal.count({ where: { customerId: customer.id } })).toBe(0);
    expect(await db.salaryCycle.count({ where: { customerId: customer.id } })).toBe(0);
    expect(await owner.adminAudit.findMany({ where: { targetId: runId, action: "pay_in_failed" },
      select: { adminId: true, requestId: true, outcome: true } })).toEqual([
      { adminId: f.admin.id, requestId: failed.reference, outcome: "failed" },
    ]);
  });
});
