import { randomUUID } from "node:crypto";
import { authHeaders, authPaths, issuedSession, problemDetails } from "@paysplit/contracts";
import { customerClosurePath } from "@paysplit/contracts/customer-settings";
import { PrismaPg } from "@prisma/adapter-pg";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.ts";
import { validateDatabaseTarget } from "../../database-config.ts";
import { PrismaClient } from "../../generated/prisma/client.ts";
import { createCustomerClosure } from "../customer-settings/closure.service.ts";
import { AuthError } from "./auth.errors.ts";
import { createAuthService } from "./auth.service.ts";
import type { AuthProvider, VerifiedIdentity } from "./auth.types.ts";
import { createAuthRateLimit } from "./rate-limit.ts";
import { createSessionRepository } from "./session.repository.ts";

const { DATABASE_URL: dbUrl, PAY_SPLIT_DATABASE_TARGET: target } = process.env;
if (!dbUrl || target !== "test") throw new Error("Load the dedicated paysplit_test environment.");
validateDatabaseTarget(dbUrl, target);
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl, max: 3 }) });
const bffToken = "test-suite-only-token-do-not-use-in-hosting";
const ip = () => `2001:db8::${randomUUID().slice(0, 4)}:${randomUUID().slice(0, 4)}`;
const validProof = "a".repeat(40);
const password = "Synthetic1!";
const resetPassword = "Renewed2!";
let email: string;
let clockMs: number;
let identity: VerifiedIdentity;
let verified: boolean;
let activePassword: string;
let proofs: Set<string>;
let onPasswordCheck: () => Promise<void>;

const provider: AuthProvider = {
  register: async () => {},
  resend: async () => {},
  requestRecovery: async () => {},
  async confirm(proof) {
    if (proof !== validProof || !proofs.delete("confirmation")) throw new AuthError("INVALID_LINK");
    verified = true;
    return identity;
  },
  async signIn(input, supplied) {
    if (!verified || input !== email || supplied !== activePassword) throw new AuthError("INVALID_CREDENTIALS");
    await onPasswordCheck();
    return identity;
  },
  async verifyRecovery(proof) {
    if (proof !== validProof || !proofs.delete("recovery")) throw new AuthError("INVALID_LINK");
    return { identity, updatePassword: async (next) => { activePassword = next; } };
  },
  async verifyPassword(input, supplied) {
    const verifiedIdentity = await this.signIn(input, supplied);
    return { identity: verifiedIdentity, updatePassword: async (next) => { activePassword = next; } };
  },
};
const clock = () => new Date(clockMs);
const auth = createAuthService({
  provider, repository: createSessionRepository(db), limit: createAuthRateLimit(db, bffToken, clock), clock,
});
const api = request(createApp(db, { bffToken, auth, customerClosure: createCustomerClosure(db, auth) }));
const command = (path: string, client = ip()) => api.post(path)
  .set("Authorization", `Bearer ${bffToken}`).set(authHeaders.clientIp, client);
const read = (credential: string) => api.get(authPaths.session)
  .set("Authorization", `Bearer ${bffToken}`).set(authHeaders.session, credential);
const login = (supplied = password) => command(authPaths.signIn).send({ email, password: supplied });
const recover = () => command(authPaths.recoveryComplete)
  .send({ tokenHash: validProof, password: resetPassword, confirmPassword: resetPassword });

beforeEach(() => {
  email = `integration-${randomUUID()}@example.test`;
  identity = { supabaseUserId: randomUUID(), email, firstName: "Demo", lastName: "Customer" };
  clockMs = Date.now();
  verified = true;
  activePassword = password;
  proofs = new Set(["recovery", "confirmation"]);
  onPasswordCheck = async () => {};
});
afterAll(() => db.$disconnect());

describe("customer auth with isolated PostgreSQL and a controlled AuthProvider", () => {
  it("closes an account with no salary account and prevents its sessions and recovery from reopening it", async () => {
    const first = issuedSession.parse((await login().expect(200)).body);
    const second = issuedSession.parse((await login().expect(200)).body);
    const close = (supplied: string) => command(customerClosurePath)
      .set(authHeaders.session, first.credential).send({ currentPassword: supplied });
    await api.get(customerClosurePath).expect(401);
    await api.get(customerClosurePath).set("Authorization", `Bearer ${bffToken}`)
      .set(authHeaders.session, first.credential).expect(200, { status: "ready" });
    await close("Wrong1!").expect(401);
    await read(second.credential).expect(200);
    await close(password).expect(200, { status: "closed" });
    await read(first.credential).expect(401);
    await read(second.credential).expect(401);
    await login().expect(401);
    await recover().expect(503);
    expect(activePassword).toBe(password);
    const retained = await db.customer.findUniqueOrThrow({ where: { id: first.customer.id }, select: { disabledAt: true } });
    expect(retained.disabledAt).toBeInstanceOf(Date);
  });

  it("requires the BFF and verifies email before issuing protected access", async () => {
    verified = false;
    await api.post(authPaths.register).send({}).expect(401);
    await login().expect(401);
    await command(authPaths.register).send({ firstName: "Demo", lastName: "Customer", email, password, confirmPassword: password }).expect(200);
    await command(authPaths.confirm).send({ tokenHash: validProof }).expect(204);
    const reused = await command(authPaths.confirm).send({ tokenHash: validProof }).expect(422);
    expect(problemDetails.parse(reused.body).code).toBe("INVALID_LINK");
    const session = issuedSession.parse((await login().expect(200)).body);
    await api.get(authPaths.session).set(authHeaders.session, session.credential).expect(401);
    await read(session.credential).expect(200);
  });

  it("revokes the rotated and signed-out tokens and enforces the idle limit", async () => {
    const first = issuedSession.parse((await login().expect(200)).body);
    const rotated = issuedSession.parse((await login().set(authHeaders.session, first.credential).expect(200)).body);
    await read(first.credential).expect(401);
    await api.delete(authPaths.session).set("Authorization", `Bearer ${bffToken}`)
      .set(authHeaders.session, rotated.credential).expect(204);
    await read(rotated.credential).expect(401);
    const fresh = issuedSession.parse((await login().expect(200)).body);
    clockMs += 30 * 60_000;
    await read(fresh.credential).expect(401);
  });

  it("requires the current password and rotates all prior sessions after a password change", async () => {
    const first = issuedSession.parse((await login().expect(200)).body);
    const second = issuedSession.parse((await login().expect(200)).body);
    const change = (currentPassword: string) => command(authPaths.changePassword)
      .set(authHeaders.session, first.credential).send({ currentPassword, password: resetPassword });
    await command(authPaths.changePassword).send({ currentPassword: password, password: resetPassword }).expect(401);
    await change("Wrong1!").expect(401);
    await read(first.credential).expect(200);
    const updated = issuedSession.parse((await change(password).expect(200)).body);
    await read(first.credential).expect(401);
    await read(second.credential).expect(401);
    await read(updated.credential).expect(200);
    await login().expect(401);
    await login(resetPassword).expect(200);
  });

  it("switches accounts without retaining the prior customer's session", async () => {
    const before = issuedSession.parse((await login().expect(200)).body);
    email = `integration-switch-${randomUUID()}@example.test`;
    identity = { ...identity, email, supabaseUserId: randomUUID(), firstName: "Second customer" };

    const after = issuedSession.parse((await login().set(authHeaders.session, before.credential).expect(200)).body);
    expect(after.customer.id).not.toBe(before.customer.id);
    expect(after.customer.firstName).toBe("Second customer");
    await read(before.credential).expect(401);
    const current = await read(after.credential).expect(200);
    expect(current.body.customer).toEqual(after.customer);
  });

  it("enforces absolute expiry after continued activity", async () => {
    const session = issuedSession.parse((await login().expect(200)).body);
    for (let i = 0; i < 36; i++) {
      clockMs += 20 * 60_000;
      await read(session.credential).expect(i === 35 ? 401 : 200);
    }
  });

  it("revokes every prior session and rejects old-password login during recovery", async () => {
    const first = issuedSession.parse((await login().expect(200)).body);
    const second = issuedSession.parse((await login().expect(200)).body);
    const entered = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    onPasswordCheck = async () => { entered.resolve(); await resume.promise; };
    const stale = login().expect(401).then((response) => response);
    await entered.promise;
    try {
      await recover().expect(204);
      await recover().expect(422);
      await read(first.credential).expect(401);
      await read(second.credential).expect(401);
    } finally {
      resume.resolve();
    }
    await stale;
    await login().expect(401);
    await login(resetPassword).expect(200);
  });

  it("applies a durable cooldown with safe problem responses", async () => {
    await command(authPaths.recoveryRequest).send({ email }).expect(200);
    const limited = await command(authPaths.recoveryRequest).send({ email }).expect(429).expect("Retry-After", "60");
    expect(problemDetails.parse(limited.body).code).toBe("RATE_LIMITED");
    clockMs += 60_000;
    await command(authPaths.recoveryRequest).send({ email }).expect(200);
  });
});
