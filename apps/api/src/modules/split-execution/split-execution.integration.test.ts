import { randomBytes, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { sandboxDatabaseUrl, validateDatabaseTarget } from "../../database-config.ts";
import { PrismaClient } from "../../generated/prisma/client.ts";
import { demoBankPayer } from "../../infrastructure/payments/paystack-salary.ts";
import { AuthError } from "../auth/auth.errors.ts";
import { createSessionRepository } from "../auth/session.repository.ts";
import { createSessionService, sessionDigest } from "../auth/session.service.ts";
import { createDestinationsService } from "../destinations/destinations.service.ts";
import { destinationsRepository, snapshotRule } from "../destinations/destinations.repository.ts";
import { recipientEncryption } from "../destinations/recipient-encryption.ts";
import { salaryPayerMatcher } from "../salary/salary-payer.ts";
import { salaryEncryptionScope, salaryRepository } from "../salary/salary.repository.ts";
import { createSplitRulesService } from "../split-rules/split-rules.service.ts";
import { createTransactions } from "../transactions/transactions.service.ts";
import { createSplitExecution } from "./split-execution.service.ts";

const url = process.env.DATABASE_URL;
if (!url || process.env.PAY_SPLIT_DATABASE_TARGET !== "test") throw Error("Use the isolated paysplit_test database");
validateDatabaseTarget(url, "test");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: sandboxDatabaseUrl(url, "node-postgres"), max: 3 }) });
const otherDb = new PrismaClient({ adapter: new PrismaPg({ connectionString: sandboxDatabaseUrl(url, "node-postgres"), max: 3 }) });
const settings = { workflows: { NG: randomUUID() }, nigeriaPayments: true };
const encryption = recipientEncryption(randomBytes(32).toString("base64url"));
if (!encryption) throw Error("Missing fixture encryption");
const salary = salaryRepository(db, settings, encryption, salaryPayerMatcher(randomBytes(32).toString("base64url")), demoBankPayer);
const verify = { async verifyCurrentPassword(_id: string, password: string) {
  if (password !== "SandboxExample1!") throw new AuthError("INVALID_CREDENTIALS");
  return 0;
} };
const runs = createSplitExecution(db, settings, verify);
const competingWorker = createSplitExecution(otherDb, settings, verify);
const destinations = createDestinationsService(destinationsRepository(db));
beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-04T12:00:00Z") }));
afterEach(() => vi.useRealTimers());
afterAll(async () => { await Promise.all([db.$disconnect(), otherDb.$disconnect()]); });

async function fixture() {
  const id = randomUUID();
  const email = `execution-${id}@example.test`;
  await db.customer.create({ data: {
    id, supabaseUserId: randomUUID(), email, phone: "+2348030000042", country: "NG",
    verificationAttempts: { create: { country: "NG", workflowId: settings.workflows.NG, status: "approved", method: "nin" } },
    salaryAccount: { create: {
      status: "active", providerEmail: email, providerCustomerCode: id, providerAccountId: id, activatedAt: new Date(),
      bankName: "Test Bank", accountLast4: "0042", accountDetails: encryption?.encrypt(id, salaryEncryptionScope, {
        accountName: "Salary Test", accountNumber: "1000000042",
      }),
    } },
  } });
  const { credential } = await createSessionService(createSessionRepository(db)).issue(id, 0);
  const actor = { customerId: id, sessionDigest: sessionDigest(credential), requestId: randomUUID() };
  const deposit = async () => {
    const reference = randomUUID();
    const paidAt = new Date();
    const input = { providerPaymentId: randomUUID(), reference, amountMinor: 100_000n, paidAt, verifiedAt: paidAt,
      providerCustomerCode: id, receiverAccountNumber: "1000000042", payer: demoBankPayer };
    expect(await salary.postDeposit(input, input.amountMinor)).toBe("posted");
    return { input, receipt: await db.salaryReceipt.findUniqueOrThrow({ where: { reference } }) };
  };
  return { actor, deposit };
}

it("posts balanced Wallet allocations once and preserves the automatic cycle when a distinct deposit runs manually", async () => {
  const { actor, deposit } = await fixture();
  const owner = actor.customerId;
  const knownWallets = new Map<string, string>();
  await db.$transaction(async (tx) => {
    for (const [name, priority, fixedMinor, basisPoints] of [
      ["First", 1, 40_000n, null], ["Percentage", 2, null, 2500], ["Unaffordable", 3, 50_000n, null], ["Last", 4, 10_000n, null],
    ] as const) {
      const destination = await tx.destination.create({ data: { customerId: owner, name, kind: "wallet", category: "Savings" } });
      knownWallets.set(name, destination.id);
      const rule = await tx.splitRule.create({ data: { customerId: owner, destinationId: destination.id, name, priority, fixedMinor, basisPoints, status: "active" } });
      await snapshotRule(tx, rule, null);
    }
  });
  const first = await deposit();
  await salary.review(actor, first.receipt.id, { kind: "classification", isSalary: true });
  expect((await runs.receipts(actor, { limit: 20 })).items).toEqual([]);
  const race = await Promise.allSettled([
    runs.recover(owner), competingWorker.recover(owner), runs.review(actor, first.receipt.id),
  ]);
  expect(race[2].status).toBe("rejected");
  const automatic = (await runs.history(actor, { limit: 20 })).items;
  expect(automatic).toHaveLength(1);
  expect(automatic[0]).toMatchObject({ trigger: "automatic", status: "partial", allocatedMinor: "75000", remainderMinor: "25000" });
  expect(automatic[0].outcomes.map(({ requestedMinor, actualMinor, reason }) => [requestedMinor, actualMinor, reason])).toEqual([
    ["40000", "40000", null], ["25000", "25000", null], ["50000", "0", "insufficient_funds"], ["10000", "10000", null],
  ]);
  expect(await db.walletAllocationEntry.count({ where: { customerId: owner } })).toBe(6);
  expect(await salary.postDeposit(first.input, first.input.amountMinor)).toBe("posted");
  expect((await salary.overview(owner, true)).balanceMinor).toBe("25000");

  const second = await deposit();
  const available = await runs.receipts(actor, { limit: 20 });
  expect(available.items.map(({ receiptId }) => receiptId)).toEqual([second.receipt.id]);
  const expired = await runs.review(actor, second.receipt.id);
  if (!expired.reviewId) throw Error("Expected the first Run Now review");
  vi.setSystemTime(Date.now() + 6 * 60_000);
  await expect(runs.confirm(actor, { receiptId: second.receipt.id, reviewId: expired.reviewId, password: "SandboxExample1!" }, "192.0.2.1"))
    .rejects.toMatchObject({ code: "REVIEW_REQUIRED" });
  const preview = await runs.review(actor, second.receipt.id);
  if (!preview.reviewId) throw Error("Expected a Run Now review");
  const confirmation = { receiptId: second.receipt.id, reviewId: preview.reviewId, password: "SandboxExample1!" };
  await expect(runs.confirm(actor, { ...confirmation, password: "WrongPassword!" }, "192.0.2.1")).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
  const confirmed = await Promise.all([runs.confirm(actor, confirmation, "192.0.2.1"), runs.confirm(actor, confirmation, "192.0.2.1")]);
  expect(confirmed[0]).toEqual(confirmed[1]);
  expect(confirmed[0]).toMatchObject({ trigger: "manual", allocatedMinor: "75000", remainderMinor: "25000" });
  expect(await db.salaryCycle.findMany({ where: { customerId: owner }, select: { receiptId: true, status: true } }))
    .toEqual([{ receiptId: first.receipt.id, status: "completed" }]);
  expect((await salary.overview(owner, true)).balanceMinor).toBe("50000");
  const unrelated = await fixture();
  await expect(runs.read(unrelated.actor, automatic[0].id)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
  const wallet = await destinations.read(actor, knownWallets.get("First") ?? "");
  expect(wallet).toMatchObject({ balanceMinor: "80000" });
  await expect(destinations.archive(actor, wallet.id.toUpperCase(), { revision: wallet.revision, linkedRule: wallet.linkedRule && { id: wallet.linkedRule.id, revision: wallet.linkedRule.revision } }))
    .rejects.toMatchObject({ code: "WALLET_HAS_FUNDS" });
});

it("records an empty automatic run without a funds claim or a posting", async () => {
  const { actor, deposit } = await fixture();
  const { receipt } = await deposit();
  await salary.review(actor, receipt.id, { kind: "classification", isSalary: true });
  await runs.recover(actor.customerId);
  const execution = await db.splitExecution.findUniqueOrThrow({ where: { receiptId: receipt.id } });
  expect(execution).toMatchObject({ claimedAt: null, allocatedMinor: 0n, status: "no_allocation" });
  expect((await salary.overview(actor.customerId, true)).balanceMinor).toBe("100000");
  expect(await db.walletAllocationEntry.count({ where: { customerId: actor.customerId } })).toBe(0);
});

it("rolls back the execution if its claimed amount has no ledger postings", async () => {
  const { actor, deposit } = await fixture();
  await deposit();
  const second = await deposit();
  await db.salaryReceipt.update({
    where: { id: second.receipt.id }, data: { classification: "salary", selectedMonth: second.receipt.arrivalMonth },
  });
  await expect(db.splitExecution.create({ data: {
    id: randomUUID(), customerId: actor.customerId, receiptId: second.receipt.id, month: second.receipt.arrivalMonth,
    trigger: "manual", status: "successful", originalMinor: second.receipt.amountMinor, allocatedMinor: 50_000n,
    claimedAt: new Date(), executedAt: new Date(),
  } })).rejects.toThrow(/inconsistent with its source or allocations/i);
  expect(await db.splitExecution.count({ where: { receiptId: second.receipt.id } })).toBe(0);
  expect((await salary.overview(actor.customerId, true)).balanceMinor).toBe("200000");
});

it("lets a queued automatic run win over a previously created Run Now confirmation", async () => {
  const { actor, deposit } = await fixture();
  const { receipt } = await deposit();
  await db.$transaction(async (tx) => {
    const destination = await tx.destination.create({
      data: { customerId: actor.customerId, name: "Race Wallet", kind: "wallet", category: "Savings" },
    });
    const rule = await tx.splitRule.create({ data: {
      customerId: actor.customerId, destinationId: destination.id, name: "Race rule",
      priority: 1, fixedMinor: 50_000n, status: "active",
    } });
    await snapshotRule(tx, rule, null);
    await tx.salaryReceipt.update({
      where: { id: receipt.id }, data: { classification: "salary", selectedMonth: receipt.arrivalMonth },
    });
  });
  const review = await runs.review(actor, receipt.id);
  if (!review.reviewId) throw Error("Expected a payable Run Now review");
  await db.salaryCycle.create({ data: {
    customerId: actor.customerId, receiptId: receipt.id, month: receipt.arrivalMonth, status: "queued", createdAt: new Date(),
  } });
  const [manual] = await Promise.allSettled([
    runs.confirm(actor, { receiptId: receipt.id, reviewId: review.reviewId, password: "SandboxExample1!" }, "192.0.2.1"),
    competingWorker.recover(actor.customerId),
  ]);
  expect(manual).toMatchObject({ status: "rejected", reason: { code: "STALE_CONFIGURATION" } });
  const run = await db.splitExecution.findUniqueOrThrow({ where: { receiptId: receipt.id } });
  expect(run).toMatchObject({ trigger: "automatic", allocatedMinor: 50_000n });
  expect(await db.walletAllocationEntry.count({ where: { customerId: actor.customerId } })).toBe(2);
});


it("reads each posted movement once and projects active rules from expected salary", async () => {
  vi.setSystemTime(new Date("2026-01-31T22:59:00Z"));
  const { actor, deposit } = await fixture();
  const other = await fixture();
  const customerId = actor.customerId;
  const transactions = createTransactions(db);
  const rules = createSplitRulesService(db, { overview: async () => { throw new Error("Forecast is read-only"); } });
  expect(await rules.forecast(actor)).toBeNull();
  await db.$transaction(async (tx) => {
    for (const [name, kind, category, priority, fixedMinor, basisPoints] of [
      ["Emergency", "wallet", "Savings", 1, 60_000n, null],
      ["Unaffordable", "wallet", "Savings", 2, 50_000n, null],
      ["Family", "beneficiary", "Family", 3, null, 1000],
      ["Rent", "wallet", "Rent", 4, null, 2000],
    ] as const) {
      const destination = await tx.destination.create({ data: { customerId, name, kind, category } });
      const rule = await tx.splitRule.create({ data: { customerId, destinationId: destination.id, name, priority,
        status: "active", fixedMinor, basisPoints } });
      await snapshotRule(tx, rule, null);
    }
  });
  const { receipt } = await deposit();
  await other.deposit();
  await salary.review(actor, receipt.id, { kind: "classification", isSalary: true });
  await db.salaryPreference.upsert({ where: { customerId }, create: { customerId, expectedAmountMinor: 100_000n },
    update: { expectedAmountMinor: 100_000n } });
  const forecast = await rules.forecast(actor);
  expect(forecast).toMatchObject({ baselineMinor: "100000", allocatedMinor: "90000", remainderMinor: "10000",
    walletMinor: "80000", beneficiaryMinor: "10000" });
  expect(forecast?.allocations.map(({ destination }) => destination.name)).toEqual(["Emergency", "Family", "Rent"]);
  vi.setSystemTime(new Date("2026-01-31T23:01:00Z"));
  expect((await runs.recover(customerId)).completed).toBe(1);

  const first = await transactions.list(customerId, { limit: 1 });
  expect(first).toMatchObject({ total: 3, previousCursor: null, items: [{ direction: "outgoing", type: "wallet_allocation",
    occurredAt: "2026-01-31T23:01:00.000Z" }] });
  const second = await transactions.list(customerId, { limit: 1, after: first.nextCursor ?? undefined });
  expect(second.items[0].id).not.toBe(first.items[0].id);
  expect(second.items[0].occurredAt).toBe(first.items[0].occurredAt);
  const third = await transactions.list(customerId, { limit: 1, after: second.nextCursor ?? undefined });
  expect(third).toMatchObject({ nextCursor: null, items: [{ type: "salary_deposit", amountMinor: "100000", occurredAt: "2026-01-31T22:59:00.000Z" }] });
  expect((await transactions.list(customerId, { limit: 1, before: third.previousCursor ?? undefined })).items).toEqual(second.items);
  expect(await transactions.read(customerId, first.items[0].id)).toEqual(first.items[0]);
  await expect(transactions.read(other.actor.customerId, first.items[0].id)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
  await expect(transactions.list(other.actor.customerId, { limit: 1, after: first.items[0].id })).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
  expect(await transactions.list(customerId, { limit: 10, category: "wallet" })).toMatchObject({ total: 2 });
  expect(await transactions.list(customerId, { limit: 10, category: "beneficiary" })).toMatchObject({ total: 0, items: [] });
  const [posting] = await db.$queryRaw<{ localMonth: string }[]>`SELECT
    to_char("postedAt" AT TIME ZONE 'Africa/Lagos', 'YYYY-MM') AS "localMonth"
    FROM "sandbox"."WalletAllocationEntry" WHERE "customerId" = ${customerId}::uuid LIMIT 1`;
  expect(posting.localMonth).toBe("2026-02");
  expect(await transactions.monthlyAllocations(customerId)).toEqual({
    months: [{ month: "2026-02", walletAllocatedMinor: "80000", beneficiaryTransferredMinor: "0" }],
    previousMonth: null, nextMonth: null,
  });
  const later = new Date("2026-11-02T12:00:00Z");
  const originalPeriod = await transactions.monthlyAllocations(customerId, undefined, later);
  expect(originalPeriod.months).toHaveLength(9);
  expect(originalPeriod.months[1]).toMatchObject({ month: "2026-03", walletAllocatedMinor: "0" });
  expect(originalPeriod.nextMonth).toBe("2026-11");
  expect(await transactions.monthlyAllocations(customerId, "2026-11", later)).toEqual({
    months: [{ month: "2026-11", walletAllocatedMinor: "0", beneficiaryTransferredMinor: "0" }],
    previousMonth: "2026-02", nextMonth: null,
  });
});
