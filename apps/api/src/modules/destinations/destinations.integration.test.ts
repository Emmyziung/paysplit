import { randomUUID } from "node:crypto";
import { authHeaders } from "@paysplit/contracts";
import { destinationPaths, destinationView } from "@paysplit/contracts/destinations";
import { PrismaPg } from "@prisma/adapter-pg";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { configurationFixture, fixturePassword } from "../../../test/configuration-fixture.ts";
import { createApp } from "../../app.ts";
import { validateDatabaseTarget } from "../../database-config.ts";
import { PrismaClient } from "../../generated/prisma/client.ts";
import { createAuthService } from "../auth/auth.service.ts";
import type { AuthProvider } from "../auth/auth.types.ts";
import { createSessionRepository } from "../auth/session.repository.ts";
import { createSessionService, sessionDigest } from "../auth/session.service.ts";
import { destinationsRepository } from "./destinations.repository.ts";
import { createDestinationsService } from "./destinations.service.ts";

const database = process.env.DATABASE_URL;
if (!database || process.env.PAY_SPLIT_DATABASE_TARGET !== "test") throw Error("Use the isolated paysplit_test environment");
validateDatabaseTarget(database, "test");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: database, max: 3 }) });
const bffToken = "test-only-destinations-bff";
const fail = async () => { throw Error("Unexpected fixture authentication call"); };
const provider: AuthProvider = {
  register: fail, resend: fail, confirm: fail, signIn: fail, requestRecovery: fail, verifyRecovery: fail, verifyPassword: fail,
};
const accounts = createSessionRepository(db);
const auth = createAuthService({ provider, repository: accounts, limit: async () => {} });
const sessions = createSessionService(accounts);
const app = createApp(db, { auth, bffToken, destinations: createDestinationsService(destinationsRepository(db)) });
const path = destinationPaths.collection;
const wallet = { kind: "wallet", name: "Rainy day", category: "Emergency", targetMinor: "1000000" } as const;

async function customer() {
  const row = await db.customer.create({
    data: { supabaseUserId: randomUUID(), email: `m4-${randomUUID()}@example.test` },
  });
  return { id: row.id, credential: (await sessions.issue(row.id, 0)).credential };
}

function authorized(method: "get" | "put" | "post", url: string, credential: string) {
  return request(app)[method](url).set("Authorization", `Bearer ${bffToken}`).set(authHeaders.session, credential);
}

async function save(credential: string) {
  const saved = await authorized("post", path, credential).send(wallet).expect(201);
  const view = destinationView.parse(saved.body);
  expect(saved.get("Location")).toBe(`${path}/${view.id}`);
  return view;
}

afterAll(() => db.$disconnect());

describe("Wallet endpoints on PostgreSQL", () => {
  it("allows a pre-KYC customer to save, list and remove the target without affecting other Wallet data", async () => {
    const { credential } = await customer();
    const view = await save(credential);
    expect(view).toMatchObject({ name: wallet.name, balanceMinor: "0", targetMinor: wallet.targetMinor, linkedRule: null });
    expect((await authorized("get", path, credential).expect(200)).body.items).toEqual([view]);
    const payload = { ...wallet, revision: view.revision, targetMinor: null, description: null };
    const edit = await authorized("put", `${path}/${view.id}`, credential).send(payload).expect(200);
    expect(edit.body).toMatchObject({ id: view.id, targetMinor: null, balanceMinor: "0", revision: 2 });
    await authorized("put", `${path}/${view.id}`, credential).send(payload).expect(409);
    expect((await authorized("get", `${path}/${view.id}`, credential).expect(200)).body).toEqual(edit.body);
  });

  it("rejects missing credentials, invalid fields and cross-customer reads and writes", async () => {
    const owner = await customer();
    const outsider = await customer();
    await request(app).get(path).set(authHeaders.session, owner.credential).expect(401);
    await request(app).get(path).set("Authorization", `Bearer ${bffToken}`).expect(401);
    await authorized("post", path, owner.credential).send({ ...wallet, targetMinor: "0" }).expect(422);
    const view = await save(owner.credential);
    expect((await authorized("get", path, outsider.credential).expect(200)).body.items).toEqual([]);
    await authorized("get", `${path}/${view.id}`, outsider.credential).expect(404);
    await authorized("put", `${path}/${view.id}`, outsider.credential)
      .send({ ...wallet, revision: 1, description: null }).expect(404);
    await authorized("post", `${path}/${view.id}/archive`, outsider.credential)
      .send({ revision: 1, linkedRule: null }).expect(404);
    await sessions.revoke(owner.credential);
    await authorized("get", `${path}/${view.id}`, owner.credential).expect(401);
  });

  it("requires acknowledgement of the current rule and archives both records together", async () => {
    const owner = await customer();
    const view = await save(owner.credential);
    const rule = await db.splitRule.create({ data: {
      customerId: owner.id, destinationId: view.id, name: "Reserve", status: "draft", fixedMinor: 1000n, priority: 1,
    } });
    const edited = await authorized("put", `${path}/${view.id}`, owner.credential)
      .send({ ...wallet, revision: 1, description: null, targetMinor: null }).expect(200);
    expect(edited.body.linkedRule).toMatchObject({ id: rule.id, status: "draft", revision: 1 });
    const archive = () => authorized("post", `${path}/${view.id}/archive`, owner.credential);
    await archive().send({ revision: edited.body.revision, linkedRule: null }).expect(409);
    expect((await db.splitRule.findUniqueOrThrow({ where: { id: rule.id } })).status).toBe("draft");
    await archive().send({ revision: edited.body.revision, linkedRule: { id: rule.id, revision: 1 } }).expect(204);
    expect((await db.splitRule.findUniqueOrThrow({ where: { id: rule.id } })).status).toBe("archived");
    await authorized("get", `${path}/${view.id}`, owner.credential).expect(404);
  });
});

describe("Beneficiary lookup and bank review", () => {
  const fixture = configurationFixture();
  afterAll(() => fixture.db.$disconnect());

  it("binds a single successful lookup to its session and exposes only the masked account", async () => {
    const { credential, id } = await fixture.customer();
    const other = await fixture.customer();
    const secondSession = await fixture.sessions.issue(id, 0);
    const look = await fixture.lookup(credential);
    expect(look).toMatchObject({ accountName: "Sandbox Recipient", maskedAccountNumber: "******0042" });
    const payload = { kind: "beneficiary", name: "Rent", category: "Rent", lookupId: look.lookupId };
    await fixture.call("post", path, other.credential).send(payload).expect(409);
    await fixture.call("post", path, secondSession.credential).send(payload).expect(409);
    const added = await fixture.call("post", path, credential).send(payload).expect(201);
    expect(JSON.stringify(added.body)).not.toContain("0001000042");
    const atRest = await fixture.db.recipientRevision.findFirstOrThrow({ where: { destinationId: added.body.id } });
    expect(atRest.encryptedAccount).not.toContain("0001000042");
    expect(atRest.encryptedAccount).not.toContain("Sandbox Recipient");
    await fixture.call("post", path, credential).send(payload).expect(409);
    await fixture.call("post", destinationPaths.lookup, credential)
      .send({ bankCode: "001", accountNumber: "0001009999" }).expect(422);
  });

  it("rolls back both archives when the audit write fails", async () => {
    const { id, credential } = await fixture.customer();
    const wallet = await fixture.wallet(credential);
    const rule = await fixture.rule(credential, wallet.id);
    await expect(fixture.destinations.archive({
      customerId: id, sessionDigest: sessionDigest(credential), requestId: null as never,
    }, wallet.id, { revision: wallet.revision, linkedRule: rule })).rejects.toThrow();
    expect((await fixture.call("get", `${path}/${wallet.id}`, credential).expect(200)).body.linkedRule.id).toBe(rule.id);
    expect((await fixture.db.splitRule.findUniqueOrThrow({ where: { id: rule.id } })).status).toBe("draft");
  });

  it("keeps bank details and an active rule intact until confirmation, then pauses the rule and preserves history", async () => {
    const { credential } = await fixture.customer(true);
    const beneficiary = await fixture.beneficiary(credential);
    const rule = await fixture.rule(credential, beneficiary.id);
    const ruleRoute = `/v1/split-rules/${rule.id}`;
    const activation = await fixture.call("post", `${ruleRoute}/review`, credential)
      .send({ operation: "activate", revision: rule.revision }).expect(200);
    await fixture.call("post", `${ruleRoute}/confirm`, credential)
      .send({ reviewId: activation.body.reviewId, password: fixturePassword }).expect(200);
    const { lookupId } = await fixture.lookup(credential, "0001000043");
    const route = `${path}/${beneficiary.id}`;
    const bankReview = `${route}/bank-change/review`;
    const bankConfirm = `${route}/bank-change/confirm`;
    const review = await fixture.call("post", bankReview, credential).send({ lookupId, revision: beneficiary.revision }).expect(200);
    expect(review.body.pausesRule.id).toBe(rule.id);
    const confirm = { reviewId: review.body.reviewId, password: fixturePassword };
    await fixture.call("post", bankConfirm, credential).send({ ...confirm, password: "incorrect" }).expect(401);
    expect((await fixture.call("get", route, credential).expect(200)).body.maskedAccountNumber).toBe("******0042");
    expect((await fixture.call("get", ruleRoute, credential).expect(200)).body.status).toBe("active");
    const changed = await fixture.call("post", bankConfirm, credential).send(confirm).expect(200);
    expect(changed.body).toMatchObject({ maskedAccountNumber: "******0043", linkedRule: { status: "paused" } });
    const replay = await fixture.call("post", bankConfirm, credential).send(confirm);
    expect({ status: replay.status, code: replay.body.code }).toEqual({ status: 200, code: undefined });
    expect(replay.body).toEqual(changed.body);
    const recipients = await fixture.db.recipientRevision.findMany({ where: { destinationId: beneficiary.id }, orderBy: { number: "asc" } });
    expect(recipients.map(({ maskedAccountNumber }) => maskedAccountNumber)).toEqual(["******0042", "******0043"]);
  });
});
