import { createHash, randomBytes, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { createApp } from "../src/app.ts";
import { sandboxDatabaseUrl, validateDatabaseTarget } from "../src/database-config.ts";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { AuthError } from "../src/modules/auth/auth.errors.ts";
import { createAuthService } from "../src/modules/auth/auth.service.ts";
import type { AuthProvider, VerifiedIdentity } from "../src/modules/auth/auth.types.ts";
import { createAuthRateLimit } from "../src/modules/auth/rate-limit.ts";
import { createSessionRepository } from "../src/modules/auth/session.repository.ts";
import { createBankChangesService } from "../src/modules/destinations/bank-changes.service.ts";
import { recipientEncryption } from "../src/modules/destinations/recipient-encryption.ts";
import { destinationsRepository, snapshotRule } from "../src/modules/destinations/destinations.repository.ts";
import { createDestinationsService } from "../src/modules/destinations/destinations.service.ts";
import { onboardingRepository } from "../src/modules/onboarding/onboarding.repository.ts";
import { createOnboardingService } from "../src/modules/onboarding/onboarding.service.ts";
import { demoBankPayer } from "../src/infrastructure/payments/paystack-salary.ts";
import { salaryPayerMatcher } from "../src/modules/salary/salary-payer.ts";
import { paymentMonth, shiftMonth } from "../src/modules/salary/salary-calendar.ts";
import { salaryEncryptionScope, salaryRepository } from "../src/modules/salary/salary.repository.ts";
import { createSplitRuleReviews } from "../src/modules/split-rules/split-rule-reviews.service.ts";
import { createSplitRulesService } from "../src/modules/split-rules/split-rules.service.ts";
import { createSplitExecution } from "../src/modules/split-execution/split-execution.service.ts";
import type { VerifiedPayout } from "../src/infrastructure/payments/paystack-payouts.ts";
import { payoutWorker } from "../src/modules/payouts/payout-worker.ts";
import { createTransactions } from "../src/modules/transactions/transactions.service.ts";
import { createNotifications } from "../src/modules/notifications/notifications.service.ts";
import { createCustomerClosure } from "../src/modules/customer-settings/closure.service.ts";
import { fixtureRecipients } from "./configuration-fixture.ts";
import { verificationFixture } from "./verification-fixture.ts";
import type { AdminAuthProvider } from "../src/infrastructure/auth/supabase-admin-auth.ts";
import { createAdminAuth } from "../src/modules/admin/admin-auth.service.ts";
import { createAdminRouter } from "../src/modules/admin/admin.routes.ts";
import { createAdminService } from "../src/modules/admin/admin.service.ts";

const { PAY_SPLIT_DATABASE_TARGET, DATABASE_URL, MIGRATION_DATABASE_URL, BFF_TOKEN } = process.env;
if (PAY_SPLIT_DATABASE_TARGET !== "test" || !DATABASE_URL || !BFF_TOKEN) {
  throw new Error("The browser fixture requires the dedicated paysplit_test environment.");
}
validateDatabaseTarget(DATABASE_URL, PAY_SPLIT_DATABASE_TARGET);

type Account = { identity: VerifiedIdentity; password: string; confirmed: boolean };
type ProofKind = "email" | "recovery";
const accounts = new Map<string, Account>();
const mail = new Map<string, Account>();

function sendProof(kind: ProofKind, account: Account) {
  const email = account.identity.email;
  const hash = createHash("sha256").update(`${kind}:${email}`).digest("hex");
  mail.set(`${kind}:${hash}`, account);
}

function consume(kind: ProofKind, hash: string) {
  const key = `${kind}:${hash}`;
  const account = mail.get(key);
  if (!account) throw new AuthError("INVALID_LINK");
  mail.delete(key);
  return account;
}

const provider: AuthProvider = {
  async register({ email, firstName, lastName, password }) {
    if (accounts.has(email)) return;
    const account = { identity: { supabaseUserId: randomUUID(), email, firstName, lastName }, password, confirmed: false };
    accounts.set(email, account);
    sendProof("email", account);
  },
  async resend(email) {
    const account = accounts.get(email);
    if (account && !account.confirmed) sendProof("email", account);
  },
  async confirm(hash) {
    const account = consume("email", hash);
    account.confirmed = true;
    return account.identity;
  },
  async signIn(email, password) {
    const account = accounts.get(email);
    if (!account?.confirmed || account.password !== password) throw new AuthError("INVALID_CREDENTIALS");
    return account.identity;
  },
  async requestRecovery(email) {
    const account = accounts.get(email);
    if (account?.confirmed) sendProof("recovery", account);
  },
  async verifyRecovery(hash) {
    const account = consume("recovery", hash);
    return { identity: account.identity, updatePassword: async (password) => { account.password = password; } };
  },
  async verifyPassword(email, password) {
    const account = accounts.get(email);
    if (!account?.confirmed || account.password !== password) throw new AuthError("INVALID_CREDENTIALS");
    return { identity: account.identity, updatePassword: async (next) => { account.password = next; } };
  },
};

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: sandboxDatabaseUrl(DATABASE_URL, "node-postgres") }) });
const limit = createAuthRateLimit(db, BFF_TOKEN);
const auth = createAuthService({ provider, repository: createSessionRepository(db), limit });
const verification = verificationFixture();
const visits = new Map<string, number>();
const eligibility = { workflows: { NG: randomUUID(), AR: randomUUID(), US: randomUUID() }, nigeriaPayments: true };
const onboarding = createOnboardingService({
  repository: onboardingRepository(db),
  ...eligibility,
  provider: {
    ...verification.provider,
    async decision(id, country) {
      const decision = await verification.provider.decision(id, country);
      const visit = (visits.get(id) ?? 0) + 1;
      visits.set(id, visit);
      if (visit === 1) return decision;
      if (visit === 2) return { ...decision, status: "in review", canResume: false };
      return { ...decision, status: "approved", approvedMethod: country === "NG" ? "nin" : "document", canResume: false };
    },
  },
});
const destinations = destinationsRepository(db);
const fixtureKey = randomBytes(32).toString("base64url");
const encryption = recipientEncryption(fixtureKey);
const matcher = salaryPayerMatcher(fixtureKey);
if (!encryption || !matcher) throw Error("Missing fixture encryption");
const salary = salaryRepository(db, eligibility, encryption, matcher, demoBankPayer);
const splitExecution = createSplitExecution(db, eligibility, auth, true);
if (MIGRATION_DATABASE_URL) validateDatabaseTarget(MIGRATION_DATABASE_URL, "test");
const testOwner = MIGRATION_DATABASE_URL && new PrismaClient({ adapter: new PrismaPg({ connectionString: sandboxDatabaseUrl(MIGRATION_DATABASE_URL, "node-postgres") }) });
const adminIdentities = new Map<string, VerifiedIdentity & { factor: string }>();
const adminProof = new Map<string, VerifiedIdentity & { factor: string }>();
const adminProvider: AdminAuthProvider = {
  async password(email, password) {
    const identity = adminIdentities.get(email);
    if (password !== "BrowserAdmin1!" || !identity) throw new AuthError("INVALID_CREDENTIALS");
    const access = randomUUID();
    adminProof.set(access, identity);
    return { identity, tokens: { access_token: access, refresh_token: access } };
  },
  async factor(tokens, expected) {
    const identity = adminProof.get(tokens.access_token);
    if (!identity) throw new AuthError("INVALID_CREDENTIALS");
    return { id: identity.factor, secret: expected ? null : "BROWSERFIXTURE" };
  },
  async verifyFactor(tokens, id, code) {
    const identity = adminProof.get(tokens.access_token);
    if (!identity || identity.factor !== id || code !== "123456") throw new AuthError("INVALID_CREDENTIALS");
    return { identity, tokens };
  },
  async requestRecovery() { throw new AuthError("INVALID_LINK"); },
  async recovery() { throw new AuthError("INVALID_LINK"); },
  async updatePassword() { throw new AuthError("AUTH_UNAVAILABLE"); },
};
const adminAuth = createAdminAuth(db, adminProvider, limit, BFF_TOKEN);
const transfers = new Map<string, VerifiedPayout>();
const payouts = payoutWorker(db, eligibility, {
  async recipient() { return { id: 42, code: "RCP_fixture" }; },
  async submit(reference, amountMinor) {
    const code = `TRF_${randomBytes(12).toString("hex")}`;
    transfers.set(reference, { reference, amountMinor, code, status: "success", recipientId: 42, merchantFeeMinor: 0n });
    return code;
  },
  async verify(reference) { return transfers.get(reference) ?? null; },
}, encryption, { enabled: true });
const app = createApp(db, {
  bffToken: BFF_TOKEN, auth, onboarding,
  admin: createAdminRouter(db, adminAuth, BFF_TOKEN, createAdminService(db, adminAuth, eligibility, encryption, true)),
  splitExecution,
  transactions: createTransactions(db, limit),
  notifications: createNotifications(db),
  customerClosure: createCustomerClosure(db, auth),
  salary,
  salaryProvisioning: async () => ({ activated: 0, failed: 0 }),
  destinations: createDestinationsService(destinations, { encryption, limit, provider: fixtureRecipients }),
  bankChanges: createBankChangesService(destinations, encryption, eligibility, auth),
  splitRules: createSplitRulesService(db, onboarding),
  ruleReviews: createSplitRuleReviews(db, eligibility, auth),
});
app.post("/fixture/admin/:email", async (req, res) => {
  const email = req.params.email;
  if (!testOwner || !/^operator-[0-9a-f-]{36}@example\.test$/.test(email) || adminIdentities.has(email)) return res.sendStatus(404);
  const identity = { supabaseUserId: randomUUID(), email, firstName: "Browser", lastName: "Operator" };
  await testOwner.admin.create({ data: { ...identity, canPayIn: req.query.operator === "yes" } });
  adminIdentities.set(email, { ...identity, factor: randomUUID() });
  return res.sendStatus(204);
});
app.post("/fixture/admin-pay-in-customer", async (_req, res) => {
  const id = randomUUID();
  const email = `admin-customer-${id}@example.test`;
  await db.$transaction(async tx => {
    await tx.customer.create({ data: { id, supabaseUserId: randomUUID(), email, firstName: "Admin test", lastName: "Customer",
      country: "NG", phone: "+2348023456789",
      verificationAttempts: { create: { country: "NG", workflowId: eligibility.workflows.NG, status: "approved", reviewedAt: new Date(), method: "nin" } },
      salaryAccount: { create: { providerEmail: email, status: "active", activatedAt: new Date(Date.now() - 60_000),
        bankName: "Test Bank", accountLast4: "0042", providerCustomerCode: `CUS_${id}`, providerAccountId: randomUUID(),
        accountDetails: encryption.encrypt(id, salaryEncryptionScope, { accountName: "Browser Admin Salary", accountNumber: "1000000042" }) } },
      salaryPreference: { create: { expectedAmountMinor: 100_000n, ...matcher(id, demoBankPayer) } },
    } });
    const destination = await tx.destination.create({ data: { customerId: id, name: "Rent savings", kind: "wallet", category: "Savings" } });
    const rule = await tx.splitRule.create({ data: { customerId: id, destinationId: destination.id, name: "Rent savings",
      status: "active", priority: 1, fixedMinor: 30_000n } });
    await snapshotRule(tx, rule, null);
  });
  return res.json({ id, email });
});
app.post("/fixture/admin-pay-in-verify/:id", async (req, res) => {
  const id = req.params.id;
  const account = await db.salaryAccount.findFirst({ where: { customerId: id, providerEmail: { startsWith: "admin-customer-" } } });
  if (!account?.providerCustomerCode) return res.sendStatus(404);
  const now = new Date();
  const result = await salary.postDeposit({ providerPaymentId: randomUUID(), reference: randomUUID(), amountMinor: 100_000n,
    paidAt: now, verifiedAt: now, providerCustomerCode: account.providerCustomerCode, receiverAccountNumber: "1000000042",
    payer: demoBankPayer }, 100_000n);
  if (result !== "posted") return res.sendStatus(409);
  await splitExecution.recover(id);
  return res.sendStatus(204);
});
app.post("/fixture/verified-customer/:email", async (req, res) => {
  const email = req.params.email;
  if (!/^salary-[0-9a-f-]{36}@example\.test$/.test(email) || accounts.has(email)) return res.sendStatus(404);
  const password = "PaySplit1!";
  await provider.register({ email, password, firstName: "Browser", lastName: "Salary" });
  await provider.confirm(createHash("sha256").update(`email:${email}`).digest("hex"));
  if (req.query.session === "yes") {
    // Seed an authenticated settings journey using a separate test address.
    const { credential } = await auth.signIn({ email, password }, "192.0.2.1");
    return res.json({ credential });
  }
  return res.sendStatus(204);
});
app.post("/fixture/salary-deposit/:email", async (req, res) => {
  const email = req.params.email;
  const account = accounts.get(email);
  if (!account?.confirmed || !/^salary-[0-9a-f-]{36}@example\.test$/.test(email)) {
    res.sendStatus(404);
    return;
  }
  const now = new Date();
  const month = paymentMonth(now);
  const existing = await db.salaryAccount.findFirst({ where: { providerEmail: email } });
  if (existing?.providerCustomerCode) {
    const amount = req.query.amount;
    if (amount !== "100000" && amount !== "120000") {
      res.sendStatus(400);
      return;
    }
    const result = await salary.postDeposit({
      providerPaymentId: randomUUID(), reference: randomUUID(), amountMinor: BigInt(amount), paidAt: now, verifiedAt: now,
      providerCustomerCode: existing.providerCustomerCode, receiverAccountNumber: "1000000042", payer: demoBankPayer,
    }, BigInt(amount));
    res.sendStatus(result === "posted" ? 204 : 409);
    return;
  }
  const previousMonth = shiftMonth(month, -1);
  const lastMonthStart = new Date(`${previousMonth}-01T00:00:00+01:00`);
  await db.$transaction(async (tx) => {
    const customer = await tx.customer.update({
      where: { email }, data: { country: "NG", phone: "+2348030000042" },
    });
    await tx.verificationAttempt.create({ data: {
      customerId: customer.id, country: "NG", workflowId: eligibility.workflows.NG, status: "approved", reviewedAt: new Date(), method: "nin",
    } });
    await tx.salaryAccount.create({ data: {
      customerId: customer.id, providerEmail: email, status: "active", activatedAt: lastMonthStart, bankName: "Test Bank",
      providerCustomerCode: `CUS_${randomUUID()}`, providerAccountId: randomUUID(), accountLast4: "0042",
      accountDetails: encryption.encrypt(customer.id, salaryEncryptionScope, { accountName: "Browser Salary", accountNumber: "1000000042" }),
    } });
    await tx.salaryPaydayChange.create({ data: { customerId: customer.id, effectiveAt: lastMonthStart, day: 26 } });
    const receipt = await tx.salaryReceipt.create({ data: {
      customerId: customer.id, providerPaymentId: randomUUID(), reference: randomUUID(), amountMinor: 100_000n,
      currency: "NGN", paidAt: now, verifiedAt: now, creditedAt: now, arrivalMonth: month, previousMonth,
      ...matcher(customer.id, demoBankPayer), reviewReason: "first_salary",
      previousMonthCutoff: new Date(now.getTime() + 60 * 60_000),
    } });
    await tx.$executeRaw`SELECT "sandbox"."post_salary_receipt"(${receipt.id}::uuid)`;
  });
  res.sendStatus(204);
});
app.post("/fixture/wallet-allocation/:email", async (req, res) => {
  const email = req.params.email;
  if (!accounts.get(email)?.confirmed || !/^salary-[0-9a-f-]{36}@example\.test$/.test(email)) return res.sendStatus(404);
  const account = await db.salaryAccount.findFirst({ where: { providerEmail: email, status: "active" } });
  if (!account) return res.sendStatus(404);
  const customerId = account.customerId;
  await db.$transaction(async (tx) => {
    for (const [name, priority, fixedMinor, basisPoints] of [
      ["Emergency Buffer", 1, 50_000n, null], ["Annual Rent Vault", 2, null, 1500],
    ] as const) {
      const destination = await tx.destination.create({ data: { customerId, name, kind: "wallet", category: "Savings" } });
      const rule = await tx.splitRule.create({ data: { customerId, destinationId: destination.id, name, priority,
        status: "active", fixedMinor, basisPoints } });
      await snapshotRule(tx, rule, null);
    }
  });
  const report = await splitExecution.recover(customerId);
  return res.sendStatus(report.completed === 1 ? 204 : 409);
});
app.post("/fixture/beneficiary-payout/:email", async (req, res) => {
  const email = req.params.email;
  if (!accounts.get(email)?.confirmed || !/^salary-[0-9a-f-]{36}@example\.test$/.test(email)) return res.sendStatus(404);
  const account = await db.salaryAccount.findFirst({ where: { providerEmail: email, status: "active" } });
  if (!account) return res.sendStatus(404);
  const { customerId } = account;
  if (req.query.step === "queue") {
    const beneficiary = await db.$transaction(async tx => {
      const destination = await tx.destination.create({ data: { customerId, name: "Family support", kind: "beneficiary", category: "Family" } });
      await tx.recipientRevision.create({ data: {
        customerId, destinationId: destination.id, number: 1, bankCode: "057", bankName: "Zenith Bank (Paystack sandbox)",
        maskedAccountNumber: "******0001", encryptedAccount: encryption.encrypt(customerId, "057", {
          accountName: "Sandbox Recipient", accountNumber: "1000000001",
        }),
      } });
      const rule = await tx.splitRule.create({ data: {
        customerId, destinationId: destination.id, name: "Family payout", priority: 1, status: "active", fixedMinor: 10_000n,
      } });
      await snapshotRule(tx, rule, 1);
      return destination.id;
    });
    const { completed } = await splitExecution.recover(customerId);
    return completed === 1 ? res.json({ beneficiary }) : res.sendStatus(409);
  }
  const payout = await db.beneficiaryPayout.findFirst({ where: { customerId } });
  if (!payout) return res.sendStatus(404);
  if (req.query.step === "reverse") {
    const transfer = transfers.get(payout.reference);
    if (!transfer) return res.sendStatus(409);
    transfer.status = "reversed";
    await payouts.enqueue("transfer.reversed", payout.reference);
  } else if (req.query.step !== "settle") return res.sendStatus(400);
  const { resolved } = await payouts.recover(customerId);
  return res.sendStatus(resolved === 1 ? 204 : 409);
});
const server = app.listen(4911, "127.0.0.1");
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => server.close(() => void Promise.all([db.$disconnect(), testOwner ? testOwner.$disconnect() : undefined])));
}
