import { createHmac, randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { createApp } from "../../app.ts";
import { PaystackPayoutError, type PayoutProvider, type VerifiedPayout } from "../../infrastructure/payments/paystack-payouts.ts";
import { payoutWorker } from "../payouts/payout-worker.ts";
import { salaryBalance } from "./ledger-balances.ts";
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

async function payoutFixture(walletAmount = 30_000n, walletFirst = false) {
  const test = await fixture();
  const owner = test.actor.customerId;
  const encrypt = encryption;
  if (!encrypt) throw Error("Missing fixture encryption");
  const beneficiaryId = await db.$transaction(async tx => {
    const beneficiary = await tx.destination.create({ data: { customerId: owner, kind: "beneficiary", name: "Family", category: "Family" } });
    await tx.recipientRevision.create({ data: {
      customerId: owner, destinationId: beneficiary.id, number: 1, bankCode: "057", bankName: "Zenith Bank (Paystack sandbox)",
      maskedAccountNumber: "******0001", encryptedAccount: encrypt.encrypt(owner, "057", {
        accountNumber: "1000000001", accountName: "Sandbox Recipient",
      }),
    } });
    const payoutRule = await tx.splitRule.create({ data: {
      customerId: owner, destinationId: beneficiary.id, name: "Family support", status: "active", priority: walletFirst ? 2 : 1, fixedMinor: 10_000n,
    } });
    await snapshotRule(tx, payoutRule, 1);
    const wallet = await tx.destination.create({ data: { customerId: owner, kind: "wallet", name: "Savings", category: "Savings" } });
    const walletRule = await tx.splitRule.create({ data: {
      customerId: owner, destinationId: wallet.id, name: "Savings", status: "active", priority: walletFirst ? 1 : 2, fixedMinor: walletAmount,
    } });
    await snapshotRule(tx, walletRule, null);
    return beneficiary.id;
  });
  const execution = createSplitExecution(db, settings, verify, true);
  const first = await test.deposit();
  await salary.review(test.actor, first.receipt.id, { kind: "classification", isSalary: true });
  const [created] = await Promise.all([
    execution.recover(owner), createSplitExecution(otherDb, settings, verify, true).recover(owner),
  ]);
  expect(created.failed).toBe(0);
  const { items: [run] } = await execution.history(test.actor, { limit: 10 });
  const intent = await db.beneficiaryPayout.findFirstOrThrow({ where: { customerId: owner } });
  const transferCode = `TRF_${randomBytes(8).toString("hex")}`;
  let outcome: VerifiedPayout | null = null;
  const response = (status: string): VerifiedPayout => ({
    reference: intent.reference, amountMinor: intent.amountMinor, recipientId: 42, recipientCode: "RCP_fixture",
    code: transferCode, status, merchantFeeMinor: 1_000n,
  });
  const provider: PayoutProvider = {
    recipient: vi.fn(async () => ({ id: 42, code: "RCP_fixture" })),
    submit: vi.fn(async () => transferCode),
    verify: vi.fn(async () => outcome),
  };
  const runner = payoutWorker(db, settings, provider, encrypt, { enabled: true });
  return { ...test, owner, run, intent, beneficiaryId, execution, provider, runner, response, encrypt,
    setOutcome(value: VerifiedPayout | null) { outcome = value; },
  };
}

it("holds a payout through an accepted timeout, deduplicates events, resumes the split, and links late reversal", async () => {
  const test = await payoutFixture();
  const { owner, actor, beneficiaryId, run, intent, provider, runner, response, setOutcome, execution, encrypt } = test;
  const feed = createTransactions(db);
  const payoutId = `beneficiary:${intent.outcomeId}`;
  expect(run).toMatchObject({ status: "pending", heldMinor: "10000", allocatedMinor: "0", remainderMinor: "90000" });
  expect(run.outcomes.map(row => row.status)).toEqual(["pending", "queued"]);
  expect(await salaryBalance(db, owner)).toEqual({ balance: 100_000n, held: 10_000n, available: 90_000n });
  expect((await feed.list(owner, { category: "beneficiary", destinationId: beneficiaryId, limit: 10 })).items)
    .toMatchObject([{ id: payoutId, status: "pending" }]);

  vi.mocked(provider.submit).mockRejectedValueOnce(Error("Accepted before the request timed out"));
  vi.mocked(provider.verify).mockRejectedValueOnce(Error("Provider unavailable"));
  expect(await runner.recover(owner)).toMatchObject({ pending: 1 });
  expect(await db.payoutEntry.count({ where: { customerId: owner } })).toBe(0);
  expect(await db.walletAllocationEntry.count({ where: { customerId: owner } })).toBe(0);
  expect((await salaryBalance(db, owner)).held).toBe(10_000n);
  expect((await feed.monthlyAllocations(owner)).months).toEqual([]);

  const paystackKey = `sk_test_${randomBytes(20).toString("hex")}`;
  const app = createApp(db, { paystackKey, payouts: runner });
  async function callback(type: string, valid = true) {
    const body = JSON.stringify({ event: type, data: { reference: intent.reference, domain: "test" } });
    const signature = createHmac("sha512", paystackKey).update(body).digest("hex");
    await request(app).post("/webhooks/paystack").type("json").set("X-Paystack-Signature", valid ? signature : "invalid")
      .send(body).expect(valid ? 200 : 401);
  }
  await callback("transfer.success", false);
  const eventVersion = () => db.beneficiaryPayout.findUniqueOrThrow({
    where: { outcomeId: intent.outcomeId }, select: { eventVersion: true },
  });
  expect(await eventVersion()).toEqual({ eventVersion: 0 });
  await callback("transfer.success");
  await callback("transfer.success");
  expect(await eventVersion()).toEqual({ eventVersion: 1 });
  setOutcome(response("success"));

  const restarted = payoutWorker(otherDb, settings, provider, encrypt, { enabled: true });
  await Promise.all([runner.recover(owner), restarted.recover(owner)]);
  expect(provider.submit).toHaveBeenCalledTimes(1);
  expect((await execution.read(actor, run.id))).toMatchObject({
    status: "successful", heldMinor: "0", walletAllocatedMinor: "30000", beneficiaryTransferredMinor: "10000", remainderMinor: "60000",
  });
  expect(await salaryBalance(db, owner)).toEqual({ balance: 60_000n, held: 0n, available: 60_000n });
  expect((await feed.monthlyAllocations(owner)).months.at(-1)).toMatchObject({ walletAllocatedMinor: "30000", beneficiaryTransferredMinor: "10000" });
  expect((await feed.read(owner, payoutId))).toMatchObject({ status: "confirmed", customerFeeMinor: "0" });
  await expect(feed.read(randomUUID(), payoutId)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });

  const cycleCount = await db.splitExecution.count({ where: { customerId: owner } });
  await callback("transfer.failed");
  expect(await restarted.recover(owner)).toMatchObject({ resolved: 0, pending: 0 });
  await callback("transfer.reversed");
  setOutcome(response("reversed"));
  expect(await restarted.recover(owner)).toMatchObject({ resolved: 1 });
  await callback("transfer.reversed");
  await restarted.recover(owner);
  expect(await db.payoutEntry.findMany({ where: { customerId: owner }, select: { kind: true, side: true, amountMinor: true } }))
    .toEqual(expect.arrayContaining([
      { kind: "settlement", side: "debit", amountMinor: 10_000n }, { kind: "settlement", side: "credit", amountMinor: 10_000n },
      { kind: "reversal", side: "debit", amountMinor: 10_000n }, { kind: "reversal", side: "credit", amountMinor: 10_000n },
    ]));
  expect(await db.payoutEntry.count({ where: { customerId: owner } })).toBe(4);
  expect(await db.splitExecution.count({ where: { customerId: owner } })).toBe(cycleCount);
  expect(await salaryBalance(db, owner)).toEqual({ balance: 70_000n, held: 0n, available: 70_000n });
  expect(await feed.read(owner, payoutId)).toMatchObject({ status: "reversed", relatedTransactionId: `reversal:${intent.outcomeId}` });
  expect(await feed.read(owner, `reversal:${intent.outcomeId}`)).toMatchObject({ direction: "incoming", relatedTransactionId: payoutId });
  expect((await feed.monthlyAllocations(owner)).months.at(-1)).toMatchObject({ walletAllocatedMinor: "30000", beneficiaryTransferredMinor: "0" });
});

it("reclaims an expired lease and reuses the original reference only once after readback found nothing", async () => {
  const test = await payoutFixture(100_000n);
  const { owner, actor, run, intent, provider, runner, response, setOutcome, execution } = test;
  await db.beneficiaryPayout.update({ where: { outcomeId: intent.outcomeId }, data: {
    attempts: 1, providerRecipientId: 42n, providerRecipientCode: "RCP_fixture",
    leaseId: randomUUID(), leasedUntil: new Date(Date.now() + 120_000),
  } });
  expect(await runner.recover(owner)).toMatchObject({ resolved: 0, pending: 0 });
  vi.setSystemTime(Date.now() + 121_000);
  vi.mocked(provider.submit).mockRejectedValueOnce(Error("Response lost"));
  expect(await runner.recover(owner)).toMatchObject({ pending: 1 });
  expect(provider.verify).toHaveBeenCalledWith(intent.reference);
  expect(provider.submit).toHaveBeenCalledExactlyOnceWith(intent.reference, 10_000n, { id: 42, code: "RCP_fixture" });
  vi.setSystemTime(Date.now() + 120_000);
  expect(await runner.recover(owner)).toMatchObject({ pending: 1 });
  expect(provider.submit).toHaveBeenCalledTimes(1);
  expect((await salaryBalance(db, owner)).held).toBe(10_000n);
  await runner.enqueue("transfer.failed", intent.reference);
  setOutcome(response("failed"));
  expect(await runner.recover(owner)).toMatchObject({ resolved: 1 });
  expect(await db.payoutEntry.count({ where: { customerId: owner } })).toBe(0);
  expect(await salaryBalance(db, owner)).toEqual({ balance: 0n, held: 0n, available: 0n });
  expect(await execution.read(actor, run.id)).toMatchObject({
    status: "partial", heldMinor: "0", allocatedMinor: "100000",
    outcomes: [{ status: "failed", reason: "provider_failed" }, { status: "successful", actualMinor: "100000" }],
  });
});

it("quarantines mismatched evidence and can record the debit and credit when reversal is the first conclusive result", async () => {
  const test = await payoutFixture();
  const { owner, intent, runner, response, setOutcome } = test;
  setOutcome({ ...response("success"), amountMinor: 11_000n });
  expect(await runner.recover(owner)).toMatchObject({ pending: 1 });
  expect(await db.beneficiaryPayout.findUnique({ where: { outcomeId: intent.outcomeId } }))
    .toMatchObject({ status: "retrying", issue: "provider_mismatch" });
  expect(await db.payoutEntry.count({ where: { customerId: owner } })).toBe(0);
  expect((await salaryBalance(db, owner)).held).toBe(10_000n);
  await runner.enqueue("transfer.reversed", intent.reference);
  setOutcome(response("reversed"));
  expect(await runner.recover(owner)).toMatchObject({ resolved: 1 });
  expect(await db.payoutEntry.count({ where: { customerId: owner } })).toBe(4);
  expect(await salaryBalance(db, owner)).toEqual({ balance: 70_000n, held: 0n, available: 70_000n });
});

it("rechecks KYC at dispatch, then keeps an already attempted payout recoverable after eligibility changes", async () => {
  const before = await payoutFixture();
  await db.verificationAttempt.updateMany({ where: { customerId: before.owner }, data: { status: "reverification_required" } });
  expect(await before.runner.recover(before.owner)).toMatchObject({ resolved: 1 });
  expect(before.provider.submit).not.toHaveBeenCalled();
  expect(await salaryBalance(db, before.owner)).toEqual({ balance: 100_000n, held: 0n, available: 100_000n });

  const after = await payoutFixture();
  after.setOutcome(after.response("pending"));
  expect(await after.runner.recover(after.owner)).toMatchObject({ pending: 1 });
  await db.verificationAttempt.updateMany({ where: { customerId: after.owner }, data: { status: "reverification_required" } });
  after.setOutcome(after.response("success"));
  await after.runner.enqueue("transfer.success", after.intent.reference);
  expect(await after.runner.recover(after.owner)).toMatchObject({ resolved: 1 });
  expect(after.provider.submit).toHaveBeenCalledTimes(1);
  expect((await after.execution.read(after.actor, after.run.id)).outcomes.map(row => row.status)).toEqual(["successful", "skipped"]);
  expect(await salaryBalance(db, after.owner)).toEqual({ balance: 90_000n, held: 0n, available: 90_000n });
});

it("posts an earlier Wallet rule before reserving a payout and shares the claim with reviewed Run Now", async () => {
  const test = await payoutFixture(30_000n, true);
  const { owner, actor, run, deposit, execution } = test;
  expect(run).toMatchObject({ status: "pending", allocatedMinor: "30000", heldMinor: "10000", remainderMinor: "60000" });
  expect(run.outcomes.map(row => row.status)).toEqual(["successful", "pending"]);
  expect(await salaryBalance(db, owner)).toEqual({ balance: 70_000n, held: 10_000n, available: 60_000n });

  const second = await deposit();
  const preview = await execution.review(actor, second.receipt.id);
  expect(preview).toMatchObject({ walletAllocatedMinor: "30000", beneficiaryTransferredMinor: "10000", remainderMinor: "60000" });
  if (!preview.reviewId) throw Error("Expected a payout review");
  const command = { receiptId: second.receipt.id, reviewId: preview.reviewId, password: "SandboxExample1!" };
  const [first, replay] = await Promise.all([
    execution.confirm(actor, command, "192.0.2.70"), execution.confirm(actor, command, "192.0.2.70"),
  ]);
  expect(first).toMatchObject({ trigger: "manual", status: "pending", allocatedMinor: "30000", heldMinor: "10000" });
  expect(replay).toEqual(first);
  expect(await db.beneficiaryPayout.count({ where: { customerId: owner } })).toBe(2);
  expect(await salaryBalance(db, owner)).toEqual({ balance: 140_000n, held: 20_000n, available: 120_000n });
});

it("keeps settlement recoverable when a new success event arrives during an older failed read", async () => {
  const t = await payoutFixture(100_000n);
  vi.mocked(t.provider.verify).mockImplementationOnce(async () => {
    await t.runner.enqueue("transfer.success", t.intent.reference);
    return t.response("failed");
  });
  await t.runner.recover(t.owner);
  expect((await salaryBalance(db, t.owner)).held).toBe(10_000n);
  t.setOutcome(t.response("failed"));
  await t.runner.recover(t.owner);
  expect((await salaryBalance(db, t.owner)).held).toBe(10_000n);
  t.setOutcome(t.response("success"));
  await t.runner.enqueue("transfer.success", t.intent.reference);
  vi.setSystemTime(Date.now() + 86_400_000);
  await t.runner.recover(t.owner);
  const payout = await db.beneficiaryPayout.findUniqueOrThrow({ where: { outcomeId: t.intent.outcomeId } });
  const wallet = await db.walletAllocationEntry.count({where: {customerId:t.owner, side:"credit"}});
  const postings = await db.payoutEntry.count({where:{customerId:t.owner}});
  expect({status:payout.status, walletCredits:wallet, payoutEntries:postings, funds:await salaryBalance(db,t.owner), recheckAt:payout.dueAt})
    .toMatchObject({status:"confirmed", walletCredits:0, payoutEntries:2, funds:{balance:90_000n}});
});

it("preserves a known settlement conflict through a temporary provider outage", async () => {
  const t = await payoutFixture(100_000n);
  t.setOutcome(t.response("failed"));
  await t.runner.recover(t.owner);
  t.setOutcome(t.response("success"));
  await t.runner.enqueue("transfer.success",t.intent.reference);
  await t.runner.recover(t.owner);
  const get = () => db.beneficiaryPayout.findUniqueOrThrow({ where: {outcomeId:t.intent.outcomeId} });
  const conflict = await get();
  expect(conflict.issue).toBe("conflicting_provider_outcome");
  vi.setSystemTime(conflict.dueAt!.getTime()+1);
  vi.mocked(t.provider.verify).mockRejectedValueOnce(new PaystackPayoutError("uncertain"));
  await t.runner.recover(t.owner);
  expect((await get()).issue).toBe("conflicting_provider_outcome");
  await expect(t.execution.receipts(t.actor, { limit: 10 })).rejects.toMatchObject({ code: "CAPABILITY_DENIED" });
});

it("twelve overlapping workers settle and advance once, and twelve deliveries credit one new receipt", async () => {
  const t=await payoutFixture();
  t.setOutcome(t.response("success"));
  const secondWorker=payoutWorker(otherDb,settings,t.provider,t.encrypt,{enabled:true});
  const settle=await Promise.all(Array.from({length:12},(_,i)=>(i%2?t.runner:secondWorker).recover(t.owner)));
  expect(settle.reduce((sum,x)=>sum+x.errors,0)).toBe(0);
  expect(t.provider.submit).toHaveBeenCalledTimes(1);
  expect(await db.payoutEntry.count({where:{customerId:t.owner}})).toBe(2);
  expect(await db.walletAllocationEntry.count({where:{customerId:t.owner}})).toBe(2);
  expect(await salaryBalance(db,t.owner)).toEqual({balance:60_000n,held:0n,available:60_000n});
  const payment={providerPaymentId:randomUUID(),reference:randomUUID(),amountMinor:100_000n,paidAt:new Date(),verifiedAt:new Date(),
    providerCustomerCode:t.owner,receiverAccountNumber:"1000000042",payer:demoBankPayer};
  const results=await Promise.all(Array.from({length:12},()=>salary.postDeposit(payment,100_000n)));
  expect(results.every(x=>x==="posted")).toBe(true);
  expect(await db.salaryReceipt.count({where:{reference:payment.reference}})).toBe(1);
  expect(await salaryBalance(db,t.owner)).toEqual({balance:160_000n,held:0n,available:160_000n});
});

it("preserves the unpaid mandate after a label-only rule edit", async () => {
  const t=await payoutFixture();
  const services=createSplitRulesService(db,{overview:async()=>({capabilities:{configureDrafts:true,activateRules:true}} as never)});
  const rule=await db.splitRule.findFirstOrThrow({where:{customerId:t.owner,destinationId:t.beneficiaryId}});
  await services.edit(t.actor,rule.id,{revision:rule.revision, destinationId:rule.destinationId,name:"New label",priority:rule.priority,allocation:{method:"fixed",currency:"NGN",amountMinor:String(rule.fixedMinor)}});
  t.setOutcome(t.response("success"));
  await t.runner.recover(t.owner);
  const run=await t.execution.read(t.actor,t.run.id);
  expect({actual:run.beneficiaryTransferredMinor,reason:run.outcomes[0].reason}).toEqual({actual:"10000",reason:null});
});

it("rejects a pending payout after an intervening pause even if the original values are restored", async () => {
  const test = await payoutFixture();
  const rule = await db.splitRule.findFirstOrThrow({ where: { destinationId: test.beneficiaryId } });
  for (const status of ["paused", "active"]) {
    await db.$transaction(async tx => {
      const changed = await tx.splitRule.update({ where: { id: rule.id }, data: { status, revision: { increment: 1 } } });
      await snapshotRule(tx, changed, 1);
    });
  }
  await test.runner.recover(test.owner);
  expect(test.provider.submit).not.toHaveBeenCalled();
  expect((await test.execution.read(test.actor, test.run.id)).outcomes[0].reason).toBe("authorization_changed");
});

it("keeps a second matching salary reviewable without duplicating the automatic cycle", async () => {
  const { actor, deposit } = await fixture();
  const first = await deposit();
  const second = await deposit();
  await salary.review(actor, first.receipt.id, { kind: "classification", isSalary: true });
  const overview = await salary.overview(actor.customerId, true);
  expect(overview).toMatchObject({ balanceMinor: "200000", depositReview: { id: second.receipt.id, reviewReason: "matching_salary" } });
  expect((await runs.receipts(actor, { limit: 20 })).items).toHaveLength(0);
  await salary.review(actor, second.receipt.id, { kind: "classification", isSalary: true });
  await salary.review(actor, second.receipt.id, { kind: "classification", isSalary: true });
  expect((await runs.receipts(actor, { limit: 20 })).items.map(row => row.receiptId)).toEqual([second.receipt.id]);
  expect(await db.salaryCycle.count({ where: { customerId: actor.customerId } })).toBe(1);
});
