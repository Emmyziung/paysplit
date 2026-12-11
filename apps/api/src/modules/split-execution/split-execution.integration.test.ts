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
import { createCustomerClosure } from "../customer-settings/closure.service.ts";
import { customerClosureWorker } from "../customer-settings/closure-worker.ts";
import { createDestinationsService } from "../destinations/destinations.service.ts";
import { destinationsRepository, snapshotRule } from "../destinations/destinations.repository.ts";
import { recipientEncryption } from "../destinations/recipient-encryption.ts";
import { salaryPayerMatcher } from "../salary/salary-payer.ts";
import { salaryEncryptionScope, salaryRepository } from "../salary/salary.repository.ts";
import { onboardingRepository } from "../onboarding/onboarding.repository.ts";
import { createOnboardingService } from "../onboarding/onboarding.service.ts";
import { scanSalaryNoticeReminders } from "../notifications/reminders.ts";
import { createSplitRulesService } from "../split-rules/split-rules.service.ts";
import { createTransactions } from "../transactions/transactions.service.ts";
import { receiptPdf, statementCsv } from "../transactions/transaction-documents.ts";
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
    verificationAttempts: { create: { country: "NG", workflowId: settings.workflows.NG, status: "approved", reviewedAt: new Date(), method: "nin" } },
    salaryAccount: { create: {
      status: "active", providerEmail: email, providerCustomerCode: id, providerAccountId: id, activatedAt: new Date(),
      bankName: "Test Bank", accountLast4: "0042", accountDetails: encryption?.encrypt(id, salaryEncryptionScope, {
        accountName: "Salary Test", accountNumber: "1000000042",
      }),
    } },
  } });
  const { credential } = await createSessionService(createSessionRepository(db)).issue(id, 0);
  const actor = { customerId: id, sessionDigest: sessionDigest(credential), requestId: randomUUID() };
  const deposit = async (paidAt = new Date()) => {
    const reference = randomUUID();
    const input = { providerPaymentId: randomUUID(), reference, amountMinor: 100_000n, paidAt, verifiedAt: new Date(),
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
  expect(await salary.postDeposit(second.input, second.input.amountMinor)).toBe("posted");
  const alerts = await db.customerNotification.findMany({ where: { customerId: owner, kind: "additional_salary" }, select: { resourceId: true } });
  expect(alerts).toEqual([{ resourceId: second.receipt.id }]);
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
  const closure = createCustomerClosure(db, verify);
  expect(await closure.status(actor)).toEqual({ status: "blocked", reason: "assigned_account" });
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
  expect(await closure.close(actor, "SandboxExample1!", "192.0.2.1")).toEqual({ status: "blocked", reason: "funds" });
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
  expect(await transactions.list(customerId, {
    limit: 10, search: "eMeRgEnCy", type: "wallet_allocation", status: "confirmed", from: "2026-02-01", to: "2026-02-01",
  })).toMatchObject({ total: 1, items: [{ destination: "Emergency" }] });
  expect(await transactions.list(customerId, { limit: 10, search: "%" })).toMatchObject({ total: 0 });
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

it("separates Paystack payment date from statement posting date and exports only permitted customer fields", async () => {
  const paidAt = new Date("2026-01-31T22:58:00Z");
  vi.setSystemTime(paidAt);
  const { actor, deposit } = await fixture();
  const other = await fixture();
  const feed = createTransactions(db);
  vi.setSystemTime(new Date("2026-01-31T23:03:00Z"));
  const { receipt } = await deposit(paidAt);
  const key = `deposit:${receipt.id}`;
  const historical = await feed.list(actor.customerId, { limit: 10, search: receipt.reference, to: "2026-01-31" });
  expect(historical.items).toMatchObject([{ id: key, occurredAt: paidAt.toISOString(), receiptAvailable: true }]);
  expect(receipt.verifiedAt?.toISOString()).toBe("2026-01-31T23:03:00.000Z");
  expect(receipt.creditedAt.toISOString()).toBe(receipt.verifiedAt?.toISOString());
  expect(await feed.statement(actor.customerId, { format: "csv", from: "2026-01-01", to: "2026-01-31" }))
    .toMatchObject({ opening: 0n, closing: 0n, entries: [] });
  const statement = await feed.statement(actor.customerId, { format: "csv" });
  expect(statement).toMatchObject({ from: "2026-02-01", to: "2026-02-01", opening: 0n, closing: 100_000n,
    entries: [{ postedAt: receipt.creditedAt, balance: 100_000n }] });
  expect(statementCsv(statement)).toContain("Closing balance (NGN),1000.00");
  expect((await receiptPdf(await feed.receipt(actor.customerId, key))).toString("latin1")).toContain("/StructTreeRoot");
  await expect(feed.receipt(other.actor.customerId, key)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
  const sessions = createSessionService(createSessionRepository(db));
  const { credential } = await sessions.issue(actor.customerId, 0);
  const data = await feed.personalData({ ...actor, sessionDigest: sessionDigest(credential) }, 0);
  expect(data).toMatchObject({ profile: { id: actor.customerId }, verification: { status: "approved" },
    transactions: [{ reference: receipt.reference, amountMinor: "100000" }] });
  expect(JSON.stringify(data)).not.toMatch(/supabaseUserId|providerReference|providerSessionId|1000000042/);
});

it("fences a zero-balance assigned account, reconciles before closing, and preserves a later genuine credit", async () => {
  if (!encryption) throw Error("Missing fixture encryption");
  const { actor, deposit } = await fixture();
  const closure = createCustomerClosure(db, verify, true);
  const provider = { unassignForClosure: vi.fn(async () => {}), closureTransactions: vi.fn(async () => []), verify: vi.fn(async () => "pending" as const) };
  const worker = customerClosureWorker(db, provider, salary, encryption);
  const competing = customerClosureWorker(otherDb, provider, salary, encryption);
  expect(await closure.status(actor)).toEqual({ status: "ready" });
  expect(await closure.close(actor, "SandboxExample1!", "192.0.2.1")).toEqual({ status: "pending" });
  expect(await closure.close(actor, "SandboxExample1!", "192.0.2.1")).toEqual({ status: "pending" });
  expect((await salary.overview(actor.customerId, true)).status).toBe("restricted");
  await Promise.all([worker(), competing()]);
  expect(provider.unassignForClosure).toHaveBeenCalledTimes(1);
  expect(provider.closureTransactions).not.toHaveBeenCalled();
  expect(await closure.status(actor)).toEqual({ status: "pending" });
  vi.setSystemTime(new Date(Date.now() + 5 * 60_000));
  expect(await worker()).toEqual({ status: "closed" });
  expect(provider.closureTransactions).toHaveBeenCalledTimes(1);
  const owner = await db.customer.findUniqueOrThrow({ where: { id: actor.customerId } });
  expect(owner.disabledAt).not.toBeNull();
  expect((await db.salaryAccount.findUniqueOrThrow({ where: { customerId: actor.customerId } })).closureCompletedAt).toEqual(owner.disabledAt);
  await expect(closure.status(actor)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  const { receipt } = await deposit();
  expect(receipt.selectedMonth).toBeNull();
  const sessions = createSessionService(createSessionRepository(db));
  const { credential } = await sessions.issue(actor.customerId, 1);
  const reopened = { ...actor, sessionDigest: sessionDigest(credential) };
  expect(await closure.status(reopened)).toEqual({ status: "needs_review", reason: "funds" });
  expect((await salaryBalance(db, actor.customerId)).balance).toBe(100_000n);
  await expect(closure.status(actor)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  const suspendedAt = new Date(Date.now() + 1_000);
  vi.setSystemTime(suspendedAt);
  await db.customer.update({ where: { id: actor.customerId }, data: { disabledAt: suspendedAt } });
  await deposit();
  expect((await db.customer.findUniqueOrThrow({ where: { id: actor.customerId } })).disabledAt).toEqual(suspendedAt);
});

it("deduplicates expected-pay setup and upcoming-split reminders at the Lagos payday boundary", async () => {
  const now = new Date("2035-02-27T23:00:00.000Z");
  vi.setSystemTime(now);
  const { actor } = await fixture();
  const owner = actor.customerId;
  const wallet = await db.destination.create({ data: { customerId: owner, kind: "wallet", name: "Savings", category: "Savings" } });
  await db.splitRule.create({
    data: { customerId: owner, destinationId: wallet.id, name: "Savings", status: "active", priority: 1, fixedMinor: 100n },
  });
  await db.salaryPreference.create({ data: { customerId: owner, expectedDay: 1 } });
  const initial = await db.customerNotificationScan.findUniqueOrThrow({ where: { id: 1 } });
  try {
    for (let run = 0; run < 2; run += 1) {
      await db.customerNotificationScan.update({ where: { id: 1 }, data: { afterCustomerId: null, dueAt: now } });
      do {
        await scanSalaryNoticeReminders(db, settings, now);
      } while ((await db.customerNotificationScan.findUniqueOrThrow({ where: { id: 1 } })).dueAt <= now);
    }
    expect(await db.customerNotification.findMany({
      where: { customerId: owner }, select: { kind: true, eventKey: true }, orderBy: { kind: "asc" },
    })).toEqual([
      { kind: "salary_setup", eventKey: "expected-pay" },
      { kind: "salary_upcoming", eventKey: "2035-03" },
    ]);
  } finally {
    const { afterCustomerId, dueAt } = initial;
    await db.customerNotificationScan.update({ where: { id: 1 }, data: { afterCustomerId, dueAt } });
  }
});

it("holds assigned-account closure when a deposit races provider unassignment or provider readback stays uncertain", async () => {
  if (!encryption) throw Error("Missing fixture encryption");
  const sleepCase = await fixture();
  const closure = createCustomerClosure(db, verify, true);
  const state = { release: () => {} };
  const entered = Promise.withResolvers<void>();
  const provider = {
    unassignForClosure: vi.fn(async () => {
      entered.resolve();
      await new Promise<void>((resolve) => { state.release = resolve; });
    }),
    closureTransactions: vi.fn(async () => []), verify: vi.fn(async () => "pending" as const),
  };
  const worker = customerClosureWorker(db, provider, salary, encryption);
  await closure.close(sleepCase.actor, "SandboxExample1!", "192.0.2.1");
  const running = worker();
  try {
    await entered.promise;
    await sleepCase.deposit();
  } finally {
    state.release();
  }
  expect(await running).toEqual({ status: "needs_review" });
  expect(await closure.status(sleepCase.actor)).toEqual({ status: "needs_review", reason: "funds" });

  const uncertain = await fixture();
  await closure.close(uncertain.actor, "SandboxExample1!", "192.0.2.1");
  provider.unassignForClosure.mockRejectedValue(Error("Provider timed out"));
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    expect(await worker()).toEqual({ status: attempt === 4 ? "needs_review" : "retrying" });
    vi.setSystemTime(new Date(Date.now() + attempt * 60_000));
  }
  expect(await closure.status(uncertain.actor)).toEqual({ status: "needs_review", reason: "provider" });
  expect(provider.closureTransactions).not.toHaveBeenCalled();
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
  expect(await createCustomerClosure(db, verify).status(actor)).toEqual({ status: "blocked", reason: "money_pending" });
  expect(run).toMatchObject({ status: "pending", heldMinor: "10000", allocatedMinor: "0", remainderMinor: "90000" });
  expect(run.outcomes.map(row => row.status)).toEqual(["pending", "queued"]);
  expect(await salaryBalance(db, owner)).toEqual({ balance: 100_000n, held: 10_000n, available: 90_000n });
  expect((await feed.list(owner, { category: "beneficiary", destinationId: beneficiaryId, limit: 10 })).items)
    .toMatchObject([{ id: payoutId, status: "pending", receiptAvailable: false }]);
  await expect(feed.receipt(owner, payoutId)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
  expect((await feed.statement(owner, { format: "csv" })).closing).toBe(100_000n);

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
  const statement = await feed.statement(owner, { format: "csv" });
  expect(statement.closing).toBe(70_000n);
  expect(statement.entries.map(({ transaction }) => transaction.type)).toEqual(expect.arrayContaining([
    "salary_deposit", "wallet_allocation", "beneficiary_transfer", "beneficiary_reversal",
  ]));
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
  const test = await payoutFixture(100_000n);
  const callback = payoutWorker(otherDb, settings, test.provider, test.encrypt, { enabled: true });
  vi.mocked(test.provider.verify).mockImplementationOnce(async () => {
    await callback.enqueue("transfer.success", test.intent.reference);
    return test.response("failed");
  });
  await test.runner.recover(test.owner);
  expect((await salaryBalance(db, test.owner)).held).toBe(10_000n);
  test.setOutcome(test.response("failed"));
  await test.runner.recover(test.owner);
  expect((await salaryBalance(db, test.owner)).held).toBe(10_000n);
  test.setOutcome(test.response("success"));
  await callback.enqueue("transfer.success", test.intent.reference);
  vi.setSystemTime(Date.now() + 3_600_000);
  await test.runner.recover(test.owner);
  expect(await db.beneficiaryPayout.findUniqueOrThrow({ where: { outcomeId: test.intent.outcomeId } }))
    .toMatchObject({ status: "confirmed" });
  expect(await db.walletAllocationEntry.count({ where: { customerId: test.owner } })).toBe(0);
  expect(await db.payoutEntry.count({ where: { customerId: test.owner } })).toBe(2);
  expect(await salaryBalance(db, test.owner)).toEqual({ balance: 90_000n, held: 0n, available: 90_000n });
});

it("preserves a known settlement conflict through an outage and blocks automatic and manual spending", async () => {
  const test = await payoutFixture(100_000n);
  test.setOutcome(test.response("failed"));
  await test.runner.recover(test.owner);
  const { receipt } = await test.deposit();
  const preview = await test.execution.review(test.actor, receipt.id);
  if (!preview.reviewId) throw Error("Missing payable review");
  test.setOutcome(test.response("success"));
  await test.runner.enqueue("transfer.success", test.intent.reference);
  await test.runner.recover(test.owner);
  const payout = () => db.beneficiaryPayout.findUniqueOrThrow({ where: { outcomeId: test.intent.outcomeId } });
  const conflict = await payout();
  expect(conflict.issue).toBe("conflicting_provider_outcome");
  await expect(test.execution.confirm(test.actor, {
    receiptId: receipt.id, reviewId: preview.reviewId, password: "SandboxExample1!",
  }, "192.0.2.1")).rejects.toMatchObject({ code: "CAPABILITY_DENIED" });

  if (!conflict.dueAt) throw Error("Missing reconciliation retry");
  vi.setSystemTime(conflict.dueAt);
  vi.mocked(test.provider.verify).mockRejectedValueOnce(new PaystackPayoutError("uncertain"));
  await test.runner.recover(test.owner);
  const afterOutage = await payout();
  expect(afterOutage.issue).toBe("conflicting_provider_outcome");
  if (!afterOutage.dueAt) throw Error("Missing retry after outage");
  vi.setSystemTime(afterOutage.dueAt);
  test.setOutcome(test.response("pending"));
  await test.runner.enqueue("transfer.success", test.intent.reference);
  await test.runner.recover(test.owner);
  expect((await payout()).issue).toBe("conflicting_provider_outcome");
  await expect(test.execution.receipts(test.actor, { limit: 10 })).rejects.toMatchObject({ code: "CAPABILITY_DENIED" });
  vi.setSystemTime(new Date("2026-02-04T12:00:00Z"));
  await db.verificationAttempt.updateMany({ where: { customerId: test.owner }, data: { reviewedAt: new Date() } });
  const nextMonth = await test.deposit();
  expect(await test.execution.recover(test.owner)).toMatchObject({ deferred: 1, completed: 0 });
  expect(await db.salaryCycle.findUnique({ where: { receiptId: nextMonth.receipt.id } })).toMatchObject({ status: "blocked" });
  expect(await db.splitExecution.count({ where: { customerId: test.owner } })).toBe(1);
  expect(await db.payoutEntry.count({ where: { customerId: test.owner } })).toBe(0);
});

it("twelve overlapping workers settle and advance once, and twelve deliveries credit one new receipt", async () => {
  const test = await payoutFixture();
  test.setOutcome(test.response("success"));
  const secondWorker = payoutWorker(otherDb, settings, test.provider, test.encrypt, { enabled: true });
  const results = await Promise.all(Array.from({ length: 12 }, (_, index) =>
    (index % 2 ? test.runner : secondWorker).recover(test.owner)));
  expect(results.every(result => result.errors === 0)).toBe(true);
  expect(test.provider.submit).toHaveBeenCalledTimes(1);
  expect(await db.payoutEntry.count({ where: { customerId: test.owner } })).toBe(2);
  expect(await db.walletAllocationEntry.count({ where: { customerId: test.owner } })).toBe(2);
  expect(await salaryBalance(db, test.owner)).toEqual({ balance: 60_000n, held: 0n, available: 60_000n });
  const payment = {
    providerPaymentId: randomUUID(), reference: randomUUID(), amountMinor: 100_000n,
    paidAt: new Date(), verifiedAt: new Date(), providerCustomerCode: test.owner,
    receiverAccountNumber: "1000000042", payer: demoBankPayer,
  };
  const deliveries = await Promise.all(Array.from({ length: 12 }, () => salary.postDeposit(payment, 100_000n)));
  expect(deliveries.every(outcome => outcome === "posted")).toBe(true);
  expect(await db.salaryReceipt.count({ where: { reference: payment.reference } })).toBe(1);
  expect(await salaryBalance(db, test.owner)).toEqual({ balance: 160_000n, held: 0n, available: 160_000n });
});

it("preserves the unpaid mandate after a label-only rule edit", async () => {
  const test = await payoutFixture();
  const onboarding = createOnboardingService({ ...settings, repository: onboardingRepository(db) });
  const service = createSplitRulesService(db, onboarding);
  const rule = await db.splitRule.findFirstOrThrow({ where: { customerId: test.owner, destinationId: test.beneficiaryId } });
  await service.edit(test.actor, rule.id, {
    revision: rule.revision, destinationId: rule.destinationId, name: "New label", priority: rule.priority,
    allocation: { method: "fixed", currency: "NGN", amountMinor: String(rule.fixedMinor) },
  });
  test.setOutcome(test.response("success"));
  await test.runner.recover(test.owner);
  const run = await test.execution.read(test.actor, test.run.id);
  expect(run.beneficiaryTransferredMinor).toBe("10000");
  expect(run.outcomes[0]).toMatchObject({ ruleName: "Family support", reason: null });
  expect(test.provider.submit).toHaveBeenCalledTimes(1);
});

it.each(["pause", "amend"])("rejects a pending payout after a %s and restore", async change => {
  const test = await payoutFixture();
  const rule = await db.splitRule.findFirstOrThrow({ where: { destinationId: test.beneficiaryId } });
  const revisions = change === "pause" ? [{ status: "paused" }, { status: "active" }]
    : [{ fixedMinor: 11_000n }, { fixedMinor: rule.fixedMinor }];
  for (const revision of revisions) {
    await db.$transaction(async tx => {
      const changed = await tx.splitRule.update({ where: { id: rule.id }, data: { ...revision, revision: { increment: 1 } } });
      await snapshotRule(tx, changed, 1);
    });
  }
  await test.runner.recover(test.owner);
  expect(test.provider.submit).not.toHaveBeenCalled();
  expect((await test.execution.read(test.actor, test.run.id)).outcomes[0].reason).toBe("authorization_changed");
});

it.each([true, false])("keeps a second matching salary reviewable with isSalary=%s", async isSalary => {
  const { actor, deposit } = await fixture();
  const first = await deposit();
  const second = await deposit();
  await salary.review(actor, first.receipt.id, { kind: "classification", isSalary: true });
  const overview = await salary.overview(actor.customerId, true);
  expect(overview).toMatchObject({ balanceMinor: "200000", depositReview: { id: second.receipt.id, reviewReason: "matching_salary" } });
  expect((await runs.receipts(actor, { limit: 20 })).items).toHaveLength(0);
  await salary.review(actor, second.receipt.id, { kind: "classification", isSalary });
  await salary.review(actor, second.receipt.id, { kind: "classification", isSalary });
  expect((await runs.receipts(actor, { limit: 20 })).items.map(row => row.receiptId)).toEqual(isSalary ? [second.receipt.id] : []);
  expect((await salaryBalance(db, actor.customerId)).balance).toBe(200_000n);
  expect(await db.salaryCycle.count({ where: { customerId: actor.customerId } })).toBe(1);
});

it.each(["approved", "reverification_required"])("settles during a KYC check and resumes after %s", async status => {
  const test = await payoutFixture();
  test.setOutcome(test.response("pending"));
  await test.runner.recover(test.owner);
  await db.verificationAttempt.updateMany({ where: { customerId: test.owner }, data: { refreshAt: new Date() } });
  test.setOutcome(test.response("success"));
  await test.runner.enqueue("transfer.success", test.intent.reference);
  await test.runner.recover(test.owner);
  const pending = await test.execution.read(test.actor, test.run.id);
  expect(pending).toMatchObject({ status: "pending", heldMinor: "0", beneficiaryTransferredMinor: "10000", walletAllocatedMinor: "0" });
  expect(pending.outcomes[1].status).toBe("queued");
  await db.verificationAttempt.updateMany({ where: { customerId: test.owner }, data: { refreshAt: null, status } });
  vi.setSystemTime(Date.now() + 60_001);
  const restarted = payoutWorker(otherDb, settings, test.provider, test.encrypt, { enabled: true });
  await Promise.all([restarted.recover(test.owner), test.runner.recover(test.owner)]);
  const finished = await test.execution.read(test.actor, test.run.id);
  expect(finished.walletAllocatedMinor).toBe(status === "approved" ? "30000" : "0");
  expect(finished.outcomes[1].status).toBe(status === "approved" ? "successful" : "skipped");
  expect(test.provider.submit).toHaveBeenCalledTimes(1);
  expect(await db.walletAllocationEntry.count({ where: { customerId: test.owner } })).toBe(status === "approved" ? 2 : 0);
});

it("reconciles a due reversal even if continuation fails, and retries the rolled-back continuation", async () => {
  const test = await payoutFixture();
  test.setOutcome(test.response("pending"));
  await test.runner.recover(test.owner);
  await db.verificationAttempt.updateMany({ where: { customerId: test.owner }, data: { refreshAt: new Date() } });
  test.setOutcome(test.response("success"));
  await test.runner.enqueue("transfer.success", test.intent.reference);
  await test.runner.recover(test.owner);
  vi.setSystemTime(Date.now() + 60_001);
  await db.verificationAttempt.updateMany({ where: { customerId: test.owner }, data: { refreshAt: null } });
  await test.runner.enqueue("transfer.reversed", test.intent.reference);
  test.setOutcome(test.response("reversed"));
  const failure = vi.spyOn(db, "$transaction").mockRejectedValueOnce(Error("Continuation unavailable"));
  try {
    expect(await test.runner.recover(test.owner)).toMatchObject({ resolved: 1, errors: 1 });
  } finally {
    failure.mockRestore();
  }
  expect(await db.payoutEntry.count({ where: { customerId: test.owner } })).toBe(4);
  expect(await db.walletAllocationEntry.count({ where: { customerId: test.owner } })).toBe(0);
  vi.setSystemTime(Date.now() + 60_001);
  await test.runner.recover(test.owner);
  expect(await db.walletAllocationEntry.count({ where: { customerId: test.owner } })).toBe(2);
  expect(test.provider.submit).toHaveBeenCalledTimes(1);
});
