import { createHmac, randomUUID } from "node:crypto";
import { authHeaders } from "@paysplit/contracts";
import { onboardingPaths, onboardingView } from "@paysplit/contracts/onboarding";
import { PrismaPg } from "@prisma/adapter-pg";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { verificationFixture } from "../../../test/verification-fixture.ts";
import { createApp } from "../../app.ts";
import { validateDatabaseTarget } from "../../database-config.ts";
import { PrismaClient } from "../../generated/prisma/client.ts";
import { createAuthService } from "../auth/auth.service.ts";
import type { AuthProvider } from "../auth/auth.types.ts";
import { createSessionRepository } from "../auth/session.repository.ts";
import { createSessionService } from "../auth/session.service.ts";
import { onboardingRepository } from "./onboarding.repository.ts";
import { createOnboardingService } from "./onboarding.service.ts";

const database = process.env.DATABASE_URL;
if (!database || process.env.PAY_SPLIT_DATABASE_TARGET !== "test") throw Error("Use the isolated paysplit_test environment");
validateDatabaseTarget(database, "test");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: database, max: 3 }) });
const bff = "test-only-onboarding-bff";
const cron = "test-only-onboarding-cron";
const secret = "test-only-didit-webhook";
const workflows = { NG: randomUUID(), AR: randomUUID(), US: randomUUID() };
const fail = async () => { throw Error("Unexpected fixture authentication call"); };
const authProvider: AuthProvider = {
  register: fail, resend: fail, confirm: fail, signIn: fail, requestRecovery: fail, verifyRecovery: fail, verifyPassword: fail,
};
const authRepository = createSessionRepository(db);
const auth = createAuthService({ provider: authProvider, repository: authRepository, limit: async () => {} });
const sessions = createSessionService(authRepository);
const fixture = verificationFixture();
let clock: Date;
const service = createOnboardingService({
  repository: onboardingRepository(db), provider: fixture.provider, workflows, nigeriaPayments: true, clock: () => clock,
});
const app = createApp(db, { auth, onboarding: service, bffToken: bff, cronToken: cron, diditWebhookSecret: secret });

let credential: string;
async function newCustomer() {
  const customer = await db.customer.create({
    data: { supabaseUserId: randomUUID(), email: `m3-${randomUUID()}@example.test` },
  });
  return (await sessions.issue(customer.id, 0)).credential;
}

function authorized(method: "get" | "put" | "post", path: string, actor = credential) {
  return request(app)[method](path).set("Authorization", `Bearer ${bff}`).set(authHeaders.session, actor);
}

async function profile(country = "NG", phone = "08023456789", actor = credential) {
  const response = await authorized("put", onboardingPaths.profile, actor).send({ country, phone }).expect(200);
  return onboardingView.parse(response.body);
}

async function start() {
  const response = await authorized("post", onboardingPaths.start).expect(200);
  const id = new URL(response.body.url).pathname.split("/").pop() ?? "";
  const providerSession = fixture.sessions.get(id);
  if (!providerSession) throw Error("Missing fixture session");
  return providerSession;
}

async function read(actor = credential) {
  return onboardingView.parse((await authorized("get", onboardingPaths.overview, actor).expect(200)).body);
}

function webhook(sessionId: string, id = randomUUID(), overrides: Record<string, unknown> = {}) {
  const timestamp = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({ session_id: sessionId, event_id: id, webhook_type: "status.updated",
    timestamp, environment: "sandbox", ...overrides });
  const signature = createHmac("sha256", secret).update(body).digest("hex");
  return request(app).post("/webhooks/didit").type("json")
    .set("x-timestamp", String(timestamp)).set("x-signature", signature).send(body);
}

async function runCron() {
  return request(app).post("/internal/cron").set("Authorization", `Bearer ${cron}`).expect(200);
}

beforeEach(async () => {
  credential = await newCustomer();
  clock = new Date();
});
afterAll(() => db.$disconnect());

describe("Module 3 onboarding on PostgreSQL", () => {
  it("requires both credentials, validates country-specific numbers and isolates profiles", async () => {
    const second = await newCustomer();
    await request(app).get(onboardingPaths.overview).set(authHeaders.session, credential).expect(401);
    await request(app).get(onboardingPaths.overview).set("Authorization", `Bearer ${bff}`).expect(401);
    await authorized("put", onboardingPaths.profile).send({ country: "GB", phone: "08023456789" }).expect(422);
    await authorized("put", onboardingPaths.profile).send({ country: "NG", phone: "+12025550173" }).expect(422);
    await authorized("put", onboardingPaths.profile).send({ country: "NG", phone: "08023456789", customerId: randomUUID() }).expect(422);
    expect((await profile()).profile.phone).toBe("+2348023456789");
    expect((await read(second)).profile).toEqual({ country: null, phone: null });
    await auth.signOut(credential);
    await authorized("post", onboardingPaths.start).expect(401);
  });

  it("opens one attempt under concurrent requests, resumes it and grants only approved local capabilities", async () => {
    await profile();
    const simultaneous = await Promise.all([
      authorized("post", onboardingPaths.start), authorized("post", onboardingPaths.start),
    ]);
    expect(simultaneous.map((response) => response.status)).toContain(200);
    expect(simultaneous.every((response) => [200, 409].includes(response.status))).toBe(true);
    const attempt = await start();
    const second = await start();
    expect(second.sessionId).toBe(attempt.sessionId);
    attempt.status = "in review";
    clock = new Date(clock.getTime() + 5000);
    await authorized("post", onboardingPaths.refresh).expect(200);
    expect((await read()).verification.status).toBe("pending_review");
    expect((await read()).capabilities.disburse).toBe(false);
    await authorized("post", onboardingPaths.start).expect(409);
    attempt.status = "approved";
    attempt.approvedMethod = "nigerian_lookup";
    await webhook(attempt.sessionId).expect(200);
    await runCron();
    expect((await read()).capabilities).toMatchObject({ disburse: true, provisionSalaryAccount: true, returnWalletFunds: false });
  });

  it("locks the country and closes onboarding after approval while revocation still removes capability", async () => {
    await profile();
    const attempt = await start();
    attempt.status = "approved";
    attempt.approvedMethod = "nin";
    const receipt = randomUUID();
    await webhook(attempt.sessionId, receipt).expect(200);
    expect((await runCron()).body.verificationChecks).toBe(1);
    expect((await read()).verification).toMatchObject({ completed: true, nextAction: "none" });
    await authorized("put", onboardingPaths.profile).send({ country: "US", phone: "2025550173" }).expect(422);
    expect((await profile("NG", "08023456780")).profile).toEqual({ country: "NG", phone: "+2348023456780" });
    await webhook(attempt.sessionId, receipt).expect(200);
    expect((await runCron()).body.verificationChecks).toBe(0);
    attempt.status = "declined";
    await webhook(attempt.sessionId).expect(200);
    expect((await read()).capabilities.disburse).toBe(false);
    await runCron();
    expect((await read()).verification.status).toBe("reverification_required");
    await webhook(attempt.sessionId, randomUUID(), { status: "Approved" }).expect(200);
    await runCron();
    expect((await read()).verification.status).toBe("reverification_required");
    expect((await read()).capabilities.disburse).toBe(false);
    expect((await read()).verification).toMatchObject({ completed: true, nextAction: "none" });
    await authorized("post", onboardingPaths.start).expect(409);
    await authorized("put", onboardingPaths.profile).send({ country: "US", phone: "2025550173" }).expect(422);
  });

  it("fails closed on invalid webhooks, mismatched decisions and verified markets without payment support", async () => {
    await profile();
    const attempt = await start();
    const timestamp = String(Math.floor(Date.now() / 1000));
    await request(app).post("/webhooks/didit").type("json").set("x-timestamp", timestamp)
      .set("x-signature", "invalid").send("{}").expect(401);
    await webhook(attempt.sessionId, randomUUID(), { timestamp: Number(timestamp) - 301 }).expect(401);
    attempt.status = "approved";
    attempt.approvedMethod = "bvn";
    attempt.vendorReference = randomUUID();
    await webhook(attempt.sessionId).expect(200);
    await runCron();
    expect((await read()).verification.checking).toBe(true);
    expect((await read()).capabilities.disburse).toBe(false);
    expect((await profile("US", "2025550173")).verification.status).toBe("not_started");
    await webhook(attempt.sessionId).expect(200);
    expect((await runCron()).body.verificationChecks).toBe(0);
    const american = await start();
    american.status = "approved";
    american.approvedMethod = "document";
    await webhook(american.sessionId).expect(200);
    await runCron();
    expect((await read()).verification.status).toBe("approved");
    expect((await read()).capabilities.disburse).toBe(false);
  });
});

it("expires a missed approval refresh at 24 hours and reads a revocation without a callback", async () => {
  await profile();
  const attempt = await start();
  attempt.status = "approved";
  attempt.approvedMethod = "nin";
  await webhook(attempt.sessionId).expect(200);
  await runCron();
  const approvedAt = clock.getTime();
  fixture.sessions.delete(attempt.sessionId);
  clock = new Date(approvedAt + 23 * 3_600_000);
  await runCron();
  clock = new Date(approvedAt + 24 * 3_600_000 - 1);
  expect((await read()).capabilities.disburse).toBe(true);
  clock = new Date(clock.getTime() + 1);
  expect((await read()).capabilities.disburse).toBe(false);
  expect((await read()).verification.checking).toBe(true);
  attempt.status = "declined";
  fixture.sessions.set(attempt.sessionId, attempt);
  await runCron();
  expect((await read()).verification.status).toBe("reverification_required");
});

it("discards an approval read before a newer signed change and verifies the original session again", async () => {
  await profile();
  const attempt = await start();
  attempt.status = "approved";
  attempt.approvedMethod = "nin";
  await webhook(attempt.sessionId).expect(200);
  await runCron();
  clock = new Date(clock.getTime() + 23 * 3_600_000);
  const readback = vi.spyOn(fixture.provider, "decision");
  try {
    readback.mockImplementation(async sessionId => {
      const current = fixture.sessions.get(sessionId);
      if (!current) throw Error("Unknown test session");
      if (sessionId !== attempt.sessionId || attempt.status === "declined") return { ...current };
      const older = { ...attempt };
      attempt.status = "declined";
      await webhook(attempt.sessionId).expect(200);
      return older;
    });
    await runCron();
    expect((await read()).capabilities.disburse).toBe(false);
    await runCron();
    expect((await read()).verification.status).toBe("reverification_required");
  } finally {
    readback.mockRestore();
  }
});
