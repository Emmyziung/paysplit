import type { PrismaClient } from "../../generated/prisma/client.ts";
import type { VerifiedIdentity } from "./auth.types.ts";
import { AuthError } from "./auth.errors.ts";

export function createSessionRepository(db: PrismaClient) {
  return {
    ensureCustomer(identity: VerifiedIdentity) {
      return db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${identity.supabaseUserId}::uuid::text, 8))`;
        const admin = await tx.admin.findFirst({
          where: { OR: [{ supabaseUserId: identity.supabaseUserId }, { email: identity.email }] }, select: { id: true },
        });
        if (admin) throw new AuthError("INVALID_CREDENTIALS");
        return tx.customer.upsert({ where: { supabaseUserId: identity.supabaseUserId }, create: identity, update: {} });
      });
    },
    async isAdminEmail(email: string) {
      return Boolean(await db.admin.findUnique({ where: { email }, select: { id: true } }));
    },
    currentIdentity(customerId: string) {
      return db.customer.findFirst({
        where: { id: customerId, disabledAt: null, recoveryPendingAt: null },
        select: { email: true, supabaseUserId: true, credentialVersion: true },
      });
    },
    async credentialVersion(email: string) {
      const customer = await db.customer.findUnique({ where: { email }, select: { credentialVersion: true } });
      return customer?.credentialVersion ?? 0;
    },
    async issue(input: {
      customerId: string; version: number; digest: string; now: Date; expiresAt: Date; previousDigest?: string;
    }) {
      return db.$transaction(async (tx) => {
        // Acquire the same customer row lock as password recovery before issuing a credential.
        const eligible = await tx.customer.updateMany({
          where: { id: input.customerId, credentialVersion: input.version, disabledAt: null, recoveryPendingAt: null },
          data: { lastSignedInAt: input.now },
        });
        if (!eligible.count) return null;
        if (input.previousDigest) {
          await tx.customerSession.updateMany({
            where: { digest: input.previousDigest, revokedAt: null }, data: { revokedAt: input.now },
          });
        }
        return tx.customerSession.create({ data: {
          digest: input.digest, customerId: input.customerId,
          createdAt: input.now, lastSeenAt: input.now, expiresAt: input.expiresAt,
        }, include: { customer: true } });
      });
    },
    async touch(digest: string, now: Date, oldestActivity: Date) {
      const [session] = await db.customerSession.updateManyAndReturn({
        where: {
          digest, revokedAt: null, expiresAt: { gt: now }, lastSeenAt: { gt: oldestActivity },
          customer: { disabledAt: null, recoveryPendingAt: null },
        },
        data: { lastSeenAt: now },
        include: { customer: true },
      });
      return session;
    },
    async revoke(digest: string, now: Date) {
      await db.customerSession.updateMany({ where: { digest, revokedAt: null }, data: { revokedAt: now } });
    },
    async startRecovery(customerId: string, now: Date, staleBefore: Date, expectedVersion?: number) {
      return db.$transaction(async (tx) => {
        const [customer] = await tx.customer.updateManyAndReturn({
          where: {
            id: customerId, disabledAt: null, credentialVersion: expectedVersion,
            OR: [{ recoveryPendingAt: null }, { recoveryPendingAt: { lt: staleBefore } }],
          },
          data: { credentialVersion: { increment: 1 }, recoveryPendingAt: now },
          select: { credentialVersion: true },
        });
        if (!customer) return null;
        await tx.customerSession.updateMany({
          where: { customerId, revokedAt: null }, data: { revokedAt: now },
        });
        return customer.credentialVersion;
      });
    },
    async finishRecovery(customerId: string, version: number) {
      const result = await db.customer.updateMany({
        where: { id: customerId, credentialVersion: version }, data: { recoveryPendingAt: null },
      });
      return result.count === 1;
    },
  };
}

export type SessionRepository = ReturnType<typeof createSessionRepository>;
