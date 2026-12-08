import type { Prisma, PrismaClient } from "../../generated/prisma/client.ts";
import { AuthError } from "../auth/auth.errors.ts";
import {
  auditConfiguration, snapshotRule, type ConfigurationActor, type DestinationRow,
} from "../destinations/destinations.repository.ts";

const ruleRelations = { destination: true } as const satisfies Prisma.SplitRuleInclude;
export type SplitRuleRow = Prisma.SplitRuleGetPayload<{ include: typeof ruleRelations }>;
export const ruleOrder = [
  { priority: "asc" }, { createdAt: "asc" }, { id: "asc" },
] satisfies Prisma.SplitRuleOrderByWithRelationInput[];

export async function ownedRule(db: Prisma.TransactionClient, customerId: string, id: string, includeArchived = false) {
  const rule = await db.splitRule.findFirst({
    where: { id, customerId, archivedAt: includeArchived ? undefined : null }, include: ruleRelations,
  });
  if (!rule) throw new AuthError("RESOURCE_NOT_FOUND");
  return rule;
}

export function activeRules(db: Prisma.TransactionClient, customerId: string) {
  return db.splitRule.findMany({
    where: { customerId, archivedAt: null, status: "active" },
    select: { id: true, fixedMinor: true, basisPoints: true, priority: true, revision: true }, orderBy: ruleOrder,
  });
}

export function rejectCurrentRule(destination: DestinationRow, except?: string) {
  const linked = destination.rules[0];
  if (linked && linked.id !== except) throw new AuthError("RULE_EXISTS", { resourceId: linked.id });
}

export async function writeRule(
  tx: Prisma.TransactionClient, actor: ConfigurationActor, data: Prisma.SplitRuleUncheckedCreateInput,
  destination: DestinationRow, action: string, prior?: SplitRuleRow,
) {
  const row = prior
    ? await tx.splitRule.update({
      where: { customerId_id: { customerId: actor.customerId, id: prior.id } },
      data: { ...data, revision: { increment: 1 } }, include: ruleRelations,
    })
    : await tx.splitRule.create({ data: { ...data, customerId: actor.customerId }, include: ruleRelations });
  await snapshotRule(tx, row, destination.recipients[0]?.number ?? null);
  await auditConfiguration(tx, actor, row, action);
  return row;
}

export function listRules(
  db: PrismaClient, where: Prisma.SplitRuleWhereInput, limit: number, after?: string,
) {
  return db.splitRule.findMany({
    where, include: ruleRelations, orderBy: ruleOrder,
    take: limit + 1, ...(after ? { cursor: { id: after }, skip: 1 } : {}),
  });
}
