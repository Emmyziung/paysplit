import { randomBytes, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateDatabaseTarget } from "../../database-config.ts";
import { PrismaClient } from "../../generated/prisma/client.ts";
import { createSessionRepository } from "../auth/session.repository.ts";
import { createSessionService, sessionDigest } from "../auth/session.service.ts";
import { recipientEncryption } from "../destinations/recipient-encryption.ts";
import { salaryDeposits } from "./salary-deposits.service.ts";
import { salaryEncryptionScope, salaryRepository } from "./salary.repository.ts";

const url = process.env.DATABASE_URL;
if (!url || process.env.PAY_SPLIT_DATABASE_TARGET !== "test") throw new Error("Use the isolated paysplit_test environment");
validateDatabaseTarget(url, "test");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 4 }) });
const eligibility = { workflows: { NG: randomUUID() }, nigeriaPayments: true };
const encryption = recipientEncryption(randomBytes(32).toString("base64url"));
if (!encryption) throw new Error("Salary fixture encryption is unavailable");
const repository = salaryRepository(db, eligibility, encryption);
const sessionStore = createSessionService(createSessionRepository(db));

async function owner(approved = true) {
  const id = randomUUID();
  const email = `salary-${id}@example.test`;
  await db.customer.create({ data: {
    id, supabaseUserId: randomUUID(), email, country: "NG", phone: "+2348030000042",
    verificationAttempts: { create: { country: "NG", workflowId: eligibility.workflows.NG,
      status: approved ? "approved" : "pending_review", method: "nin" } },
  } });
  const accountNumber = "1000000042";
  const code = `CUS_${id.replaceAll("-", "")}`;
  await db.salaryAccount.create({ data: {
    customerId: id, providerEmail: email, status: "active", activatedAt: new Date("2027-01-15T00:00:00Z"),
    providerCustomerCode: code, providerAccountId: randomUUID(), bankName: "Test Bank", accountLast4: "0042",
    accountDetails: encryption?.encrypt(id, salaryEncryptionScope, { accountName: "Salary Test", accountNumber }),
  } });
  const { credential } = await sessionStore.issue(id, 0);
  const actor = { customerId: id, sessionDigest: sessionDigest(credential), requestId: randomUUID() };
  return {
    actor,
    transfer: () => ({
      providerPaymentId: randomUUID(), reference: randomUUID(), amountMinor: 100_000n, paidAt: new Date("2027-02-03T06:00:00Z"),
      providerCustomerCode: code, receiverAccountNumber: accountNumber,
    }),
  };
}

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-02-03T12:00:00Z") }));
afterEach(() => vi.useRealTimers());
afterAll(() => db.$disconnect());

describe("salary deposits on PostgreSQL", () => {
  it("posts a confirmed transfer once and queues only after salary and month are chosen", async () => {
    const { actor, transfer } = await owner();
    await repository.preferences(actor, { expectedDay: 26, expectedAmountMinor: "100000" });
    const payment = transfer();
    expect(await Promise.all([repository.postDeposit(payment, 100_000n), repository.postDeposit(payment, 100_000n)]))
      .toEqual(["posted", "posted"]);
    const before = await repository.overview(actor.customerId, true);
    expect(before.balanceMinor).toBe("100000");
    expect(before.deposits).toHaveLength(1);
    const receipt = before.deposits[0];
    expect(receipt).toMatchObject({ classification: "unclassified", suggestedSalary: true, splitQueued: false });
    expect(await db.ledgerEntry.count({ where: { receiptId: receipt.id } })).toBe(2);
    await repository.review(actor, receipt.id, { kind: "classification", isSalary: true });
    const awaiting = await repository.overview(actor.customerId, true);
    expect(awaiting.monthReview?.monthChoices).toEqual(["2027-01", "2027-02"]);
    expect(await db.salaryCycle.count({ where: { customerId: actor.customerId } })).toBe(0);
    await Promise.all([
      repository.review(actor, receipt.id, { kind: "month", month: "2027-01" }),
      repository.review(actor, receipt.id, { kind: "month", month: "2027-01" }),
    ]);
    const after = await repository.overview(actor.customerId, true);
    expect(after).toMatchObject({ balanceMinor: "100000", monthReview: null });
    expect(after.deposits[0]).toMatchObject({ selectedMonth: "2027-01", splitQueued: true });
    expect(await db.salaryCycle.findMany({ where: { customerId: actor.customerId }, select: { month: true } }))
      .toEqual([{ month: "2027-01" }]);

    vi.setSystemTime(new Date("2027-02-26T10:00:00Z"));
    const fresh = await sessionStore.issue(actor.customerId, 0);
    actor.sessionDigest = sessionDigest(fresh.credential);
    const february = { ...transfer(), paidAt: new Date("2027-02-26T09:00:00Z") };
    expect(await repository.postDeposit(february, 100_000n)).toBe("posted");
    const februaryReceipt = (await repository.overview(actor.customerId, true)).deposits.find((item) => item.reference === february.reference);
    if (!februaryReceipt) throw new Error("February receipt is missing");
    await repository.review(actor, februaryReceipt.id, { kind: "classification", isSalary: true });
    expect(await db.salaryCycle.findMany({
      where: { customerId: actor.customerId, status: "queued" }, select: { month: true }, orderBy: { month: "asc" },
    })).toEqual([{ month: "2027-01" }, { month: "2027-02" }]);
  });

  it("closes January exactly at payday and waits for explicit February confirmation", async () => {
    const { actor, transfer } = await owner();
    await repository.preferences(actor, { expectedDay: 26, expectedAmountMinor: "100000" });
    await repository.postDeposit(transfer(), 100_000n);
    const view = await repository.overview(actor.customerId, true);
    const id = view.deposits[0].id;
    await repository.review(actor, id, { kind: "classification", isSalary: true });
    vi.setSystemTime(new Date("2027-02-25T23:00:00Z"));
    const fresh = await sessionStore.issue(actor.customerId, 0);
    actor.sessionDigest = sessionDigest(fresh.credential);
    expect((await repository.overview(actor.customerId, true)).monthReview?.monthChoices).toEqual(["2027-02"]);
    expect(await db.salaryCycle.count({ where: { customerId: actor.customerId } })).toBe(0);
    await expect(repository.review(actor, id, { kind: "month", month: "2027-01" })).rejects.toMatchObject({ status: 409 });
    await repository.review(actor, id, { kind: "month", month: "2027-02" });
    const second = transfer();
    await repository.postDeposit(second, second.amountMinor);
    const { deposits } = await repository.overview(actor.customerId, true);
    const secondReceipt = deposits.find((item) => item.reference === second.reference);
    if (!secondReceipt) throw new Error("Second receipt is missing");
    await repository.review(actor, secondReceipt.id, { kind: "classification", isSalary: true });
    const finished = await repository.overview(actor.customerId, true);
    expect(finished).toMatchObject({ balanceMinor: "200000", noSplitMonth: "2027-01", monthReview: null });
    expect(finished.deposits.filter((deposit) => deposit.splitQueued)).toHaveLength(1);
  });

  it("keeps unmatched, unauthorized and declined transfers outside split eligibility", async () => {
    const { actor, transfer } = await owner();
    const outsider = await owner(false);
    const payment = transfer();
    expect(await repository.postDeposit({ ...payment, receiverAccountNumber: "1000000043" }, 100_000n)).toBe("payment_mismatch");
    expect(await repository.postDeposit(outsider.transfer(), 100_000n)).toBe("ineligible");
    expect((await repository.overview(actor.customerId, true)).balanceMinor).toBe("0");
    await repository.postDeposit(payment, null);
    const receipt = (await repository.overview(actor.customerId, true)).deposits[0];
    await expect(repository.review(outsider.actor, receipt.id, { kind: "classification", isSalary: true }))
      .rejects.toMatchObject({ status: 404 });
    await repository.review(actor, receipt.id, { kind: "classification", isSalary: false });
    const after = await repository.overview(actor.customerId, true);
    expect(after).toMatchObject({ balanceMinor: "100000", monthReview: null });
    expect(after.deposits[0]).toMatchObject({ classification: "not_salary", splitQueued: false });
    await expect(db.ledgerEntry.deleteMany({ where: { receiptId: receipt.id } })).rejects.toThrow(/immutable/i);
  });

  it("recovers a missing callback and retries a pending provider result with one posting", async () => {
    const { actor, transfer } = await owner();
    const payment = transfer();
    await db.salaryScan.update({
      where: { id: 1 }, data: { dueAt: new Date(0), through: payment.paidAt, windowEnd: null, page: 1 },
    });
    const provider = {
      provision: vi.fn(),
      listDeposits: vi.fn().mockResolvedValue({
        deposits: [{ reference: payment.reference, amount: Number(payment.amountMinor) }], hasMore: false,
      }),
      verify: vi.fn().mockResolvedValueOnce("pending").mockResolvedValue(payment),
    };
    const firstWorker = salaryDeposits(db, repository, provider);
    await firstWorker.recover();
    const pending = await db.salaryDepositCheck.findUniqueOrThrow({ where: { reference: payment.reference } });
    expect(pending).toMatchObject({ status: "pending", attempts: 1 });
    expect((await repository.overview(actor.customerId, true)).balanceMinor).toBe("0");

    vi.setSystemTime(new Date(pending.dueAt.getTime() + 1));
    const restartedWorker = salaryDeposits(db, repository, provider);
    await restartedWorker.recover();
    await restartedWorker.enqueue(payment.reference, 100_000);
    await restartedWorker.recover();
    expect(provider.verify).toHaveBeenCalledTimes(2);
    expect((await repository.overview(actor.customerId, true))).toMatchObject({ balanceMinor: "100000" });
    expect(await db.salaryReceipt.count({ where: { reference: payment.reference } })).toBe(1);
    expect(await db.salaryCycle.count({ where: { customerId: actor.customerId } })).toBe(0);
  });

  it("rejects a journal with no balanced entries at commit", async () => {
    const { actor, transfer } = await owner();
    const payment = transfer();
    await expect(db.$transaction(async (tx) => {
      const receipt = await tx.salaryReceipt.create({ data: {
        customerId: actor.customerId, reference: payment.reference, providerPaymentId: payment.providerPaymentId,
        amountMinor: payment.amountMinor, paidAt: payment.paidAt, arrivalMonth: "2027-02", currency: "NGN",
      } });
      await tx.ledgerJournal.create({ data: { receiptId: receipt.id, customerId: actor.customerId, currency: "NGN" } });
    })).rejects.toThrow();
    expect(await db.salaryReceipt.count({ where: { reference: payment.reference } })).toBe(0);
  });
});
