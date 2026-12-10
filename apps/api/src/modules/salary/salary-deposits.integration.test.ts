import { randomBytes, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateDatabaseTarget } from "../../database-config.ts";
import { demoBankPayer, SalaryProviderError } from "../../infrastructure/payments/paystack-salary.ts";
import { PrismaClient } from "../../generated/prisma/client.ts";
import { createSessionRepository } from "../auth/session.repository.ts";
import { createSessionService, sessionDigest } from "../auth/session.service.ts";
import { recipientEncryption } from "../destinations/recipient-encryption.ts";
import { salaryDeposits } from "./salary-deposits.service.ts";
import { salaryPayerMatcher } from "./salary-payer.ts";
import { salaryEncryptionScope, salaryRepository } from "./salary.repository.ts";

const url = process.env.DATABASE_URL;
if (!url || process.env.PAY_SPLIT_DATABASE_TARGET !== "test") throw new Error("Use the isolated paysplit_test environment");
validateDatabaseTarget(url, "test");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 4 }) });
const eligibility = { workflows: { NG: randomUUID() }, nigeriaPayments: true };
const encryption = recipientEncryption(randomBytes(32).toString("base64url"));
if (!encryption) throw new Error("Salary fixture encryption is unavailable");
const repository = salaryRepository(db, eligibility, encryption, salaryPayerMatcher(randomBytes(32).toString("base64url")), demoBankPayer);
const sessionStore = createSessionService(createSessionRepository(db));

async function owner(approved = true, historicalPayday = true) {
  const id = randomUUID();
  const email = `salary-${id}@example.test`;
  await db.customer.create({ data: {
    id, supabaseUserId: randomUUID(), email, country: "NG", phone: "+2348030000042",
    verificationAttempts: { create: { country: "NG", workflowId: eligibility.workflows.NG,
      reviewedAt: new Date(), status: approved ? "approved" : "pending_review", method: "nin" } },
  } });
  const accountNumber = "1000000042";
  const code = `CUS_${id.replaceAll("-", "")}`;
  await db.salaryAccount.create({ data: {
    customerId: id, providerEmail: email, status: "active", activatedAt: new Date("2027-01-15T00:00:00Z"),
    providerCustomerCode: code, providerAccountId: randomUUID(), bankName: "Test Bank", accountLast4: "0042",
    accountDetails: encryption?.encrypt(id, salaryEncryptionScope, { accountName: "Salary Test", accountNumber }),
  } });
  if (historicalPayday) {
    await db.salaryPaydayChange.create({ data: { customerId: id, effectiveAt: new Date("2027-01-15T00:00:00Z"), day: 26 } });
  }
  const { credential } = await sessionStore.issue(id, 0);
  const actor = { customerId: id, sessionDigest: sessionDigest(credential), requestId: randomUUID() };
  return {
    actor,
    transfer: () => ({
      providerPaymentId: randomUUID(), reference: randomUUID(), amountMinor: 100_000n, paidAt: new Date("2027-02-03T06:00:00Z"),
      providerCustomerCode: code, receiverAccountNumber: accountNumber, verifiedAt: new Date(), payer: demoBankPayer,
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
    expect(receipt).toMatchObject({ classification: "unclassified", reviewReason: "first_salary", splitQueued: false });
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
    await db.verificationAttempt.updateMany({ where: { customerId: actor.customerId }, data: { reviewedAt: new Date() } });
    const fresh = await sessionStore.issue(actor.customerId, 0);
    actor.sessionDigest = sessionDigest(fresh.credential);
    const february = { ...transfer(), paidAt: new Date("2027-02-26T09:00:00Z") };
    expect(await repository.postDeposit(february, 100_000n)).toBe("posted");
    const februaryReceipt = (await repository.overview(actor.customerId, true)).deposits.find((item) => item.reference === february.reference);
    if (!februaryReceipt) throw new Error("February receipt is missing");
    expect(februaryReceipt).toMatchObject({ classification: "salary", splitQueued: true });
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
    await db.verificationAttempt.updateMany({ where: { customerId: actor.customerId }, data: { reviewedAt: new Date() } });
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
    expect(secondReceipt).toMatchObject({ classification: "salary", splitQueued: false });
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
    await expect(db.ledgerEntry.deleteMany({ where: { receiptId: receipt.id } })).rejects.toThrow(/immutable|permission denied/i);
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

  it("learns a payer, restricts prompts, accepts a confirmed raise and resets the employer", async () => {
    const { actor, transfer } = await owner(true, false);
    await repository.preferences(actor, { expectedDay: null, expectedAmountMinor: "100000", employerName: "Example Employer" });
    const otherPayer = { ...demoBankPayer, accountNumber: "0012345678", bankName: "Another Bank" };
    const receive = async (payment: ReturnType<typeof transfer>) => {
      expect(await repository.postDeposit(payment, payment.amountMinor)).toBe("posted");
      const view = await repository.overview(actor.customerId, true);
      const found = view.deposits.find((item) => item.reference === payment.reference);
      if (!found) throw new Error("Receipt is missing");
      return found;
    };

    const unmatched = await receive({ ...transfer(), amountMinor: 123_000n });
    expect(unmatched.reviewReason).toBeNull();
    expect((await repository.overview(actor.customerId, true)).depositReview).toBeNull();
    await expect(repository.review(actor, unmatched.id, { kind: "classification", isSalary: true })).rejects.toMatchObject({ status: 409 });
    const first = await receive(transfer());
    expect(first.reviewReason).toBe("first_salary");
    expect((await repository.overview(actor.customerId, true, first.id)).depositReview?.id).toBe(first.id);
    await repository.review(actor, first.id, { kind: "classification", isSalary: true });
    expect((await repository.overview(actor.customerId, true)).savedPayerBankName).toBe("Demo Bank");
    expect(await receive(transfer())).toMatchObject({ classification: "salary", reviewReason: null, splitQueued: false });
    expect(await receive({ ...transfer(), payer: otherPayer })).toMatchObject({ classification: "unclassified", reviewReason: null });

    const raise = await receive({ ...transfer(), amountMinor: 120_000n });
    expect(raise.reviewReason).toBe("pay_change");
    expect((await repository.overview(actor.customerId, true)).depositReview?.id).toBe(raise.id);
    await repository.review(actor, raise.id, { kind: "pay_change", isSalary: true });
    expect((await repository.overview(actor.customerId, true)).preferences).toMatchObject({
      expectedAmountMinor: "120000", employerName: "Example Employer",
    });
    expect(await receive({ ...transfer(), amountMinor: 120_000n })).toMatchObject({ classification: "salary", reviewReason: null });

    await repository.clearPayer(actor);
    expect(await repository.overview(actor.customerId, true)).toMatchObject({
      savedPayerBankName: null, preferences: { employerName: null, expectedAmountMinor: "120000" },
    });
    const newEmployer = await receive({ ...transfer(), payer: otherPayer, amountMinor: 120_000n });
    expect(newEmployer.reviewReason).toBe("first_salary");
    await repository.review(actor, newEmployer.id, { kind: "classification", isSalary: true });
    expect((await repository.overview(actor.customerId, true)).savedPayerBankName).toBe("Another Bank");
    expect(await db.salaryCycle.count({ where: { customerId: actor.customerId } })).toBe(1);
  });

  it("preserves payment and verification times and assigns the actual credit month", async () => {
    const { actor, transfer } = await owner(true, false);
    await repository.preferences(actor, { expectedDay: 26, expectedAmountMinor: null });
    vi.setSystemTime(new Date("2027-04-04T09:10:00Z"));
    await db.verificationAttempt.updateMany({ where: { customerId: actor.customerId }, data: { reviewedAt: new Date() } });
    const fresh = await sessionStore.issue(actor.customerId, 0);
    actor.sessionDigest = sessionDigest(fresh.credential);
    const paidAt = new Date("2027-01-20T08:01:00Z");
    const verifiedAt = new Date("2027-04-04T09:05:00Z");
    const payment = { ...transfer(), paidAt, verifiedAt };
    await repository.postDeposit(payment, payment.amountMinor);
    const saved = await db.salaryReceipt.findUniqueOrThrow({ where: { reference: payment.reference }, include: { journal: true } });
    expect(saved).toMatchObject({
      paidAt, verifiedAt, creditedAt: new Date(), arrivalMonth: "2027-04", journal: { postedAt: new Date() },
    });
    await repository.review(actor, saved.id, { kind: "classification", isSalary: true });
    expect((await repository.overview(actor.customerId, true)).monthReview?.monthChoices).toEqual(["2027-03", "2027-04"]);
    await repository.review(actor, saved.id, { kind: "month", month: "2027-04" });
    const result = await repository.overview(actor.customerId, true);
    expect(result.preferences.expectedAmountMinor).toBe("100000");
    expect(result.deposits[0]).toMatchObject({ paidAt: paidAt.toISOString(), selectedMonth: "2027-04", splitQueued: true });
  });

  it("offers no previous month when payday was first set after that month", async () => {
    const { actor, transfer } = await owner(true, false);
    await repository.preferences(actor, { expectedDay: 26, expectedAmountMinor: "100000" });
    await repository.postDeposit(transfer(), 100_000n);
    const first = (await repository.overview(actor.customerId, true)).deposits[0];
    await repository.review(actor, first.id, { kind: "classification", isSalary: true });
    const result = await repository.overview(actor.customerId, true);
    expect(result.monthReview).toBeNull();
    expect(result.deposits[0]).toMatchObject({ selectedMonth: "2027-02", splitQueued: true });
  });

  it("keeps expired cycles closed when a customer confirms a much older credited receipt", async () => {
    const { actor, transfer } = await owner();
    await repository.preferences(actor, { expectedDay: 26, expectedAmountMinor: "100000" });
    await repository.postDeposit(transfer(), 100_000n);
    let view = await repository.overview(actor.customerId, true);
    await repository.review(actor, view.deposits[0].id, { kind: "classification", isSalary: true });
    vi.setSystemTime(new Date("2027-04-04T10:00:00Z"));
    await db.verificationAttempt.updateMany({ where: { customerId: actor.customerId }, data: { reviewedAt: new Date() } });
    const fresh = await sessionStore.issue(actor.customerId, 0);
    actor.sessionDigest = sessionDigest(fresh.credential);

    view = await repository.overview(actor.customerId, true);
    expect(view.monthReview?.monthChoices).toEqual(["2027-02"]);
    await repository.review(actor, view.deposits[0].id, { kind: "month", month: "2027-02" });
    expect(await db.salaryCycle.count({ where: { customerId: actor.customerId, status: "queued" } })).toBe(0);
  });

  it("cannot reopen the prior month by moving an already passed payday", async () => {
    const { actor, transfer } = await owner();
    vi.setSystemTime(new Date("2027-02-01T10:00:00Z"));
    await db.verificationAttempt.updateMany({ where: { customerId: actor.customerId }, data: { reviewedAt: new Date() } });
    actor.sessionDigest = sessionDigest((await sessionStore.issue(actor.customerId, 0)).credential);
    await repository.preferences(actor, { expectedDay: 5, expectedAmountMinor: "100000" });
    vi.setSystemTime(new Date("2027-02-08T10:00:00Z"));
    await db.verificationAttempt.updateMany({ where: { customerId: actor.customerId }, data: { reviewedAt: new Date() } });
    actor.sessionDigest = sessionDigest((await sessionStore.issue(actor.customerId, 0)).credential);
    await repository.preferences(actor, { expectedDay: 26, expectedAmountMinor: "100000" });
    const payment = { ...transfer(), paidAt: new Date("2027-02-08T09:00:00Z") };
    await repository.postDeposit(payment, 100_000n);
    const view = await repository.overview(actor.customerId, true);
    await repository.review(actor, view.deposits[0].id, { kind: "classification", isSalary: true });
    expect((await repository.overview(actor.customerId, true)).deposits[0]).toMatchObject({
      selectedMonth: "2027-02", splitQueued: true,
    });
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

it("recovers a verified deposit by cron alone after eleven unsuccessful lookups", async () => {
  const { actor, transfer } = await owner(true, false);
  const payment = transfer();
  const provider = {
    provision: vi.fn(), verify: vi.fn().mockRejectedValue(Error("Temporary outage")),
    listDeposits: vi.fn().mockResolvedValue({ deposits: [], hasMore: false }),
  };
  const worker = salaryDeposits(db, repository, provider);
  await worker.enqueue(payment.reference, Number(payment.amountMinor));
  const check = () => db.salaryDepositCheck.findUniqueOrThrow({ where: { reference: payment.reference } });
  for (let attempt = 1; attempt <= 11; attempt++) {
    await worker.recover();
    const saved = await check();
    expect(saved).toMatchObject({ status: "pending", attempts: attempt });
    if (attempt === 11) expect(saved.dueAt.getTime() - Date.now()).toBe(6 * 3_600_000);
    vi.setSystemTime(saved.dueAt);
  }
  provider.verify.mockResolvedValue(payment);
  await worker.recover();
  expect((await check()).status).toBe("done");
  expect(await db.salaryReceipt.count({ where: { customerId: actor.customerId } })).toBe(1);
  expect((await repository.overview(actor.customerId, true)).balanceMinor).toBe("100000");
});

it.each(["rejected", "mismatch"] as const)("keeps %s evidence in exception through duplicate delivery", async outcome => {
  const { transfer } = await owner();
  const payment = transfer();
  const provider = {
    provision: vi.fn(), verify: vi.fn().mockRejectedValue(new SalaryProviderError(outcome)),
    listDeposits: vi.fn().mockResolvedValue({ deposits: [], hasMore: false }),
  };
  const worker = salaryDeposits(db, repository, provider);
  await worker.enqueue(payment.reference, Number(payment.amountMinor));
  await worker.recover();
  await worker.enqueue(payment.reference, Number(payment.amountMinor));
  await worker.recover();
  expect(await db.salaryDepositCheck.findUnique({ where: { reference: payment.reference } }))
    .toMatchObject({ status: "exception", attempts: 1, reason: outcome === "mismatch" ? "payment_mismatch" : "provider_rejected" });
  expect(await db.salaryReceipt.count({ where: { reference: payment.reference } })).toBe(0);
});
