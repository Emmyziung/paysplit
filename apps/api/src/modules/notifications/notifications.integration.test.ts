import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, expect, it, vi } from "vitest";
import { sandboxDatabaseUrl, validateDatabaseTarget } from "../../database-config.ts";
import { PrismaClient } from "../../generated/prisma/client.ts";
import { createSessionRepository } from "../auth/session.repository.ts";
import { createSessionService, sessionDigest } from "../auth/session.service.ts";
import { enqueueNotice } from "./events.ts";
import { notificationEmailWorker } from "./email-worker.ts";
import { createNotifications } from "./notifications.service.ts";

const url = process.env.DATABASE_URL;
if (!url || process.env.PAY_SPLIT_DATABASE_TARGET !== "test") throw new Error("Use the isolated paysplit_test database");
validateDatabaseTarget(url, "test");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: sandboxDatabaseUrl(url, "node-postgres"), max: 4 }) });
const notices = createNotifications(db);
afterAll(async () => { await db.$disconnect(); });

async function customer(optionalEmail = true) {
  const customerId = randomUUID();
  await db.customer.create({ data: { id: customerId, supabaseUserId: randomUUID(), email: `notice-${customerId}@example.test`, optionalEmail } });
  const { credential } = await createSessionService(createSessionRepository(db)).issue(customerId, 0);
  return { customerId, sessionDigest: sessionDigest(credential), requestId: randomUUID() };
}

it("deduplicates notice intents and keeps each customer’s unread state and preferences private", async () => {
  const alice = await customer();
  const bob = await customer();
  const add = (eventKey: string) => enqueueNotice(db, {
    customerId: alice.customerId, kind: "salary_received", eventKey, createdAt: new Date("2090-01-01T12:00:00Z"),
  });
  const replay = await Promise.all([add("first"), add("first"), add("first")]);
  expect(replay.reduce((total, result) => total + result.count, 0)).toBe(1);
  await Promise.all([add("second"), add("third"), add("fourth")]);
  const summary = await notices.summary(alice.customerId);
  expect(summary).toMatchObject({ unreadCount: 4 });
  expect(summary.items).toHaveLength(3);
  expect(await notices.summary(bob.customerId)).toEqual({ unreadCount: 0, items: [] });
  const firstPage = await notices.list(alice.customerId, { filter: "unread", limit: 2 });
  const id = firstPage.items[0].id;
  if (!firstPage.nextCursor) throw new Error("Missing notice cursor");
  await expect(notices.read(bob, id)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
  await expect(notices.list(bob.customerId, { filter: "unread", limit: 2, after: id })).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
  const firstRead = await notices.read(alice, id);
  expect(firstRead.readAt).not.toBeNull();
  expect(await notices.read(alice, id)).toEqual(firstRead);
  const tail = await notices.list(alice.customerId, { filter: "unread", limit: 2, after: firstPage.nextCursor });
  expect(tail.items).toHaveLength(2);
  expect(tail.items.every((item) => !firstPage.items.some((first) => item.id === first.id))).toBe(true);
  expect(await notices.summary(alice.customerId)).toMatchObject({ unreadCount: 3 });
  expect(await notices.updatePreferences(alice, false)).toEqual({ optionalEmail: false });
  expect(await notices.preferences(bob.customerId)).toEqual({ optionalEmail: true });
});

it("sends each required notice once and suppresses optional email without hiding it in the inbox", async () => {
  const owner = await customer(false);
  const now = new Date("2001-01-03T12:00:00Z");
  await enqueueNotice(db, { customerId: owner.customerId, kind: "salary_setup", eventKey: "setup", createdAt: now });
  await enqueueNotice(db, { customerId: owner.customerId, kind: "new_sign_in", eventKey: "session", createdAt: now });
  const mail = vi.fn(async () => "accepted" as const);
  const worker = notificationEmailWorker(db, mail, { retryUncertain: true, clock: () => now });
  await Promise.all([worker(), worker()]);
  expect(mail).toHaveBeenCalledTimes(1);
  expect(mail).toHaveBeenCalledWith(expect.objectContaining({ title: "New PaySplit sign-in" }));
  const rows = await db.customerNotification.findMany({ where: { customerId: owner.customerId } });
  expect(rows).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: "new_sign_in", emailState: "accepted" }),
    expect.objectContaining({ kind: "salary_setup", emailState: "suppressed" }),
  ]));
  expect((await notices.summary(owner.customerId)).unreadCount).toBe(2);
});

it("reuses the same provider key on a bounded retry and fences an ambiguous send after the window", async () => {
  const owner = await customer();
  let now = new Date("2001-01-04T12:00:00Z");
  await enqueueNotice(db, { customerId: owner.customerId, kind: "salary_upcoming", eventKey: "day", createdAt: now });
  const mail = vi.fn(async () => "uncertain" as const);
  const worker = notificationEmailWorker(db, mail, { retryUncertain: true, clock: () => now });
  expect(await worker()).toMatchObject({ retried: 1 });
  now = new Date(now.getTime() + 60_000);
  expect(await worker()).toMatchObject({ retried: 1 });
  expect(mail.mock.calls).toHaveLength(2);
  expect(mail.mock.calls[0]).toEqual(mail.mock.calls[1]);
  now = new Date(now.getTime() + 10 * 60_000);
  expect(await worker()).toMatchObject({ uncertain: 1 });
  expect(mail.mock.calls).toHaveLength(2);
});
