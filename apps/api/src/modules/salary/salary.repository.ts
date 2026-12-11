import {
  salaryAccountView, salaryDeposit,
  type SalaryAccountView, type SalaryDepositReview, type SalaryPreferences,
} from "@paysplit/contracts/salary-account";
import type { Prisma, PrismaClient, SalaryPreference, SalaryReceipt } from "../../generated/prisma/client.ts";
import type { VerifiedSalaryFailure, VerifiedSalaryTransfer } from "../../infrastructure/payments/paystack-salary.ts";
import { AuthError } from "../auth/auth.errors.ts";
import { failAdminPayIn, linkAdminPayIn } from "../admin/admin-payins.repository.ts";
import { lockedEligibility, type EligibilitySettings } from "../destinations/configuration-eligibility.ts";
import { configurationWrite, type ConfigurationActor } from "../destinations/destinations.repository.ts";
import type { recipientEncryption } from "../destinations/recipient-encryption.ts";
import { enqueueNotice } from "../notifications/events.ts";
import { enqueueAdditionalSalary } from "../notifications/split-notices.ts";
import { flagLateClosureFunds } from "../customer-settings/closure-state.ts";
import { awaitedPayday, paymentMonth, priorMonthCutoff, salaryForecast, shiftMonth, type PaydaySetting } from "./salary-calendar.ts";

import { salaryBalance } from "../split-execution/ledger-balances.ts";
import { lockSplitCustomer } from "../split-execution/split-progress.ts";
import { salaryDecision, type PayerMatcher, type SalaryPayer } from "./salary-payer.ts";

export const salaryEncryptionScope = "salary:test-bank";
const pageSize = 20;
type Encryption = ReturnType<typeof recipientEncryption>;

function monthChoices(receipt: SalaryReceipt, priorAwaited: boolean, now: Date) {
  if (receipt.classification !== "salary" || receipt.selectedMonth || !receipt.previousMonthCutoff || !receipt.previousMonth) return [];
  const priorOpen = now < receipt.previousMonthCutoff && priorAwaited
    && receipt.previousMonth === shiftMonth(receipt.arrivalMonth, -1);
  return priorOpen ? [receipt.previousMonth, receipt.arrivalMonth] : [receipt.arrivalMonth];
}

async function paydayHistory(tx: Prisma.TransactionClient, customerId: string) {
  return tx.salaryPaydayChange.findMany({
    where: { customerId }, orderBy: { effectiveAt: "asc" }, select: { effectiveAt: true, day: true },
  });
}

function hasPriorOption(receipt: SalaryReceipt, settled: ReadonlySet<string>, history: PaydaySetting[], activatedAt: Date | null) {
  const month = receipt.previousMonth;
  return Boolean(month && !settled.has(month) && awaitedPayday(month, history, activatedAt, receipt.creditedAt));
}

async function assignMonth(
  tx: Prisma.TransactionClient, receipt: SalaryReceipt, month: string, now: Date, open: boolean, closePrior: boolean,
) {
  if (closePrior && receipt.previousMonth && month === receipt.arrivalMonth) {
    await tx.salaryCycle.createMany({
      data: { customerId: receipt.customerId, month: receipt.previousMonth, status: "no_split" }, skipDuplicates: true,
    });
  }
  await tx.salaryReceipt.update({ where: { id: receipt.id }, data: { selectedMonth: month, reviewedAt: now } });
  if (open) {
    const queued = await tx.salaryCycle.createMany({
      data: { customerId: receipt.customerId, month, receiptId: receipt.id, status: "queued", createdAt: now }, skipDuplicates: true,
    });
    if (queued.count) return;
  }
  const running = await tx.splitExecution.findFirst({
    where: { customerId: receipt.customerId, month, trigger: "automatic", receiptId: { not: receipt.id } },
    select: { id: true },
  });
  if (running) {
    await enqueueAdditionalSalary(tx, receipt.customerId, receipt.id, now);
  }
}

function creditedCycleOpen(
  receipt: SalaryReceipt, now: Date, preferences: SalaryPreference | null, history: PaydaySetting[], activatedAt: Date | null,
) {
  const current = paymentMonth(now);
  if (receipt.arrivalMonth === current) return true;
  return receipt.arrivalMonth === shiftMonth(current, -1)
    && Boolean(priorMonthCutoff(current, preferences?.expectedDay ?? null, now))
    && !awaitedPayday(current, history, activatedAt, now)
    && Boolean(awaitedPayday(receipt.arrivalMonth, history, activatedAt, now));
}

async function pendingMonth(tx: Prisma.TransactionClient, customerId: string) {
  return tx.salaryReceipt.findFirst({
    where: { customerId, classification: "salary", selectedMonth: null, previousMonth: { not: null } },
    orderBy: [{ creditedAt: "asc" }, { id: "asc" }],
  });
}

export function salaryRepository(
  db: PrismaClient, eligibility: EligibilitySettings, encryption: Encryption, matcher?: PayerMatcher, legacyPayer?: SalaryPayer,
) {
  function receiptPayer(receipt: SalaryReceipt) {
    if (receipt.payerId && receipt.payerBankName) return { payerId: receipt.payerId, payerBankName: receipt.payerBankName };
    // All receipts from before this migration were verified through the single Demo Bank sender.
    return receipt.verifiedAt === null && legacyPayer ? matcher?.(receipt.customerId, legacyPayer) : undefined;
  }

  function reviewReason(receipt: SalaryReceipt, preferences: SalaryPreference | null) {
    if (receipt.classification !== "unclassified") return null;
    const expected = preferences?.expectedAmountMinor ?? null;
    const result = salaryDecision(preferences?.payerId ?? null, expected, receiptPayer(receipt)?.payerId ?? null, receipt.amountMinor);
    if (result === "automatic" && receipt.verifiedAt && receipt.payerId &&
        (receipt.reviewReason === "first_salary" || receipt.reviewReason === "pay_change")) return "matching_salary";
    if (result === "first_salary" && (receipt.reviewReason === result || receipt.verifiedAt === null)) return result;
    if (result === "pay_change" && receipt.reviewReason === result && receipt.reviewExpectedMinor === expected) return result;
    return null;
  }

  function pendingClassification(tx: Prisma.TransactionClient, customerId: string, preferences: SalaryPreference | null) {
    const expected = preferences?.expectedAmountMinor ?? null;
    const savedPayer = preferences?.payerId;
    const canReadLegacy = Boolean(legacyPayer && matcher);
    return tx.salaryReceipt.findFirst({
      where: {
        customerId,
        classification: "unclassified",
        ...(savedPayer ? {
          payerId: savedPayer,
          payerBankName: { not: null },
          OR: [
            { reviewReason: "pay_change", reviewExpectedMinor: expected, ...(expected === null ? {} : { amountMinor: { not: expected } }) },
            ...(expected === null ? [] : [{ reviewReason: { in: ["first_salary", "pay_change"] }, verifiedAt: { not: null }, amountMinor: expected }]),
          ],
        } : {
          ...(expected === null ? {} : { amountMinor: expected }),
          OR: [
            { reviewReason: "first_salary", payerId: { not: null }, payerBankName: { not: null } },
            ...(canReadLegacy ? [{ verifiedAt: null }] : []),
          ],
        }),
      },
      orderBy: [{ creditedAt: "asc" }, { id: "asc" }],
    });
  }

  function depositView(
    receipt: SalaryReceipt & { cycle?: { receiptId: string | null; status: string } | null }, reason: ReturnType<typeof reviewReason>, choices: string[],
  ) {
    return salaryDeposit.parse({
      id: receipt.id, reference: receipt.reference, amountMinor: String(receipt.amountMinor), paidAt: receipt.paidAt.toISOString(),
      classification: receipt.classification, reviewReason: reason, selectedMonth: receipt.selectedMonth,
      splitQueued: receipt.cycle?.status === "queued", monthChoices: choices,
    });
  }

  return {
    overview(customerId: string, enabled: boolean, after?: string): Promise<SalaryAccountView> {
      return db.$transaction(async (tx) => {
        const now = new Date();
        const access = await lockedEligibility(tx, customerId, eligibility, now);
        const account = await tx.salaryAccount.findUnique({ where: { customerId } });
        const preferences = await tx.salaryPreference.findUnique({ where: { customerId } });
        const cycles = await tx.salaryCycle.findMany({ where: { customerId }, select: { month: true, status: true } });
        const settled = new Set(cycles.map((cycle) => cycle.month));
        const history = await paydayHistory(tx, customerId);
        const canReview = access.provisionSalaryAccount && enabled && account?.status === "active";
        const pending = canReview ? await pendingMonth(tx, customerId) : null;
        const unclassified = canReview && !pending ? await pendingClassification(tx, customerId, preferences) : null;
        if (after && !await tx.salaryReceipt.findFirst({ where: { id: after, customerId }, select: { id: true } })) {
          throw new AuthError("RESOURCE_NOT_FOUND");
        }
        const receipts = await tx.salaryReceipt.findMany({
          where: { customerId }, include: { cycle: { select: { receiptId: true, status: true } } }, take: pageSize + 1,
          orderBy: [{ paidAt: "desc" }, { id: "desc" }], ...(after ? { cursor: { id: after }, skip: 1 } : {}),
        });
        const balance = await salaryBalance(tx, customerId);
        const day = preferences?.expectedDay ?? null;
        const forecast = salaryForecast(now, day, settled);
        const currentMonth = paymentMonth(now);
        const previousMonth = shiftMonth(currentMonth, -1);
        const currentDue = awaitedPayday(currentMonth, history, account?.activatedAt ?? null, now);
        const awaitingDate = day === null ? null : currentDue
          ? (settled.has(currentMonth) ? null : currentDue)
          : (!settled.has(previousMonth) && priorMonthCutoff(currentMonth, day, now)
            ? awaitedPayday(previousMonth, history, account?.activatedAt ?? null, now) : null);
        const viewDeposit = (receipt: SalaryReceipt & { cycle?: { receiptId: string | null; status: string } | null }) => depositView(
          receipt, reviewReason(receipt, preferences),
          monthChoices(receipt, hasPriorOption(receipt, settled, history, account?.activatedAt ?? null), now),
        );
        return salaryAccountView.parse({
          status: !access.provisionSalaryAccount ? "restricted" : !enabled ? "unavailable" : account?.status ?? "pending",
          preferences: {
            expectedDay: preferences?.expectedDay ?? null,
            expectedAmountMinor: preferences?.expectedAmountMinor ? String(preferences.expectedAmountMinor) : null,
            employerName: preferences?.employerName ?? null,
          },
          ...forecast,
          awaitingDate,
          savedPayerBankName: preferences?.payerBankName ?? null,
          currency: "NGN", balanceMinor: String(balance.balance), heldMinor: String(balance.held), availableMinor: String(balance.available),
          account: access.provisionSalaryAccount && account?.status === "active"
            ? { bankName: account.bankName, last4: account.accountLast4 } : null,
          noSplitMonth: cycles.filter((cycle) => cycle.status === "no_split").map((cycle) => cycle.month).sort().at(-1) ?? null,
          monthReview: pending ? viewDeposit(pending) : null,
          depositReview: unclassified ? viewDeposit(unclassified) : null,
          deposits: receipts.slice(0, pageSize).map(viewDeposit),
          nextCursor: receipts.length > pageSize ? receipts[pageSize - 1]?.id : null,
        });
      }, { isolationLevel: "RepeatableRead" });
    },

    details(actor: ConfigurationActor) {
      return configurationWrite(db, actor, async (tx, now) => {
        if (!(await lockedEligibility(tx, actor.customerId, eligibility, now)).provisionSalaryAccount) {
          throw new AuthError("CAPABILITY_DENIED");
        }
        const account = await tx.salaryAccount.findUnique({ where: { customerId: actor.customerId } });
        if (account?.status !== "active" || !account.accountDetails || !account.bankName) throw new AuthError("RESOURCE_NOT_FOUND");
        if (!encryption) throw new AuthError("CONFIGURATION_UNAVAILABLE");
        return { ...encryption.decrypt(actor.customerId, salaryEncryptionScope, account.accountDetails), bankName: account.bankName };
      });
    },

    preferences(actor: ConfigurationActor, input: SalaryPreferences) {
      const data = {
        expectedDay: input.expectedDay,
        expectedAmountMinor: input.expectedAmountMinor ? BigInt(input.expectedAmountMinor) : null,
        ...(input.employerName === undefined ? {} : { employerName: input.employerName }),
      };
      return configurationWrite(db, actor, async (tx, now) => {
        const prior = await tx.salaryPreference.findUnique({ where: { customerId: actor.customerId } });
        await tx.salaryPreference.upsert({
          where: { customerId: actor.customerId }, create: { customerId: actor.customerId, ...data }, update: data,
        });
        if ((prior?.expectedDay ?? null) !== data.expectedDay) {
          await tx.salaryPaydayChange.upsert({
            where: { customerId_effectiveAt: { customerId: actor.customerId, effectiveAt: now } },
            create: { customerId: actor.customerId, effectiveAt: now, day: data.expectedDay },
            update: { day: data.expectedDay },
          });
        }
      });
    },

    clearPayer(actor: ConfigurationActor) {
      return configurationWrite(db, actor, (tx) => tx.salaryPreference.updateMany({
        where: { customerId: actor.customerId }, data: { employerName: null, payerId: null, payerBankName: null },
      }));
    },

    retry(actor: ConfigurationActor) {
      return configurationWrite(db, actor, async (tx, now) => {
        if (!(await lockedEligibility(tx, actor.customerId, eligibility, now)).provisionSalaryAccount) {
          throw new AuthError("CAPABILITY_DENIED");
        }
        await tx.salaryAccount.updateMany({
          where: { customerId: actor.customerId, status: "failed" }, data: { status: "pending", dueAt: now, attempts: 0 },
        });
      });
    },

    async recordFailedPayIn(tx: Prisma.TransactionClient, failure: VerifiedSalaryFailure, expectedAmount: bigint | null) {
      const now = new Date();
      if (!encryption || failure.attemptedAt > now || (expectedAmount !== null && failure.amountMinor !== expectedAmount)) return;
      const candidate = await tx.salaryAccount.findUnique({ where: { providerCustomerCode: failure.providerCustomerCode },
        select: { customerId: true } });
      if (!candidate || !await lockSplitCustomer(tx, candidate.customerId)) return;
      const account = await tx.salaryAccount.findUniqueOrThrow({ where: { customerId: candidate.customerId } });
      if (account.status !== "active" || account.providerCustomerCode !== failure.providerCustomerCode ||
          !account.activatedAt || failure.attemptedAt < account.activatedAt || !account.accountDetails || !account.providerAccountId ||
          encryption.decrypt(account.customerId, salaryEncryptionScope, account.accountDetails).accountNumber !== failure.receiverAccountNumber) return;
      const receipt = await tx.salaryReceipt.findFirst({ where: {
        OR: [{ providerPaymentId: failure.providerPaymentId }, { reference: failure.reference }],
      }, select: { id: true } });
      if (!receipt) await failAdminPayIn(tx, account.customerId, account.providerAccountId, failure, now);
    },

    postDeposit(payment: VerifiedSalaryTransfer, expectedAmount: bigint | null) {
      return db.$transaction(async (tx) => {
        const candidate = await tx.salaryAccount.findUnique({ where: { providerCustomerCode: payment.providerCustomerCode } });
        if (!candidate) return "unknown_assignment";
        const [owner] = await tx.$queryRaw<{ id: string; disabledAt: Date | null; recoveryPendingAt: Date | null }[]>`
          SELECT id, "disabledAt", "recoveryPendingAt" FROM "sandbox"."Customer" WHERE id = ${candidate.customerId}::uuid
          FOR UPDATE
        `;
        if (!owner) return "ineligible";
        const account = await tx.salaryAccount.findUniqueOrThrow({ where: { customerId: owner.id } });
        const closing = account.closureRequestedAt !== null;
        if (!closing && (owner.disabledAt || owner.recoveryPendingAt)) return "ineligible";
        if (!account.accountDetails || !encryption || account.status !== "active" ||
            account.providerCustomerCode !== payment.providerCustomerCode ||
            encryption.decrypt(owner.id, salaryEncryptionScope, account.accountDetails).accountNumber !== payment.receiverAccountNumber ||
            (expectedAmount !== null && expectedAmount !== payment.amountMinor)) return "payment_mismatch";

        const existing = await tx.salaryReceipt.findFirst({ where: {
          OR: [{ providerPaymentId: payment.providerPaymentId }, { reference: payment.reference }],
        } });
        if (existing) {
          return existing.customerId === owner.id && existing.amountMinor === payment.amountMinor &&
            existing.providerPaymentId === payment.providerPaymentId && existing.reference === payment.reference &&
            existing.paidAt.getTime() === payment.paidAt.getTime() ? "posted" : "payment_mismatch";
        }
        const now = new Date();
        if (!account.activatedAt || payment.paidAt < account.activatedAt || payment.paidAt > now) return "payment_outside_assignment";
        if (!closing) {
          const access = await lockedEligibility(tx, owner.id, eligibility, now);
          if (!access.provisionSalaryAccount) return access.checking ? "pending" : "ineligible";
        }

        const preferences = await tx.salaryPreference.findUnique({ where: { customerId: owner.id } });
        const creditedAt = new Date();
        const arrivalMonth = paymentMonth(creditedAt);
        const previousMonth = shiftMonth(arrivalMonth, -1);
        const prior = await tx.salaryCycle.findUnique({ where: { customerId_month: { customerId: owner.id, month: previousMonth } } });
        const potentialCutoff = prior ? null : priorMonthCutoff(arrivalMonth, preferences?.expectedDay ?? null, creditedAt);
        const history = potentialCutoff ? await paydayHistory(tx, owner.id) : [];
        const cutoff = potentialCutoff && !awaitedPayday(arrivalMonth, history, account.activatedAt, creditedAt)
          && awaitedPayday(previousMonth, history, account.activatedAt, creditedAt) ? potentialCutoff : null;
        const payer = matcher?.(owner.id, payment.payer);
        const expected = preferences?.expectedAmountMinor ?? null;
        const decision = closing ? null : salaryDecision(preferences?.payerId ?? null, expected, payer?.payerId ?? null, payment.amountMinor);
        const automatic = decision === "automatic";
        const receipt = await tx.salaryReceipt.create({ data: {
          customerId: owner.id, providerPaymentId: payment.providerPaymentId, reference: payment.reference, paidAt: payment.paidAt,
          verifiedAt: payment.verifiedAt, creditedAt, ...(payer ?? {}), amountMinor: payment.amountMinor, currency: "NGN",
          classification: automatic ? "salary" : "unclassified",
          reviewReason: automatic ? null : decision, reviewExpectedMinor: expected,
          arrivalMonth, previousMonth: cutoff ? previousMonth : null, previousMonthCutoff: cutoff,
        } });
        await tx.$executeRaw`SELECT "sandbox"."post_salary_receipt"(${receipt.id}::uuid)`;
        await linkAdminPayIn(tx, receipt, account.providerAccountId);
        if (closing) await flagLateClosureFunds(tx, { customerId: owner.id, subjectId: receipt.id, now: creditedAt });
        if (automatic) {
          await enqueueNotice(tx, { customerId: owner.id, kind: "salary_received", eventKey: receipt.id, resourceId: receipt.id, createdAt: creditedAt });
          if (!cutoff) await assignMonth(tx, receipt, arrivalMonth, creditedAt, true, false);
        }
        return "posted";
      });
    },

    review(actor: ConfigurationActor, receiptId: string, input: SalaryDepositReview) {
      return configurationWrite(db, actor, async (tx, now) => {
        const receipt = await tx.salaryReceipt.findFirst({ where: { id: receiptId, customerId: actor.customerId } });
        if (!receipt) throw new AuthError("RESOURCE_NOT_FOUND");
        if (!(await lockedEligibility(tx, actor.customerId, eligibility, now)).provisionSalaryAccount) {
          throw new AuthError("CAPABILITY_DENIED");
        }
        if (input.kind !== "month" && receipt.classification === (input.isSalary ? "salary" : "not_salary")) return;
        if (input.kind === "month" && receipt.selectedMonth === input.month) return;
        const pending = await pendingMonth(tx, actor.customerId);
        if (pending && pending.id !== receiptId) throw new AuthError("REVIEW_REQUIRED", { resourceId: pending.id });

        const preferences = await tx.salaryPreference.findUnique({ where: { customerId: actor.customerId } });
        const account = await tx.salaryAccount.findUniqueOrThrow({ where: { customerId: actor.customerId } });
        const history = await paydayHistory(tx, actor.customerId);
        const open = creditedCycleOpen(receipt, now, preferences, history, account.activatedAt);
        if (input.kind !== "month") {
          const reason = reviewReason(receipt, preferences);
          const payer = receiptPayer(receipt);
          if (!payer || !reason || (input.kind === "pay_change") !== (reason === "pay_change")) throw new AuthError("STALE_CONFIGURATION");
          await tx.salaryReceipt.update({ where: { id: receiptId }, data: {
            classification: input.isSalary ? "salary" : "not_salary", reviewedAt: now,
          } });
          if (input.isSalary && reason !== "matching_salary") {
            const expectedAmountMinor = receipt.amountMinor;
            await tx.salaryPreference.upsert({
              where: { customerId: actor.customerId },
              create: { customerId: actor.customerId, expectedAmountMinor, ...payer },
              update: { expectedAmountMinor, ...payer },
            });
          }
          if (input.isSalary) {
            await enqueueNotice(tx, { customerId: actor.customerId, kind: "salary_received", eventKey: receiptId, resourceId: receiptId, createdAt: now });
            if (!receipt.previousMonth) await assignMonth(tx, receipt, receipt.arrivalMonth, now, open, false);
          }
          return;
        }

        const cycles = await tx.salaryCycle.findMany({ where: { customerId: actor.customerId }, select: { month: true } });
        const prior = hasPriorOption(receipt, new Set(cycles.map((cycle) => cycle.month)), history, account.activatedAt);
        const choices = monthChoices(receipt, prior, now);
        if (!choices.includes(input.month)) throw new AuthError("STALE_CONFIGURATION");
        await assignMonth(tx, receipt, input.month, now, input.month === receipt.previousMonth || open, prior);
      });
    },
  };
}
