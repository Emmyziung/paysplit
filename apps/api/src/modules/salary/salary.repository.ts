import {
  salaryAccountView, salaryDeposit,
  type SalaryAccountView, type SalaryDepositReview, type SalaryPreferences,
} from "@paysplit/contracts/salary-account";
import type { Prisma, PrismaClient, SalaryReceipt } from "../../generated/prisma/client.ts";
import type { VerifiedSalaryTransfer } from "../../infrastructure/payments/paystack-salary.ts";
import { AuthError } from "../auth/auth.errors.ts";
import { lockedEligibility, type EligibilitySettings } from "../destinations/configuration-eligibility.ts";
import { configurationWrite, type ConfigurationActor } from "../destinations/destinations.repository.ts";
import type { recipientEncryption } from "../destinations/recipient-encryption.ts";
import { paymentMonth, priorMonthCutoff, salaryForecast, shiftMonth } from "./salary-calendar.ts";

export const salaryEncryptionScope = "salary:test-bank";
const pageSize = 20;
type Encryption = ReturnType<typeof recipientEncryption>;

function monthChoices(receipt: SalaryReceipt, settled: ReadonlySet<string>, now: Date) {
  if (receipt.classification !== "salary" || receipt.selectedMonth || !receipt.previousMonthCutoff || !receipt.previousMonth) return [];
  const priorOpen = now < receipt.previousMonthCutoff && !settled.has(receipt.previousMonth);
  return priorOpen ? [receipt.previousMonth, receipt.arrivalMonth] : [receipt.arrivalMonth];
}

function depositView(receipt: SalaryReceipt & { cycle?: { receiptId: string | null } | null }, settled: ReadonlySet<string>, now: Date) {
  return salaryDeposit.parse({
    id: receipt.id, reference: receipt.reference, amountMinor: String(receipt.amountMinor), paidAt: receipt.paidAt.toISOString(),
    classification: receipt.classification, suggestedSalary: receipt.suggestedSalary,
    selectedMonth: receipt.selectedMonth, splitQueued: Boolean(receipt.cycle), monthChoices: monthChoices(receipt, settled, now),
  });
}

async function assignMonth(tx: Prisma.TransactionClient, receipt: SalaryReceipt, month: string, now: Date) {
  if (receipt.previousMonth && month === receipt.arrivalMonth) {
    await tx.salaryCycle.createMany({
      data: { customerId: receipt.customerId, month: receipt.previousMonth, status: "no_split" }, skipDuplicates: true,
    });
  }
  await tx.salaryReceipt.update({ where: { id: receipt.id }, data: { selectedMonth: month, reviewedAt: now } });
  await tx.salaryCycle.createMany({
    data: { customerId: receipt.customerId, month, receiptId: receipt.id, status: "queued" }, skipDuplicates: true,
  });
}

async function pendingMonth(tx: Prisma.TransactionClient, customerId: string) {
  return tx.salaryReceipt.findFirst({
    where: { customerId, classification: "salary", selectedMonth: null, previousMonth: { not: null } },
    orderBy: [{ receivedAt: "asc" }, { id: "asc" }],
  });
}

export function salaryRepository(db: PrismaClient, eligibility: EligibilitySettings, encryption: Encryption) {
  return {
    overview(customerId: string, enabled: boolean, after?: string): Promise<SalaryAccountView> {
      return db.$transaction(async (tx) => {
        const now = new Date();
        const access = await lockedEligibility(tx, customerId, eligibility, now);
        const account = await tx.salaryAccount.findUnique({ where: { customerId } });
        const preferences = await tx.salaryPreference.findUnique({ where: { customerId } });
        const cycles = await tx.salaryCycle.findMany({ where: { customerId }, select: { month: true, status: true } });
        const settled = new Set(cycles.map((cycle) => cycle.month));
        const pending = access.provisionSalaryAccount ? await pendingMonth(tx, customerId) : null;
        if (after && !await tx.salaryReceipt.findFirst({ where: { id: after, customerId }, select: { id: true } })) {
          throw new AuthError("RESOURCE_NOT_FOUND");
        }
        const receipts = await tx.salaryReceipt.findMany({
          where: { customerId }, include: { cycle: { select: { receiptId: true } } }, take: pageSize + 1,
          orderBy: [{ paidAt: "desc" }, { id: "desc" }], ...(after ? { cursor: { id: after }, skip: 1 } : {}),
        });
        const [balance] = await tx.$queryRaw<{ amount: string }[]>`
          SELECT coalesce(sum(CASE side WHEN 'credit' THEN "amountMinor" ELSE -"amountMinor" END), 0)::text AS amount
          FROM "sandbox"."LedgerEntry" WHERE "customerId" = ${customerId}::uuid AND "account" = 'salary_liability'
        `;
        return salaryAccountView.parse({
          status: !access.provisionSalaryAccount ? "restricted" : !enabled ? "unavailable" : account?.status ?? "pending",
          preferences: {
            expectedDay: preferences?.expectedDay ?? null,
            expectedAmountMinor: preferences?.expectedAmountMinor ? String(preferences.expectedAmountMinor) : null,
          },
          ...salaryForecast(now, preferences?.expectedDay ?? null, settled),
          currency: "NGN", balanceMinor: balance?.amount ?? "0",
          account: access.provisionSalaryAccount && account?.status === "active"
            ? { bankName: account.bankName, last4: account.accountLast4 } : null,
          noSplitMonth: cycles.filter((cycle) => cycle.status === "no_split").map((cycle) => cycle.month).sort().at(-1) ?? null,
          monthReview: pending ? depositView(pending, settled, now) : null,
          deposits: receipts.slice(0, pageSize).map((receipt) => depositView(receipt, settled, now)),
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
      const data = { expectedDay: input.expectedDay, expectedAmountMinor: input.expectedAmountMinor ? BigInt(input.expectedAmountMinor) : null };
      return configurationWrite(db, actor, (tx) => tx.salaryPreference.upsert({
        where: { customerId: actor.customerId }, create: { customerId: actor.customerId, ...data }, update: data,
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

    postDeposit(payment: VerifiedSalaryTransfer, expectedAmount: bigint | null) {
      return db.$transaction(async (tx) => {
        const candidate = await tx.salaryAccount.findUnique({ where: { providerCustomerCode: payment.providerCustomerCode } });
        if (!candidate) return "unknown_assignment";
        const [owner] = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "sandbox"."Customer" WHERE id = ${candidate.customerId}::uuid
          AND "disabledAt" IS NULL AND "recoveryPendingAt" IS NULL FOR UPDATE
        `;
        if (!owner) return "ineligible";
        const account = await tx.salaryAccount.findUniqueOrThrow({ where: { customerId: owner.id } });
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
        if (!(await lockedEligibility(tx, owner.id, eligibility, now)).provisionSalaryAccount) return "ineligible";

        const preferences = await tx.salaryPreference.findUnique({ where: { customerId: owner.id } });
        const arrivalMonth = paymentMonth(payment.paidAt);
        const previousMonth = shiftMonth(arrivalMonth, -1);
        const prior = await tx.salaryCycle.findUnique({ where: { customerId_month: { customerId: owner.id, month: previousMonth } } });
        const cutoff = prior ? null : priorMonthCutoff(arrivalMonth, preferences?.expectedDay ?? null, payment.paidAt, now);
        const receipt = await tx.salaryReceipt.create({ data: {
          customerId: owner.id, providerPaymentId: payment.providerPaymentId, reference: payment.reference, paidAt: payment.paidAt,
          amountMinor: payment.amountMinor, currency: "NGN", suggestedSalary: preferences?.expectedAmountMinor === payment.amountMinor,
          arrivalMonth, previousMonth: cutoff ? previousMonth : null, previousMonthCutoff: cutoff,
        } });
        await tx.$executeRaw`SELECT "sandbox"."post_salary_receipt"(${receipt.id}::uuid)`;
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
        if (input.kind === "classification" && receipt.classification === (input.isSalary ? "salary" : "not_salary")) return;
        if (input.kind === "month" && receipt.selectedMonth === input.month) return;
        const pending = await pendingMonth(tx, actor.customerId);
        if (pending && pending.id !== receiptId) throw new AuthError("REVIEW_REQUIRED", { resourceId: pending.id });
        if (input.kind === "classification") {
          if (receipt.classification !== "unclassified") throw new AuthError("STALE_CONFIGURATION");
          await tx.salaryReceipt.update({ where: { id: receiptId }, data: {
            classification: input.isSalary ? "salary" : "not_salary", reviewedAt: now,
          } });
          if (input.isSalary && !receipt.previousMonth) await assignMonth(tx, receipt, receipt.arrivalMonth, now);
          return;
        }

        const cycles = await tx.salaryCycle.findMany({ where: { customerId: actor.customerId }, select: { month: true } });
        const choices = monthChoices(receipt, new Set(cycles.map((cycle) => cycle.month)), now);
        if (!choices.includes(input.month)) throw new AuthError("STALE_CONFIGURATION");
        await assignMonth(tx, receipt, input.month, now);
      });
    },
  };
}
