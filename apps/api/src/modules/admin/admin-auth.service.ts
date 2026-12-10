import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { adminProfile, adminSession, type adminPasswordInput, type adminProfileInput, type adminRecoveryInput } from "@paysplit/contracts/admin";
import { z } from "zod";
import type { Admin, Prisma, PrismaClient } from "../../generated/prisma/client.ts";
import type { AdminAuthProvider, AdminProviderTokens } from "../../infrastructure/auth/supabase-admin-auth.ts";
import { AuthError } from "../auth/auth.errors.ts";
import type { VerifiedIdentity } from "../auth/auth.types.ts";
import type { AuthRateLimit } from "../auth/rate-limit.ts";
import { sessionDigest } from "../auth/session.service.ts";

const idleMs = 15 * 60_000;
const absoluteMs = 8 * 60 * 60_000;
const challengeMs = 5 * 60_000;
const proofSchema = z.object({ access_token: z.string(), refresh_token: z.string(), factorId: z.uuid() });
const enabled = { disabledAt: null, recoveryPendingAt: null };
type Audit = { adminId?: string; targetId?: string; requestId: string; action: string; outcome: string };
export const recordAdminAudit = (db: Prisma.TransactionClient, data: Audit) => db.adminAudit.createMany({ data });

function sameIdentity(admin: Admin, identity: VerifiedIdentity) {
  return admin.supabaseUserId === identity.supabaseUserId && admin.email === identity.email;
}

export function createAdminAuth(db: PrismaClient, provider: AdminAuthProvider, limit: AuthRateLimit, secret: string, clock = () => new Date()) {
  const key = createHmac("sha256", secret).update("paysplit-admin-mfa-v1").digest();

  function seal(proof: z.infer<typeof proofSchema>, digest: string) {
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, nonce).setAAD(Buffer.from(digest));
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(proof)), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString("base64url");
  }

  function unseal(sealed: string, digest: string) {
    const payload = Buffer.from(sealed, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key, payload.subarray(0, 12)).setAAD(Buffer.from(digest));
    decipher.setAuthTag(payload.subarray(12, 28));
    return proofSchema.parse(JSON.parse(Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]).toString()));
  }

  function summary(admin: Admin, expiresAt: Date) {
    const { id, firstName, lastName, phone, email } = admin;
    return adminSession.parse({ admin: { id, firstName, lastName, phone, email, permissions: admin.canPayIn
      ? ["admin:inspect", "admin:payin:test"] : ["admin:inspect"] }, expiresAt: expiresAt.toISOString() });
  }

  async function read(credential: string, tx: Prisma.TransactionClient) {
    const digest = sessionDigest(credential);
    const now = clock();
    const [row] = await tx.$queryRaw<{ adminId: string }[]>`
      SELECT "adminId" FROM "sandbox"."AdminSession" WHERE digest = ${digest}`;
    if (!row) throw new AuthError("UNAUTHENTICATED");
    await tx.$queryRaw`SELECT id FROM "sandbox"."Admin" WHERE id = ${row.adminId}::uuid FOR UPDATE`;
    const admin = await tx.admin.findFirst({ where: { id: row.adminId, ...enabled } });
    if (!admin) throw new AuthError("UNAUTHENTICATED");
    const [session] = await tx.adminSession.updateManyAndReturn({ where: {
      digest, adminId: admin.id, version: admin.credentialVersion, revokedAt: null,
      expiresAt: { gt: now }, lastSeenAt: { gt: new Date(now.getTime() - idleMs) },
    }, data: { lastSeenAt: now } });
    if (!session) throw new AuthError("UNAUTHENTICATED");
    return { admin, session, view: summary(admin, session.expiresAt) };
  }

  async function issue(tx: Prisma.TransactionClient, admin: Admin, now: Date, absolute?: Date) {
    const credential = randomBytes(32).toString("base64url");
    const expiresAt = absolute ?? new Date(now.getTime() + absoluteMs);
    await tx.adminSession.create({ data: {
      digest: sessionDigest(credential), adminId: admin.id, version: admin.credentialVersion, createdAt: now, lastSeenAt: now, expiresAt,
    } });
    return { ...summary(admin, expiresAt), credential };
  }

  async function verifyKnownFactor(admin: Admin, proof: { identity: VerifiedIdentity; tokens: AdminProviderTokens }, code: string) {
    if (!sameIdentity(admin, proof.identity) || !admin.factorId) throw new AuthError("INVALID_CREDENTIALS");
    const verified = await provider.verifyFactor(proof.tokens, admin.factorId, code);
    if (!sameIdentity(admin, verified.identity)) throw new AuthError("INVALID_CREDENTIALS");
    return verified.tokens;
  }

  async function replacePassword(admin: Admin, proof: AdminProviderTokens, password: string, requestId: string, credential?: string) {
    const now = clock();
    const version = admin.credentialVersion + 1;
    await db.$transaction(async tx => {
      if (credential) await read(credential, tx);
      const locked = await tx.admin.updateMany({ where: {
        id: admin.id, credentialVersion: admin.credentialVersion, disabledAt: null, factorId: admin.factorId,
        OR: [{ recoveryPendingAt: null }, { recoveryPendingAt: { lt: new Date(now.getTime() - 60_000) } }],
      }, data: { recoveryPendingAt: now, credentialVersion: version } });
      if (!locked.count) throw new AuthError("AUTH_UNAVAILABLE");
      await tx.adminSession.updateMany({ where: { adminId: admin.id, revokedAt: null }, data: { revokedAt: now } });
    });
    const finish = () => db.admin.updateMany({ where: { id: admin.id, credentialVersion: version }, data: { recoveryPendingAt: null } });
    try {
      await provider.updatePassword(proof, password);
    } catch (error) {
      if (error instanceof AuthError && error.code === "VALIDATION_FAILED") await finish();
      throw error;
    }
    await finish();
    await recordAdminAudit(db, { adminId: admin.id, requestId, action: "password_replaced", outcome: "success" });
  }

  return {
    async begin(email: string, password: string, ip: string, requestId: string) {
      await limit("adminSignIn", ip, email);
      const admin = await db.admin.findFirst({ where: { email, ...enabled } });
      if (!admin) throw new AuthError("INVALID_CREDENTIALS");
      const proof = await provider.password(email, password);
      if (!sameIdentity(admin, proof.identity)) throw new AuthError("INVALID_CREDENTIALS");
      const factor = await provider.factor(proof.tokens, admin.factorId);
      const challenge = randomBytes(32).toString("base64url");
      const now = clock();
      const expiresAt = new Date(now.getTime() + challengeMs);
      const digest = sessionDigest(challenge);
      await db.$transaction(async tx => {
        await tx.adminChallenge.deleteMany({ where: { expiresAt: { lte: now } } });
        await tx.adminChallenge.create({ data: { digest, adminId: admin.id, version: admin.credentialVersion,
          proof: seal({ ...proof.tokens, factorId: factor.id }, digest), expiresAt } });
        await recordAdminAudit(tx, { adminId: admin.id, requestId, action: "sign_in", outcome: "mfa_required" });
      });
      return { challenge, expiresAt: expiresAt.toISOString(), enrollmentSecret: factor.secret };
    },
    async finish(challenge: string, code: string, ip: string, requestId: string) {
      const digest = sessionDigest(challenge);
      const entry = await db.adminChallenge.findFirst({ where: { digest, expiresAt: { gt: clock() }, admin: enabled }, include: { admin: true } });
      await limit("adminMfa", ip, entry?.adminId);
      if (!entry || entry.version !== entry.admin.credentialVersion) throw new AuthError("INVALID_CREDENTIALS");
      const { factorId, ...proof } = unseal(entry.proof, digest);
      const result = await provider.verifyFactor(proof, factorId, code);
      if (!sameIdentity(entry.admin, result.identity)) throw new AuthError("INVALID_CREDENTIALS");
      return db.$transaction(async tx => {
        const now = clock();
        const [admin] = await tx.admin.updateManyAndReturn({ where: {
          id: entry.adminId, ...enabled, credentialVersion: entry.version, OR: [{ factorId: null }, { factorId }],
        }, data: { factorId } });
        if (!admin) throw new AuthError("INVALID_CREDENTIALS");
        const consumed = await tx.adminChallenge.deleteMany({ where: { digest, expiresAt: { gt: now } } });
        if (!consumed.count) throw new AuthError("INVALID_CREDENTIALS");
        await recordAdminAudit(tx, { adminId: admin.id, requestId, action: "sign_in", outcome: "success" });
        return issue(tx, admin, now);
      });
    },
    read,
    async session(credential: string) { return db.$transaction(async tx => (await read(credential, tx)).view); },
    async signOut(credential: string, requestId: string) {
      await db.$transaction(async tx => {
        const { admin, session } = await read(credential, tx);
        await tx.adminSession.updateMany({ where: { digest: session.digest }, data: { revokedAt: clock() } });
        await recordAdminAudit(tx, { adminId: admin.id, requestId, action: "sign_out", outcome: "success" });
      });
    },
    async requestRecovery(email: string, ip: string) {
      await limit("adminRecovery", ip, email);
      if (await db.admin.findFirst({ where: { email, disabledAt: null }, select: { id: true } })) await provider.requestRecovery(email);
    },
    async recover(input: z.infer<typeof adminRecoveryInput>, ip: string, requestId: string) {
      await limit("adminRecoveryComplete", ip);
      const proof = await provider.recovery(input.tokenHash);
      const admin = await db.admin.findFirst({ where: { supabaseUserId: proof.identity.supabaseUserId, disabledAt: null } });
      if (!admin) throw new AuthError("INVALID_LINK");
      await limit("adminMfa", ip, admin.id);
      const verified = await verifyKnownFactor(admin, proof, input.code);
      await replacePassword(admin, verified, input.password, requestId);
    },
    async changePassword(credential: string, input: z.infer<typeof adminPasswordInput>, ip: string, requestId: string) {
      const { admin } = await db.$transaction(tx => read(credential, tx));
      await limit("adminMfa", ip, admin.id);
      const proof = await provider.password(admin.email, input.currentPassword);
      await replacePassword(admin, await verifyKnownFactor(admin, proof, input.code), input.password, requestId, credential);
    },
    async updateProfile(credential: string, input: z.infer<typeof adminProfileInput>, requestId: string) {
      return db.$transaction(async tx => {
        const { admin, session } = await read(credential, tx);
        const profile = await tx.admin.update({ where: { id: admin.id }, data: input });
        await recordAdminAudit(tx, { adminId: admin.id, targetId: admin.id, requestId, action: "profile_updated", outcome: "success" });
        return adminProfile.parse(summary(profile, session.expiresAt).admin);
      });
    },
    async stepUp(admin: Admin, password: string, code: string, ip: string) {
      await limit("adminMfa", ip, admin.id);
      await verifyKnownFactor(admin, await provider.password(admin.email, password), code);
    },
    async rotate(tx: Prisma.TransactionClient, admin: Admin, session: { digest: string; expiresAt: Date }) {
      const now = clock();
      await tx.adminSession.updateMany({ where: { digest: session.digest }, data: { revokedAt: now } });
      return issue(tx, admin, now, session.expiresAt);
    },
  };
}

export type AdminAuth = ReturnType<typeof createAdminAuth>;
