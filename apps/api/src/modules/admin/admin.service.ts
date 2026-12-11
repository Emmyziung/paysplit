import { createHash } from "node:crypto";
import {
  adminCustomerDetail, adminCustomerRow, adminCustomers, adminOverview, adminPayInDetail, adminPayInHandoff,
  adminPayInReview, adminPayInRun, adminSalaryReceipt, type adminCustomerQuery, type adminPayInConfirmation,
  type adminPayInEligibility, type adminPayInInput, type adminTransactionQuery,
} from "@paysplit/contracts/admin";
import type { z } from "zod";
import type { Prisma, PrismaClient, SplitRule } from "../../generated/prisma/client.ts";
import { AuthError } from "../auth/auth.errors.ts";
import { reviewLifetimeMs } from "../destinations/configuration-review.ts";
import type { EligibilitySettings } from "../destinations/configuration-eligibility.ts";
import type { recipientEncryption } from "../destinations/recipient-encryption.ts";
import { onboardingViewFor } from "../onboarding/onboarding.domain.ts";
import { salaryEncryptionScope } from "../salary/salary.repository.ts";
import { lockSplitCustomer, outcomeProgress, splitAccess } from "../split-execution/split-progress.ts";
import { presentRun } from "../split-execution/split-execution.service.ts";
import { type AdminAuth, recordAdminAudit } from "./admin-auth.service.ts";

const customerInclude = {
  verificationAttempts: { where: { supersededAt: null }, take: 1 },
  salaryAccount: { select: { status: true, bankName: true, accountLast4: true, providerAccountId: true, closureRequestedAt: true } },
} as const satisfies Prisma.CustomerInclude;
type Customer = Prisma.CustomerGetPayload<{ include: typeof customerInclude }>;
const receiptInclude = { account: { select: { customer: { select: { email: true } } } },
  journal: { select: { splitExecutions: { select: { id: true }, take: 1 } } } } as const satisfies Prisma.SalaryReceiptInclude;
type Receipt = Prisma.SalaryReceiptGetPayload<{ include: typeof receiptInclude }>;
const runInclude = {
  review: { select: { admin: { select: { email: true } } } },
  account: { select: { customer: { select: { email: true } } } },
  receipt: { include: receiptInclude },
} as const satisfies Prisma.AdminPayInInclude;
const pending = { receiptId: null, failedAt: null };
const ruleOrder = [{ priority: "asc" }, { createdAt: "asc" }, { id: "asc" }] satisfies Prisma.SplitRuleOrderByWithRelationInput[];
const newest = [{ createdAt: "desc" }, { id: "desc" }] as const;
type Page = { limit: number; after?: string };

function slice<T extends { id: string }, View>(items: T[], limit: number, map: (row: T) => View) {
  return { items: items.slice(0, limit).map(map), nextCursor: items.length > limit ? items[limit - 1].id : null };
}

function masked(account: { bankName: string | null; accountLast4: string | null }) {
  return { bankName: account.bankName, last4: account.accountLast4 };
}

function ruleView(row: SplitRule & { destination: { name: string; kind: string } }) {
  return { id: row.id, name: row.name, destinationName: row.destination.name, destinationKind: row.destination.kind,
    status: row.status, priority: row.priority, fixedMinor: row.fixedMinor?.toString() ?? null, basisPoints: row.basisPoints };
}

function receiptView(row: Receipt) {
  return adminSalaryReceipt.parse({ id: row.id, customerId: row.customerId, customerEmail: row.account.customer.email,
    providerReference: row.reference, amountMinor: row.amountMinor.toString(), currency: row.currency,
    classification: row.classification, paidAt: row.paidAt.toISOString(), creditedAt: row.creditedAt.toISOString(),
    selectedMonth: row.selectedMonth, executionId: row.journal?.splitExecutions[0]?.id ?? null });
}

function runView(row: Prisma.AdminPayInGetPayload<{ include: typeof runInclude }>) {
  return adminPayInRun.parse({ id: row.id, customerId: row.customerId, customerEmail: row.account.customer.email,
    operatorEmail: row.review.admin.email, amountMinor: row.amountMinor.toString(), initiatedAt: row.initiatedAt.toISOString(),
    status: row.receiptId ? "confirmed" : row.failedAt ? "failed" : "pending", failureReason: row.failureReason,
    receipt: row.receipt ? receiptView(row.receipt) : null });
}

export function createAdminService(db: PrismaClient, auth: AdminAuth, settings: EligibilitySettings,
  encryption: ReturnType<typeof recipientEncryption>, payInsConfigured: boolean, clock = () => new Date()) {
  function verification(customer: Customer, now: Date) {
    return onboardingViewFor(customer, customer.verificationAttempts[0] ?? null, settings.workflows, settings.nigeriaPayments, now);
  }

  function customerRow(customer: Customer, now: Date, conflict: boolean, awaiting: boolean) {
    const view = verification(customer, now);
    const approved = view.verification.status === "approved";
    let eligibility: z.infer<typeof adminPayInEligibility> = "eligible";
    if (customer.disabledAt || customer.recoveryPendingAt || customer.salaryAccount?.closureRequestedAt) eligibility = "account_restricted";
    else if (view.verification.checking) eligibility = "verification_pending";
    else if (!approved) eligibility = "not_verified";
    else if (!payInsConfigured || customer.country !== "NG" || !settings.nigeriaPayments) eligibility = "market_unavailable";
    else if (!view.capabilities.executeSplits || customer.salaryAccount?.status !== "active" || !customer.salaryAccount.providerAccountId) eligibility = "account_unavailable";
    else if (conflict) eligibility = "reconciliation_block";
    else if (awaiting) eligibility = "already_pending";
    return adminCustomerRow.parse({ id: customer.id, email: customer.email, firstName: customer.firstName, lastName: customer.lastName,
      country: customer.country, verification: view.verification.checking ? "checking" : view.verification.status, payInEligibility: eligibility });
  }

  const conflictWhere = { issue: "conflicting_provider_outcome" } as const;
  function conflict(tx: Prisma.TransactionClient, customerId: string) {
    return tx.beneficiaryPayout.findFirst({ where: { customerId, ...conflictWhere }, select: { outcomeId: true } });
  }

  async function inspect<T>(credential: string, requestId: string, action: string, targetId: string | undefined,
    operation: (tx: Prisma.TransactionClient) => Promise<T>) {
    return db.$transaction(async tx => {
      const { admin } = await auth.read(credential, tx);
      const result = await operation(tx);
      await recordAdminAudit(tx, { adminId: admin.id, targetId, requestId, action, outcome: "success" });
      return result;
    });
  }

  async function readyAccount(tx: Prisma.TransactionClient, customerId: string, now: Date) {
    const customer = await lockSplitCustomer(tx, customerId);
    if (!customer || !payInsConfigured || !encryption) throw new AuthError("CAPABILITY_DENIED");
    const access = await splitAccess(tx, customerId, settings, now);
    const account = await tx.salaryAccount.findUnique({ where: { customerId } });
    if (!access.allowed || !account?.providerAccountId || !account.accountDetails) throw new AuthError("CAPABILITY_DENIED");
    return { ...account, providerAccountId: account.providerAccountId, accountDetails: account.accountDetails };
  }

  async function currentRules(tx: Prisma.TransactionClient, customerId: string) {
    return tx.splitRule.findMany({ where: { customerId, status: "active", archivedAt: null, destination: { archivedAt: null } },
      include: { destination: { select: { name: true, kind: true, revision: true } } }, orderBy: ruleOrder });
  }

  function ruleStamp(rules: Awaited<ReturnType<typeof currentRules>>) {
    return createHash("sha256").update(JSON.stringify(rules.map(rule => [rule.id, rule.revision, rule.destination.revision]))).digest("hex");
  }

  return {
    overview(credential: string, requestId: string) {
      return inspect(credential, requestId, "overview_read", undefined, async tx => {
        const now = clock();
        const customers = await tx.customer.findMany({ include: customerInclude });
        const verified = customers.filter(row => {
          const { verification: current } = verification(row, now);
          return current.status === "approved" && !current.checking;
        }).length;
        const { _sum } = await tx.salaryReceipt.aggregate({ where: { classification: "salary", journal: { isNot: null } }, _sum: { amountMinor: true } });
        return adminOverview.parse({ totalCustomers: customers.length, verifiedCustomers: verified,
          unverifiedCustomers: customers.length - verified, confirmedSalaryMinor: (_sum.amountMinor ?? 0n).toString() });
      });
    },
    customers(credential: string, requestId: string, query: z.infer<typeof adminCustomerQuery>) {
      return inspect(credential, requestId, "users_read", undefined, async tx => {
        const text = query.search;
        const rows = await tx.customer.findMany({ where: text ? { OR: ["email", "firstName", "lastName"].map(key => ({
          [key]: { contains: text, mode: "insensitive" },
        })) } : {}, include: customerInclude, orderBy: [...newest], take: query.limit + 1,
        ...(query.after ? { cursor: { id: query.after }, skip: 1 } : {}) });
        const ids = rows.map(row => row.id);
        const conflicts = new Set((await tx.beneficiaryPayout.findMany({ where: { customerId: { in: ids }, ...conflictWhere },
          select: { customerId: true }, distinct: ["customerId"] })).map(row => row.customerId));
        const awaiting = new Set((await tx.adminPayIn.findMany({ where: { customerId: { in: ids }, ...pending },
          select: { customerId: true } })).map(row => row.customerId));
        const now = clock();
        return adminCustomers.parse(slice(rows, query.limit, row => customerRow(row, now, conflicts.has(row.id), awaiting.has(row.id))));
      });
    },
    customer(credential: string, requestId: string, id: string) {
      return inspect(credential, requestId, "user_read", id, async tx => {
        const row = await tx.customer.findUnique({ where: { id }, include: customerInclude });
        if (!row) throw new AuthError("RESOURCE_NOT_FOUND");
        const blocked = await conflict(tx, id);
        const awaiting = await tx.adminPayIn.findFirst({ where: { customerId: id, ...pending }, select: { id: true } });
        const destinations = await tx.destination.findMany({ where: { customerId: id, archivedAt: null }, orderBy: [...newest],
          include: { recipients: { orderBy: { number: "desc" }, take: 1, select: { bankName: true, maskedAccountNumber: true } } } });
        const rules = await tx.splitRule.findMany({ where: { customerId: id, archivedAt: null, destination: { archivedAt: null } },
          orderBy: ruleOrder, include: { destination: { select: { name: true, kind: true } } } });
        const executions = await tx.splitExecution.findMany({ where: { customerId: id }, take: 20, orderBy: [{ executedAt: "desc" }, { id: "desc" }],
          include: { outcomes: outcomeProgress, journal: { select: { receipt: { select: { paidAt: true } } } } } });
        return adminCustomerDetail.parse({ ...customerRow(row, clock(), Boolean(blocked), Boolean(awaiting)), joinedAt: row.createdAt.toISOString(),
          phone: row.phone, account: row.salaryAccount ? masked(row.salaryAccount) : null,
          destinations: destinations.map(item => ({ id: item.id, name: item.name, kind: item.kind, category: item.category,
            bankName: item.recipients[0]?.bankName ?? null, maskedAccount: item.recipients[0]?.maskedAccountNumber ?? null,
            targetMinor: item.targetMinor?.toString() ?? null })), rules: rules.map(ruleView),
          executions: executions.map(item => presentRun(item, item.journal.receipt.paidAt)) });
      });
    },
    transactions(credential: string, requestId: string, query: z.infer<typeof adminTransactionQuery>) {
      return inspect(credential, requestId, "salary_transactions_read", query.customerId, async tx => {
        const rows = await tx.salaryReceipt.findMany({ where: { journal: { isNot: null }, customerId: query.customerId,
          classification: query.classification, paidAt: {
            gte: query.from ? new Date(`${query.from}T00:00:00+01:00`) : undefined,
            lt: query.to ? new Date(new Date(`${query.to}T00:00:00+01:00`).getTime() + 86_400_000) : undefined,
          } }, include: receiptInclude, orderBy: [{ paidAt: "desc" }, { id: "desc" }], take: query.limit + 1,
        ...(query.after ? { cursor: { id: query.after }, skip: 1 } : {}) });
        return slice(rows, query.limit, receiptView);
      });
    },
    transaction(credential: string, requestId: string, id: string) {
      return inspect(credential, requestId, "salary_transaction_read", id, async tx => {
        const row = await tx.salaryReceipt.findFirst({ where: { id, journal: { isNot: null } }, include: receiptInclude });
        if (!row) throw new AuthError("RESOURCE_NOT_FOUND");
        return receiptView(row);
      });
    },
    runs(credential: string, requestId: string, query: Page) {
      return inspect(credential, requestId, "pay_in_history_read", undefined, async tx => {
        const rows = await tx.adminPayIn.findMany({ include: runInclude, orderBy: [{ initiatedAt: "desc" }, { id: "desc" }],
          take: query.limit + 1, ...(query.after ? { cursor: { id: query.after }, skip: 1 } : {}) });
        return slice(rows, query.limit, runView);
      });
    },
    run(credential: string, requestId: string, id: string) {
      return inspect(credential, requestId, "pay_in_read", id, async tx => {
        const row = await tx.adminPayIn.findUnique({ where: { id }, include: runInclude });
        if (!row) throw new AuthError("RESOURCE_NOT_FOUND");
        const receipt = row.receipt;
        const execution = receipt ? await tx.splitExecution.findUnique({ where: { receiptId: receipt.id }, include: { outcomes: outcomeProgress } }) : null;
        const cycle = receipt ? await tx.salaryCycle.findUnique({ where: { receiptId: receipt.id }, select: { status: true } }) : null;
        const blocked = await conflict(tx, row.customerId);
        const customer = await tx.customer.findUniqueOrThrow({ where: { id: row.customerId }, include: customerInclude });
        const waitingForVerification = Boolean(receipt && (cycle?.status === "queued" ||
          execution?.outcomes.some(outcome => outcome.planned && !outcome.resolution && !outcome.payout)) &&
          verification(customer, clock()).verification.checking);
        let splitState: z.infer<typeof adminPayInDetail>["splitState"] = "awaiting_deposit";
        if (receipt) {
          if (execution) splitState = "execution_recorded";
          else if (receipt.classification === "unclassified") splitState = "awaiting_salary_review";
          else if (receipt.classification === "not_salary") splitState = "not_salary";
          else if (!receipt.selectedMonth) splitState = "awaiting_month_review";
          else if (cycle?.status === "blocked" || blocked) splitState = "blocked";
          else splitState = cycle?.status === "queued" ? "queued" : "run_now";
        }
        return adminPayInDetail.parse({ ...runView(row), splitState, reconciliationBlocked: Boolean(blocked), waitingForVerification,
          execution: receipt && execution ? presentRun(execution, receipt.paidAt) : null });
      });
    },
    async review(credential: string, input: z.infer<typeof adminPayInInput>, requestId: string) {
      return db.$transaction(async tx => {
        const { admin, session } = await auth.read(credential, tx);
        if (!admin.canPayIn) throw new AuthError("CAPABILITY_DENIED");
        const now = clock();
        const account = await readyAccount(tx, input.customerId, now);
        const existing = await tx.adminPayIn.findFirst({ where: { customerId: input.customerId, ...pending }, select: { id: true } });
        if (existing) throw new AuthError("STALE_CONFIGURATION", { resourceId: existing.id });
        const rules = await currentRules(tx, input.customerId);
        const row = await tx.adminPayInReview.create({ data: { adminId: admin.id, sessionDigest: session.digest,
          customerId: input.customerId, providerAccountId: account.providerAccountId, amountMinor: BigInt(input.amountMinor),
          ruleStamp: ruleStamp(rules), expiresAt: new Date(now.getTime() + reviewLifetimeMs) } });
        await recordAdminAudit(tx, { adminId: admin.id, targetId: input.customerId, requestId, action: "pay_in_review", outcome: "success" });
        return adminPayInReview.parse({ ...input, id: row.id, account: masked(account), expiresAt: row.expiresAt.toISOString(), rules: rules.map(ruleView) });
      });
    },
    async confirm(credential: string, input: z.infer<typeof adminPayInConfirmation>, ip: string, requestId: string) {
      async function reviewed(tx: Prisma.TransactionClient) {
        const { admin, session } = await auth.read(credential, tx);
        if (!admin.canPayIn) throw new AuthError("CAPABILITY_DENIED");
        const review = await tx.adminPayInReview.findFirst({ where: { id: input.reviewId, adminId: admin.id }, include: { run: true } });
        if (!review || (!review.run && (review.sessionDigest !== session.digest || review.expiresAt <= clock()))) {
          throw new AuthError("REVIEW_REQUIRED");
        }
        return { admin, session, review };
      }

      const first = await db.$transaction(reviewed);
      if (first.review.run) return adminPayInHandoff.parse({ runId: first.review.run.id, amountMinor: first.review.amountMinor.toString(), account: null });
      await auth.stepUp(first.admin, input.password, input.code, ip);
      return db.$transaction(async tx => {
        const { admin, session, review } = await reviewed(tx);
        if (review.run) return adminPayInHandoff.parse({ runId: review.run.id, amountMinor: review.amountMinor.toString(), account: null });
        const now = clock();
        const account = await readyAccount(tx, review.customerId, now);
        const rules = await currentRules(tx, review.customerId);
        if (account.providerAccountId !== review.providerAccountId || ruleStamp(rules) !== review.ruleStamp) throw new AuthError("STALE_CONFIGURATION");
        const existing = await tx.adminPayIn.findFirst({ where: { customerId: review.customerId, ...pending }, select: { id: true } });
        if (existing) throw new AuthError("STALE_CONFIGURATION", { resourceId: existing.id });
        if (!encryption || !account.bankName) throw new AuthError("CONFIGURATION_UNAVAILABLE");
        const details = encryption.decrypt(review.customerId, salaryEncryptionScope, account.accountDetails);
        const run = await tx.adminPayIn.create({ data: { reviewId: review.id, customerId: review.customerId,
          providerAccountId: review.providerAccountId, amountMinor: review.amountMinor, initiatedAt: now } });
        await recordAdminAudit(tx, { adminId: admin.id, targetId: run.id, requestId, action: "pay_in_requested", outcome: "pending" });
        const rotated = await auth.rotate(tx, admin, session);
        return adminPayInHandoff.parse({ runId: run.id, amountMinor: run.amountMinor.toString(), session: rotated,
          account: { ...details, bankName: account.bankName } });
      });
    },
  };
}

export type AdminService = ReturnType<typeof createAdminService>;
