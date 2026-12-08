import { createHash, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { createApp } from "../src/app.ts";
import { validateDatabaseTarget } from "../src/database-config.ts";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { AuthError } from "../src/modules/auth/auth.errors.ts";
import { createAuthService } from "../src/modules/auth/auth.service.ts";
import type { AuthProvider, VerifiedIdentity } from "../src/modules/auth/auth.types.ts";
import { createAuthRateLimit } from "../src/modules/auth/rate-limit.ts";
import { createSessionRepository } from "../src/modules/auth/session.repository.ts";
import { onboardingRepository } from "../src/modules/onboarding/onboarding.repository.ts";
import { createOnboardingService } from "../src/modules/onboarding/onboarding.service.ts";
import { verificationFixture } from "./verification-fixture.ts";

const { PAY_SPLIT_DATABASE_TARGET, DATABASE_URL, BFF_TOKEN } = process.env;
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
};

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) });
const auth = createAuthService({ provider, repository: createSessionRepository(db), limit: createAuthRateLimit(db, BFF_TOKEN) });
const verification = verificationFixture();
const visits = new Map<string, number>();
const onboarding = createOnboardingService({
  repository: onboardingRepository(db),
  workflows: { NG: randomUUID(), AR: randomUUID(), US: randomUUID() },
  nigeriaPayments: true,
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
const app = createApp(db, { bffToken: BFF_TOKEN, auth, onboarding });
const server = app.listen(4911, "127.0.0.1");
for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => server.close(() => void db.$disconnect()));
