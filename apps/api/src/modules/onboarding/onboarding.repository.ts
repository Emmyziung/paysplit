import { marketCountry, type VerificationStatus } from "@paysplit/contracts/onboarding";
import type { Prisma, PrismaClient, VerificationAttempt } from "../../generated/prisma/client.ts";
import { AuthError } from "../auth/auth.errors.ts";
import { enqueueNotice } from "../notifications/events.ts";
import { approvalRefreshMs, type MarketWorkflows, type ProviderDecision } from "./onboarding.domain.ts";

const current = { supersededAt: null };
const approved = { OR: [{ approvedAt: { not: null } }, { status: "approved" }] };
const snapshotFields = {
  email: true,
  createdAt: true,
  country: true,
  phone: true,
  verificationAttempts: { where: current, take: 1 },
  _count: { select: { verificationAttempts: { where: approved } } },
} as const;

export function onboardingRepository(db: PrismaClient) {
  async function withCustomer<T>(customerId: string, change: (tx: Prisma.TransactionClient) => Promise<T>) {
    return db.$transaction(async (tx) => {
      const [customer] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "sandbox"."Customer" WHERE id = ${customerId}::uuid
        AND "disabledAt" IS NULL AND "recoveryPendingAt" IS NULL FOR UPDATE
      `;
      if (!customer) throw new AuthError("UNAUTHENTICATED");
      return change(tx);
    });
  }

  async function read(customerId: string) {
    const customer = await db.customer.findFirst({
      where: { id: customerId, disabledAt: null, recoveryPendingAt: null }, select: snapshotFields,
    });
    if (!customer) throw new AuthError("UNAUTHENTICATED");
    return {
      email: customer.email,
      memberSince: customer.createdAt.toISOString(),
      profile: { country: customer.country, phone: customer.phone },
      attempt: customer.verificationAttempts[0] ?? null,
      completed: customer._count.verificationAttempts > 0,
    };
  }

  async function supersede(tx: Prisma.TransactionClient, attempt: VerificationAttempt, now: Date) {
    await tx.verificationAttempt.update({
      where: { id: attempt.id },
      data: { supersededAt: now, refreshAt: null, claimUntil: null, revision: { increment: 1 } },
    });
    await tx.verificationAudit.createMany({
      data: { attemptId: attempt.id, action: "superseded", status: attempt.status },
    });
  }

  return {
    read,
    save(customerId: string, profile: { country: string; phone: string }, now: Date) {
      return withCustomer(customerId, async (tx) => {
        const prior = await tx.customer.findUniqueOrThrow({ where: { id: customerId }, select: snapshotFields });
        const attempt = prior.verificationAttempts[0];
        if (prior.country !== profile.country) {
          if (prior._count.verificationAttempts > 0) {
            throw new AuthError("VALIDATION_FAILED", {
              fields: { country: ["Your country is locked after identity verification."] },
            });
          }
          if (attempt) await supersede(tx, attempt, now);
        }
        await tx.customer.update({ where: { id: customerId }, data: profile });
      });
    },
    reserve(customerId: string, workflows: MarketWorkflows, replace: { id: string; revision: number } | undefined, now: Date) {
      return withCustomer(customerId, async (tx) => {
        const customer = await tx.customer.findUniqueOrThrow({ where: { id: customerId }, select: snapshotFields });
        if (customer._count.verificationAttempts > 0) throw new AuthError("VERIFICATION_CONFLICT");
        const country = marketCountry.safeParse(customer.country);
        if (!country.success || !customer.phone) throw new AuthError("VERIFICATION_CONFLICT");
        const workflowId = workflows[country.data];
        if (!workflowId) throw new AuthError("VERIFICATION_UNAVAILABLE");
        const prior = customer.verificationAttempts[0];
        if (prior?.country === country.data && prior.workflowId === workflowId &&
            !(prior.id === replace?.id && prior.revision === replace.revision && !prior.refreshAt)) return prior;
        if (prior) await supersede(tx, prior, now);
        const attempt = await tx.verificationAttempt.create({ data: { customerId, country: country.data, workflowId } });
        await tx.verificationAudit.createMany({ data: { attemptId: attempt.id, action: "started", status: attempt.status } });
        return attempt;
      });
    },
    async claim(attempt: VerificationAttempt, now: Date, until: Date) {
      const result = await db.verificationAttempt.updateMany({
        where: { id: attempt.id, revision: attempt.revision, ...current,
          OR: [{ claimUntil: null }, { claimUntil: { lte: now } }] },
        data: { claimUntil: until },
      });
      return result.count === 1;
    },
    async release(id: string, until: Date) {
      await db.verificationAttempt.updateMany({ where: { id, claimUntil: until }, data: { claimUntil: null } });
    },
    async attach(attempt: VerificationAttempt, until: Date, session: { sessionId: string; expiresAt: Date | null }) {
      const result = await db.verificationAttempt.updateMany({
        where: { id: attempt.id, revision: attempt.revision, claimUntil: until, providerSessionId: null, ...current },
        data: { providerSessionId: session.sessionId, captureExpiresAt: session.expiresAt, revision: { increment: 1 } },
      });
      return result.count === 1;
    },
    async saveDecision(attempt: VerificationAttempt, until: Date, decision: ProviderDecision, status: VerificationStatus, now: Date) {
      return db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "sandbox"."Customer" WHERE id = ${attempt.customerId}::uuid FOR UPDATE`;
        const method = status === "approved" ? decision.approvedMethod : null;
        const update = await tx.verificationAttempt.updateMany({
          where: { id: attempt.id, revision: attempt.revision, claimUntil: until, ...current },
          data: {
            status, method, captureExpiresAt: decision.expiresAt ?? attempt.captureExpiresAt,
            reviewedAt: now,
            approvedAt: attempt.approvedAt ?? (status === "approved" || attempt.status === "approved" ? now : null),
            refreshAt: null, refreshFailures: 0, revision: { increment: 1 },
          },
        });
        if (update.count && (attempt.status !== status || attempt.method !== method)) {
          await tx.verificationAudit.createMany({ data: { attemptId: attempt.id, status, action: "decision" } });
          const kind = status === "approved" ? "verification_approved" : status === "rejected" ? "verification_rejected" :
            status === "action_required" || status === "reverification_required" ? "verification_action_required" : null;
          if (kind && attempt.status !== status) await enqueueNotice(tx, {
            customerId: attempt.customerId, kind, eventKey: `${attempt.id}:${attempt.revision + 1}`, createdAt: now,
          });
        }
        return update.count === 1;
      });
    },
    async defer(attempt: VerificationAttempt, until: Date, now: Date, routine: boolean) {
      const failures = Math.min(attempt.refreshFailures + 1, 6);
      const refreshAt = new Date(now.getTime() + 15_000 * 2 ** failures);
      await db.verificationAttempt.updateMany({
        where: { id: attempt.id, revision: attempt.revision, claimUntil: until, ...current },
        // A routine outage delays the next claim without invalidating still-fresh proof.
        data: { ...(routine ? { claimUntil: refreshAt } : { refreshAt }), refreshFailures: failures, revision: { increment: 1 } },
      });
    },
    async enqueue(event: { id: string; sessionId: string; attemptId?: string; workflowId?: string }, now: Date) {
      return db.$transaction(async (tx) => {
        const attempt = await tx.verificationAttempt.findFirst({
          where: { providerSessionId: event.sessionId, ...current,
            ...(event.attemptId ? { id: event.attemptId } : {}),
            ...(event.workflowId ? { workflowId: event.workflowId } : {}) },
          select: { id: true },
        });
        if (!attempt) return false;
        const receipt = await tx.providerEvent.createMany({
          data: { provider: "didit", type: "onboarding", reference: event.id }, skipDuplicates: true,
        });
        if (!receipt.count) return false;
        const update = await tx.verificationAttempt.updateMany({
          where: { id: attempt.id, ...current },
          data: { refreshAt: now, revision: { increment: 1 } },
        });
        return update.count === 1;
      });
    },
    due(now: Date, limit: number, workflows: MarketWorkflows) {
      return db.verificationAttempt.findMany({
        where: { ...current, providerSessionId: { not: null }, workflowId: { in: Object.values(workflows) },
          AND: [
            { OR: [{ claimUntil: null }, { claimUntil: { lte: now } }] },
            { OR: [{ refreshAt: { lte: now } }, { status: "approved", refreshAt: null,
              OR: [{ reviewedAt: null }, { reviewedAt: { lte: new Date(now.getTime() - approvalRefreshMs) } }] }] },
          ] },
        orderBy: [{ refreshAt: "asc" }, { reviewedAt: { sort: "asc", nulls: "first" } }, { id: "asc" }],
        take: limit,
      });
    },
  };
}

export type OnboardingRepository = ReturnType<typeof onboardingRepository>;
