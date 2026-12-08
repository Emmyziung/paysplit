import { createHash } from "node:crypto";
import type { confirmReview } from "@paysplit/contracts/destinations";
import {
  createSplitRule, splitRuleReview, splitRuleView, type reviewSplitRule,
} from "@paysplit/contracts/split-rules";
import { z } from "zod";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { AuthError } from "../auth/auth.errors.ts";
import type { AuthService } from "../auth/auth.service.ts";
import { lockedEligibility, type EligibilitySettings } from "../destinations/configuration-eligibility.ts";
import { consumeReview, ownedReview, reviewLifetimeMs } from "../destinations/configuration-review.ts";
import {
  configurationWrite, ownedDestination, type ConfigurationActor, type DestinationRow,
} from "../destinations/destinations.repository.ts";
import { activeBudget, budgetWithRule, storageAllocation } from "./split-rules.domain.ts";
import { activeRules, ownedRule, rejectCurrentRule, writeRule, type SplitRuleRow } from "./split-rules.repository.ts";
import { toSplitRuleView } from "./split-rules.service.ts";

const expectedStatus = { activate: "draft", resume: "paused", amend: "active" } as const;
const destinationRef = z.object({ id: z.uuid(), revision: z.int(), recipientNumber: z.int().nullable() });
const proposalSchema = z.object({
  instruction: createSplitRule, revision: z.int(), currentDestination: destinationRef, nextDestination: destinationRef,
  eligibility: z.string(), activeSet: z.string(), requiresPassword: z.boolean(),
});
const ref = (row: DestinationRow) => ({ id: row.id, revision: row.revision, recipientNumber: row.recipients[0]?.number ?? null });
const equalRef = (snapshot: z.infer<typeof destinationRef>, row: DestinationRow) =>
  snapshot.id === row.id && snapshot.revision === row.revision && snapshot.recipientNumber === (row.recipients[0]?.number ?? null);

function activeSet(rules: Awaited<ReturnType<typeof activeRules>>) {
  return createHash("sha256").update(JSON.stringify(rules.map(({ id, revision }) => [id, revision]))).digest("base64url");
}

function requireReviewable(rule: SplitRuleRow, operation: keyof typeof expectedStatus, revision: number) {
  if (rule.status !== expectedStatus[operation] || rule.revision !== revision) throw new AuthError("REVIEW_REQUIRED");
}

export function createSplitRuleReviews(
  db: PrismaClient, settings: EligibilitySettings, auth: Pick<AuthService, "verifyCurrentPassword">,
) {
  return {
    review(actor: ConfigurationActor, id: string, input: z.infer<typeof reviewSplitRule>) {
      return configurationWrite(db, actor, async (tx, now) => {
        const rule = await ownedRule(tx, actor.customerId, id);
        const capabilities = await lockedEligibility(tx, actor.customerId, settings, now);
        if (!capabilities.activateRules) throw new AuthError("CAPABILITY_DENIED");
        requireReviewable(rule, input.operation, input.revision);
        const current = toSplitRuleView(rule, true);
        const instruction = input.operation === "amend" ? input.instruction : {
          name: current.name, destinationId: rule.destinationId, priority: current.priority, allocation: current.allocation,
        };
        const previous = await ownedDestination(tx, actor.customerId, rule.destinationId);
        const dest = instruction.destinationId === previous.id ? previous : await ownedDestination(tx, actor.customerId, instruction.destinationId);
        rejectCurrentRule(dest, rule.id);
        const active = await activeRules(tx, actor.customerId);
        const activeAfter = budgetWithRule(active, rule.id, instruction.allocation);
        if (activeAfter.overallocated) throw new AuthError("BUDGET_EXCEEDED");
        const requiresPassword = previous.kind === "beneficiary" || dest.kind === "beneficiary";
        const expiresAt = new Date(now.getTime() + reviewLifetimeMs);
        const review = await tx.configurationReview.create({ data: {
          customerId: actor.customerId, sessionDigest: actor.sessionDigest, subjectId: id, operation: input.operation,
          expiresAt, proposal: {
            instruction, revision: rule.revision, currentDestination: ref(previous), nextDestination: ref(dest),
            eligibility: capabilities.stamp, activeSet: activeSet(active), requiresPassword,
          },
        }, select: { id: true } });
        return splitRuleReview.parse({
          reviewId: review.id, operation: input.operation, expiresAt: expiresAt.toISOString(), requiresPassword, current,
          proposed: { name: instruction.name, allocation: instruction.allocation, priority: instruction.priority,
            destination: { id: dest.id, name: dest.name, category: dest.category, kind: dest.kind } },
          activeBefore: activeBudget(active), activeAfter,
        });
      });
    },
    async confirm(actor: ConfigurationActor, id: string, input: z.infer<typeof confirmReview>, ip: string) {
      await ownedRule(db, actor.customerId, id, true);
      const scope = { id: input.reviewId, subjectId: id, operations: ["activate", "resume", "amend"] };
      const initial = await ownedReview(db, actor, scope, new Date());
      const initialProposal = proposalSchema.parse(initial.proposal);
      const credentialVersion = !initial.consumedAt && initialProposal.requiresPassword
        ? await auth.verifyCurrentPassword(actor.customerId, input.password ?? "", ip) : undefined;

      return configurationWrite(db, actor, async (tx, now) => {
        const review = await ownedReview(tx, actor, scope, now);
        if (review.consumedAt) return splitRuleView.parse(review.result);

        const rule = await ownedRule(tx, actor.customerId, id);
        const capabilities = await lockedEligibility(tx, actor.customerId, settings, now);
        if (!capabilities.activateRules) throw new AuthError("CAPABILITY_DENIED");
        const proposal = proposalSchema.parse(review.proposal);
        if (capabilities.stamp !== proposal.eligibility ||
            (proposal.requiresPassword && credentialVersion !== capabilities.credentialVersion)) throw new AuthError("REVIEW_REQUIRED");
        const operation = z.enum(["activate", "resume", "amend"]).parse(review.operation);
        requireReviewable(rule, operation, proposal.revision);
        const previous = await ownedDestination(tx, actor.customerId, rule.destinationId);
        const instruction = proposal.instruction;
        const destination = instruction.destinationId === previous.id ? previous
          : await ownedDestination(tx, actor.customerId, instruction.destinationId);
        if (!equalRef(proposal.currentDestination, previous) || !equalRef(proposal.nextDestination, destination)) {
          throw new AuthError("REVIEW_REQUIRED");
        }
        rejectCurrentRule(destination, rule.id);
        const active = await activeRules(tx, actor.customerId);
        if (budgetWithRule(active, rule.id, instruction.allocation).overallocated) throw new AuthError("BUDGET_EXCEEDED");
        if (activeSet(active) !== proposal.activeSet) throw new AuthError("REVIEW_REQUIRED");
        const updated = await writeRule(tx, actor, {
          customerId: actor.customerId, destinationId: destination.id, name: instruction.name,
          priority: instruction.priority, ...storageAllocation(instruction.allocation), status: "active",
        }, destination, `rule.${operation}`, rule);
        const result = toSplitRuleView(updated, true);
        await consumeReview(tx, review.id, result, now);
        return result;
      });
    },
  };
}

export type SplitRuleReviews = ReturnType<typeof createSplitRuleReviews>;
