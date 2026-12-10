import {
  splitRuleForecast, splitRuleView, type createSplitRule, type editSplitRule, type splitRuleQuery,
} from "@paysplit/contracts/split-rules";
import type { z } from "zod";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.ts";
import { AuthError } from "../auth/auth.errors.ts";
import { configurationWrite, ownedDestination, type ConfigurationActor } from "../destinations/destinations.repository.ts";
import type { OnboardingService } from "../onboarding/onboarding.service.ts";
import { calculateAllocations } from "../split-execution/allocation.ts";
import { activeBudget, budgetWithRule, storageAllocation } from "./split-rules.domain.ts";
import { activeRules, listRules, ownedRule, rejectCurrentRule, ruleOrder, writeRule, type SplitRuleRow } from "./split-rules.repository.ts";

export function toSplitRuleView(row: SplitRuleRow, activationAllowed: boolean) {
  const { destination } = row;
  return splitRuleView.parse({
    id: row.id, revision: row.revision, status: row.status, name: row.name, priority: row.priority,
    createdAt: row.createdAt.toISOString(), activationAllowed,
    destination: { id: destination.id, name: destination.name, kind: destination.kind, category: destination.category },
    allocation: row.fixedMinor !== null ? { method: "fixed", amountMinor: row.fixedMinor.toString(), currency: "NGN" }
      : { method: "percentage", basisPoints: row.basisPoints },
  });
}

export function createSplitRulesService(db: PrismaClient, onboarding: Pick<OnboardingService, "overview">) {
  async function eligibility(actor: ConfigurationActor) {
    return (await onboarding.overview(actor.customerId)).capabilities;
  }

  return {
    async forecast(actor: ConfigurationActor) {
      const customerId = actor.customerId;
      const [preference, rules] = await db.$transaction([
        db.salaryPreference.findUnique({ where: { customerId }, select: { expectedAmountMinor: true } }),
        db.splitRule.findMany({ where: { customerId, status: "active", archivedAt: null, destination: { archivedAt: null } },
          include: { destination: true }, orderBy: ruleOrder }),
      ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
      const baseline = preference?.expectedAmountMinor;
      if (!baseline) return null;
      const calculation = calculateAllocations(baseline, baseline,
        rules.map((rule) => ({ ...rule, destinationKind: rule.destination.kind })), "forecast");
      const funded = calculation.outcomes.filter((outcome) => outcome.actual > 0n);
      const wallet = funded.filter(({ rule }) => rule.destinationKind === "wallet")
        .reduce((total, outcome) => total + outcome.actual, 0n);
      return splitRuleForecast.parse({
        baselineMinor: String(baseline), allocatedMinor: String(calculation.allocated), remainderMinor: String(calculation.remainder),
        walletMinor: String(wallet), beneficiaryMinor: String(calculation.allocated - wallet),
        allocations: funded.map(({ rule, actual }) => ({
          ruleId: rule.id, amountMinor: String(actual),
          destination: { id: rule.destination.id, kind: rule.destination.kind, name: rule.destination.name, category: rule.destination.category },
        })),
      });
    },
    async list(actor: ConfigurationActor, query: z.infer<typeof splitRuleQuery>) {
      const where = { customerId: actor.customerId, archivedAt: null, status: query.status };
      if (query.after && !await db.splitRule.findFirst({ where: { ...where, id: query.after }, select: { id: true } })) {
        throw new AuthError("RESOURCE_NOT_FOUND");
      }
      const [rows, active, capabilities] = await Promise.all([
        listRules(db, where, query.limit, query.after), activeRules(db, actor.customerId), eligibility(actor),
      ]);
      const items = rows.slice(0, query.limit).map((row) => toSplitRuleView(row, capabilities.activateRules));
      return { items, nextCursor: rows.length > query.limit ? items.at(-1)?.id ?? null : null, activeBudget: activeBudget(active) };
    },
    async read(actor: ConfigurationActor, id: string) {
      const [rule, capabilities, active] = await Promise.all([
        ownedRule(db, actor.customerId, id), eligibility(actor), activeRules(db, actor.customerId),
      ]);
      const result = toSplitRuleView(rule, capabilities.activateRules);
      return { ...result, projectedBudget: budgetWithRule(active, rule.id, result.allocation) };
    },
    async create(actor: ConfigurationActor, input: z.infer<typeof createSplitRule>) {
      const capabilities = await eligibility(actor);
      if (!capabilities.configureDrafts) throw new AuthError("CAPABILITY_DENIED");
      return configurationWrite(db, actor, async (tx) => {
        const destination = await ownedDestination(tx, actor.customerId, input.destinationId);
        rejectCurrentRule(destination);
        const row = await writeRule(tx, actor, {
          name: input.name, destinationId: destination.id, priority: input.priority,
          ...storageAllocation(input.allocation), customerId: actor.customerId,
        }, destination, "rule.draft_created");
        return toSplitRuleView(row, capabilities.activateRules);
      });
    },
    transition(actor: ConfigurationActor, id: string, revision: number, operation: "pause" | "archive") {
      return configurationWrite(db, actor, async (tx, now) => {
        const prior = await ownedRule(tx, actor.customerId, id);
        if (prior.revision !== revision || (operation === "pause" && prior.status !== "active")) {
          throw new AuthError("STALE_CONFIGURATION");
        }
        const destination = await ownedDestination(tx, actor.customerId, prior.destinationId);
        const row = await writeRule(tx, actor, {
          customerId: actor.customerId, destinationId: prior.destinationId, name: prior.name, priority: prior.priority,
          fixedMinor: prior.fixedMinor, basisPoints: prior.basisPoints,
          status: operation === "pause" ? "paused" : "archived", archivedAt: operation === "archive" ? now : null,
        }, destination, `rule.${operation === "pause" ? "paused" : "archived"}`, prior);
        return toSplitRuleView(row, false);
      });
    },
    async edit(actor: ConfigurationActor, id: string, input: z.infer<typeof editSplitRule>) {
      const capabilities = await eligibility(actor);
      if (!capabilities.configureDrafts) throw new AuthError("CAPABILITY_DENIED");
      return configurationWrite(db, actor, async (tx) => {
        const prior = await ownedRule(tx, actor.customerId, id);
        if (prior.revision !== input.revision) throw new AuthError("STALE_CONFIGURATION");
        const destination = await ownedDestination(tx, actor.customerId, input.destinationId);
        rejectCurrentRule(destination, id);
        const amount = storageAllocation(input.allocation);
        const changedInstruction = prior.destinationId !== destination.id || prior.priority !== input.priority ||
          prior.fixedMinor !== amount.fixedMinor || prior.basisPoints !== amount.basisPoints;
        if (prior.status === "active" && changedInstruction) throw new AuthError("REVIEW_REQUIRED");
        const row = await writeRule(tx, actor, {
          name: input.name, destinationId: destination.id, priority: input.priority, ...amount, customerId: actor.customerId,
        }, destination, "rule.edited", prior);
        return toSplitRuleView(row, capabilities.activateRules);
      });
    },
  };
}
