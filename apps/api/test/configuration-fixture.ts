import { randomBytes, randomUUID } from "node:crypto";
import { authHeaders } from "@paysplit/contracts";
import { destinationPaths } from "@paysplit/contracts/destinations";
import { splitRulePaths } from "@paysplit/contracts/split-rules";
import { PrismaPg } from "@prisma/adapter-pg";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { validateDatabaseTarget } from "../src/database-config.ts";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import type { RecipientProvider } from "../src/infrastructure/payments/paystack-recipients.ts";
import { AuthError } from "../src/modules/auth/auth.errors.ts";
import { createAuthService } from "../src/modules/auth/auth.service.ts";
import type { AuthProvider, VerifiedIdentity } from "../src/modules/auth/auth.types.ts";
import { createSessionRepository } from "../src/modules/auth/session.repository.ts";
import { createSessionService } from "../src/modules/auth/session.service.ts";
import { createBankChangesService } from "../src/modules/destinations/bank-changes.service.ts";
import { destinationsRepository } from "../src/modules/destinations/destinations.repository.ts";
import { createDestinationsService } from "../src/modules/destinations/destinations.service.ts";
import { recipientEncryption } from "../src/modules/destinations/recipient-encryption.ts";
import { onboardingRepository } from "../src/modules/onboarding/onboarding.repository.ts";
import { createOnboardingService } from "../src/modules/onboarding/onboarding.service.ts";
import { createSplitRuleReviews } from "../src/modules/split-rules/split-rule-reviews.service.ts";
import { createSplitRulesService } from "../src/modules/split-rules/split-rules.service.ts";

export const fixturePassword = "PaySplit1!";
const bank = { code: "001", name: "Paystack Test Bank" };
export const fixtureRecipients: RecipientProvider = {
  async banks() { return [bank]; },
  async resolve(code, accountNumber) {
    if (code !== bank.code || !["0001000042", "0001000043"].includes(accountNumber)) return null;
    return { bank, accountNumber, accountName: accountNumber.endsWith("42") ? "Sandbox Recipient" : "Sandbox Replacement" };
  },
};

export function configurationFixture() {
  const url = process.env.DATABASE_URL;
  if (!url || process.env.PAY_SPLIT_DATABASE_TARGET !== "test") throw Error("Use the dedicated paysplit_test environment");
  validateDatabaseTarget(url, "test");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 4 }) });
  const bffToken = randomBytes(32).toString("hex");
  const identities = new Map<string, VerifiedIdentity>();
  const fail = async () => { throw Error("Unexpected provider call"); };
  const authentication: AuthProvider = {
    register: fail, resend: fail, confirm: fail, requestRecovery: fail, verifyRecovery: fail, verifyPassword: fail,
    async signIn(email, password) {
      const identity = identities.get(email);
      if (password !== fixturePassword || !identity) throw new AuthError("INVALID_CREDENTIALS");
      return identity;
    },
  };
  const store = createSessionRepository(db);
  const limit = async () => {};
  const auth = createAuthService({ repository: store, provider: authentication, limit });
  const sessions = createSessionService(store);
  const repository = destinationsRepository(db);
  const settings = { workflows: { NG: randomUUID() }, nigeriaPayments: true };
  const onboarding = createOnboardingService({ repository: onboardingRepository(db), ...settings });
  const encryption = recipientEncryption(randomBytes(32).toString("base64url"));
  if (!encryption) throw Error("No fixture recipient encryption");
  const destinations = createDestinationsService(repository, { encryption, provider: fixtureRecipients, limit });
  const splitRules = createSplitRulesService(db, onboarding);
  const app = createApp(db, { auth, bffToken, destinations, splitRules,
    bankChanges: createBankChangesService(repository, encryption, settings, auth),
    ruleReviews: createSplitRuleReviews(db, settings, auth),
  });

  function call(method: "get" | "post" | "put", path: string, credential: string) {
    return request(app)[method](path).set("Authorization", `Bearer ${bffToken}`)
      .set(authHeaders.session, credential).set(authHeaders.clientIp, "192.0.2.60");
  }
  return {
    db, destinations, sessions, call,
    async customer(approved = false) {
      const identity = { supabaseUserId: randomUUID(), email: `m4-${randomUUID()}@example.test`, firstName: "Sandbox", lastName: "User" };
      const user = await db.customer.create({ data: { ...identity, country: "NG", phone: "+2348023456789" } });
      identities.set(identity.email, identity);
      const check = approved ? await db.verificationAttempt.create({ data: {
        customerId: user.id, country: "NG", workflowId: settings.workflows.NG, providerSessionId: randomUUID(),
        status: "approved", reviewedAt: new Date(), method: "nigerian_lookup", approvedAt: new Date(),
      } }) : undefined;
      return { id: user.id, credential: (await sessions.issue(user.id, 0)).credential, verificationId: check?.id };
    },
    async wallet(credential: string, name = "Savings") {
      const response = await call("post", destinationPaths.collection, credential).send({ kind: "wallet", name, category: "Savings" }).expect(201);
      return response.body as { id: string; revision: number };
    },
    async lookup(credential: string, accountNumber = "0001000042") {
      return (await call("post", destinationPaths.lookup, credential).send({ bankCode: "001", accountNumber }).expect(200)).body as
        { lookupId: string; accountName: string; maskedAccountNumber: string };
    },
    async beneficiary(credential: string) {
      const { lookupId } = await this.lookup(credential);
      const response = await call("post", destinationPaths.collection, credential)
        .send({ kind: "beneficiary", name: "Rent", category: "Rent", lookupId }).expect(201);
      return response.body as { id: string; revision: number; maskedAccountNumber: string };
    },
    async rule(credential: string, destinationId: string, allocation = { method: "fixed", amountMinor: "2000000", currency: "NGN" } as unknown) {
      return (await call("post", splitRulePaths.collection, credential).send({
        name: "Monthly", destinationId, priority: 1, allocation,
      }).expect(201)).body as { id: string; revision: number };
    },
  };
}
