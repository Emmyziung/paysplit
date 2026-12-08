import { PrismaPg } from "@prisma/adapter-pg";
import { validateDatabaseTarget } from "../../database-config.ts";
import { PrismaClient } from "../../generated/prisma/client.ts";
import { afterAll, describe, expect, it } from "vitest";
import { configurationFixture, fixturePassword } from "../../../test/configuration-fixture.ts";

const fixture = configurationFixture();
const { db, call } = fixture;
const path = "/v1/split-rules";
const percent = (basisPoints: number) => ({ method: "percentage", basisPoints });
const fixed = (amountMinor: string) => ({ method: "fixed", currency: "NGN", amountMinor });

afterAll(() => db.$disconnect());

describe("customer-owned split rules and confirmation", () => {
  it("permits one draft under competing creates and hides it from another customer", async () => {
    const { credential } = await fixture.customer();
    const other = await fixture.customer();
    const wallet = await fixture.wallet(credential);
    const instruction = { name: "Reserve", destinationId: wallet.id, priority: 10, allocation: percent(1) };
    const results = await Promise.all([
      call("post", path, credential).send(instruction),
      call("post", path, credential).send(instruction),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    const winner = results.find(({ status }) => status === 201)?.body;
    expect(results.find(({ status }) => status === 409)?.body.resourceId).toBe(winner.id);
    await call("get", `${path}/${winner.id}`, other.credential).expect(404);
    await call("put", `${path}/${winner.id}`, other.credential).send({ ...instruction, revision: 1 }).expect(404);
    await call("post", `${path}/${winner.id}/archive`, other.credential).send({ revision: 1 }).expect(404);
    await call("post", `${path}/${winner.id}/review`, other.credential).send({ operation: "activate", revision: 1 }).expect(404);
    await call("post", `${path}/${winner.id}/confirm`, other.credential).send({ reviewId: winner.id }).expect(404);
    await call("post", `${path}/${winner.id}/review`, credential).send({ operation: "activate", revision: 1 }).expect(403);
    expect((await call("get", `${path}?status=draft`, credential).expect(200)).body.items).toHaveLength(1);
    expect((await call("get", path, other.credential).expect(200)).body.items).toEqual([]);
  });

  it("serializes competing percentage confirmations and replays the winning result", async () => {
    const { credential } = await fixture.customer(true);
    const first = await fixture.rule(credential, (await fixture.wallet(credential)).id, percent(6000));
    const second = await fixture.rule(credential, (await fixture.wallet(credential, "Bill reserve")).id, percent(5000));
    const tasks = await Promise.all([first, second].map(async (rule) => {
      const review = await call("post", `${path}/${rule.id}/review`, credential)
        .send({ operation: "activate", revision: rule.revision }).expect(200);
      return { rule, reviewId: review.body.reviewId };
    }));
    const results = await Promise.all(tasks.map(({ rule, reviewId }) =>
      call("post", `${path}/${rule.id}/confirm`, credential).send({ reviewId })));
    expect(results.map(({ status }) => status).sort()).toEqual([200, 422]);
    const index = results.findIndex(({ status }) => status === 200);
    const winner = tasks[index];
    const replay = await call("post", `${path}/${winner.rule.id}/confirm`, credential).send({ reviewId: winner.reviewId }).expect(200);
    expect(replay.body).toEqual(results[index].body);
    expect((await call("get", `${path}?status=active`, credential).expect(200)).body.items).toHaveLength(1);
  });

  it("rejects expired reviews and changes made after review", async () => {
    const owner = await fixture.customer(true);
    const { credential } = owner;
    const wallet = await fixture.wallet(credential);
    const rule = await fixture.rule(credential, wallet.id);
    const route = `${path}/${rule.id}`;
    const review = await call("post", `${route}/review`, credential)
      .send({ operation: "activate", revision: rule.revision }).expect(200);
    const migrationUrl = process.env.MIGRATION_DATABASE_URL;
    if (!migrationUrl) throw Error("The expired review fixture requires the local test migration role");
    validateDatabaseTarget(migrationUrl, "test");
    const migration = new PrismaClient({ adapter: new PrismaPg({ connectionString: migrationUrl, max: 1 }) });
    try {
      await migration.configurationReview.update({
        where: { id: review.body.reviewId }, data: { expiresAt: new Date(Date.now() - 1000) },
      });
    } finally {
      await migration.$disconnect();
    }
    await call("post", `${route}/confirm`, credential).send({ reviewId: review.body.reviewId }).expect(409);

    const fresh = await call("post", `${route}/review`, credential)
      .send({ operation: "activate", revision: rule.revision }).expect(200);
    await call("put", `${path}/${rule.id}`, credential)
      .send({ name: "Updated label", destinationId: wallet.id, allocation: fixed("2000000"), priority: 1, revision: rule.revision }).expect(200);
    await call("post", `${route}/confirm`, credential).send({ reviewId: fresh.body.reviewId }).expect(409);
    expect((await call("get", route, credential).expect(200)).body.status).toBe("draft");
  });

  it("preserves the active instruction until a password-confirmed amendment and rejects stale and revoked reviews", async () => {
    const owner = await fixture.customer(true);
    const { credential } = owner;
    const recipient = await fixture.beneficiary(credential);
    const rule = await fixture.rule(credential, recipient.id);
    const route = `${path}/${rule.id}`;
    const first = await call("post", `${route}/review`, credential).send({ operation: "activate", revision: 1 }).expect(200);
    expect(first.body.requiresPassword).toBe(true);
    await call("post", `${route}/confirm`, credential).send({ reviewId: first.body.reviewId, password: "incorrect" }).expect(401);
    await call("post", `${route}/confirm`, credential).send({ reviewId: first.body.reviewId, password: fixturePassword }).expect(200);
    const activated = (await call("get", route, credential).expect(200)).body;
    const renamed = await call("put", route, credential).send({
      name: "Monthly rent", destinationId: recipient.id, priority: 1, allocation: fixed("2000000"),
      revision: activated.revision,
    }).expect(200);
    expect(renamed.body).toMatchObject({ status: "active", name: "Monthly rent", allocation: fixed("2000000") });
    const original = (await call("get", route, credential).expect(200)).body;
    const instruction = { name: "Monthly", destinationId: recipient.id, priority: 1, allocation: fixed("5000000") };
    await call("put", route, credential).send({ ...instruction, revision: original.revision }).expect(409);
    const amendment = await call("post", `${route}/review`, credential)
      .send({ operation: "amend", revision: original.revision, instruction }).expect(200);
    expect((await call("get", route, credential).expect(200)).body.allocation).toEqual(fixed("2000000"));
    const otherSession = await fixture.sessions.issue(owner.id, 0);
    await call("post", `${route}/confirm`, otherSession.credential).send({
      reviewId: amendment.body.reviewId, password: fixturePassword,
    }).expect(409);
    const done = await call("post", `${route}/confirm`, credential)
      .send({ reviewId: amendment.body.reviewId, password: fixturePassword }).expect(200);
    expect(done.body.allocation).toEqual(fixed("5000000"));
    const paused = await call("post", `${route}/pause`, credential).send({ revision: done.body.revision }).expect(200);
    expect(paused.body.status).toBe("paused");
    const resume = await call("post", `${route}/review`, credential)
      .send({ operation: "resume", revision: paused.body.revision }).expect(200);
    await db.verificationAttempt.update({ where: { id: owner.verificationId }, data: {
      status: "reverification_required", revision: { increment: 1 },
    } });
    await call("post", `${route}/confirm`, credential).send({ reviewId: resume.body.reviewId, password: fixturePassword }).expect(403);
    expect((await call("get", route, credential).expect(200)).body.status).toBe("paused");
    await call("post", `${route}/archive`, credential).send({ revision: paused.body.revision }).expect(204);
    await fixture.rule(credential, recipient.id);
  });
});
