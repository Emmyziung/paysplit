import type { z } from "zod";
import type { destinationQuery } from "@paysplit/contracts/destinations";
import type { Prisma, PrismaClient, SplitRule } from "../../generated/prisma/client.ts";
import { AuthError } from "../auth/auth.errors.ts";
import { idleSessionMs } from "../auth/session.service.ts";

export interface ConfigurationActor {
  customerId: string;
  sessionDigest: string;
  requestId: string;
}

const destinationRelations = {
  rules: { where: { archivedAt: null }, take: 1 },
  recipients: { orderBy: { number: "desc" }, take: 1 },
} as const satisfies Prisma.DestinationInclude;

export type DestinationRow = Prisma.DestinationGetPayload<{ include: typeof destinationRelations }>;

export async function configurationWrite<T>(
  db: PrismaClient, actor: ConfigurationActor, command: (tx: Prisma.TransactionClient, now: Date) => Promise<T>,
) {
  return db.$transaction(async (tx) => {
    const [customer] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "sandbox"."Customer"
      WHERE id = ${actor.customerId}::uuid AND "disabledAt" IS NULL AND "recoveryPendingAt" IS NULL
      FOR UPDATE
    `;
    if (!customer) throw new AuthError("UNAUTHENTICATED");

    const now = new Date();
    const [session] = await tx.$queryRaw<{ digest: string }[]>`
      SELECT digest FROM "sandbox"."CustomerSession"
      WHERE digest = ${actor.sessionDigest} AND "customerId" = ${actor.customerId}::uuid
        AND "revokedAt" IS NULL AND "expiresAt" > ${now}
        AND "lastSeenAt" > ${new Date(now.getTime() - idleSessionMs)}
      FOR UPDATE
    `;
    if (!session) throw new AuthError("UNAUTHENTICATED");
    return command(tx, now);
  });
}

export function auditConfiguration(
  tx: Prisma.TransactionClient, actor: ConfigurationActor, subject: { id: string; revision: number }, action: string,
) {
  return tx.configurationAudit.createMany({
    data: { customerId: actor.customerId, subjectId: subject.id, revision: subject.revision, action, requestId: actor.requestId },
  });
}

export function snapshotRule(tx: Prisma.TransactionClient, rule: SplitRule, recipientNumber: number | null) {
  return tx.splitRuleRevision.createMany({ data: {
    customerId: rule.customerId, ruleId: rule.id, number: rule.revision, destinationId: rule.destinationId,
    recipientNumber, name: rule.name, status: rule.status, fixedMinor: rule.fixedMinor,
    basisPoints: rule.basisPoints, priority: rule.priority,
  } });
}

export async function ownedDestination(
  db: Prisma.TransactionClient, customerId: string, id: string, kind?: string,
) {
  const row = await db.destination.findFirst({
    where: { id, customerId, archivedAt: null, kind }, include: destinationRelations,
  });
  if (!row) throw new AuthError("RESOURCE_NOT_FOUND");
  return row;
}

export function destinationsRepository(db: PrismaClient) {
  return {
    db,
    read: (actor: ConfigurationActor, id: string) => ownedDestination(db, actor.customerId, id),
    async list(actor: ConfigurationActor, query: z.infer<typeof destinationQuery>) {
      const where = { customerId: actor.customerId, archivedAt: null, kind: query.kind };
      if (query.after) {
        const cursor = await db.destination.findFirst({ where: { ...where, id: query.after }, select: { id: true } });
        if (!cursor) throw new AuthError("RESOURCE_NOT_FOUND");
      }
      return db.destination.findMany({
        where, include: destinationRelations, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: query.limit + 1, ...(query.after ? { cursor: { id: query.after }, skip: 1 } : {}),
      });
    },
    write: <T>(actor: ConfigurationActor, command: (tx: Prisma.TransactionClient, now: Date) => Promise<T>) =>
      configurationWrite(db, actor, command),
  };
}

export { destinationRelations };

export type DestinationsRepository = ReturnType<typeof destinationsRepository>;
