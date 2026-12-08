import { bankChangeReview, destinationView, type confirmReview, type reviewBankChange } from "@paysplit/contracts/destinations";
import { z } from "zod";
import { AuthError } from "../auth/auth.errors.ts";
import type { AuthService } from "../auth/auth.service.ts";
import { lockedEligibility, type EligibilitySettings } from "./configuration-eligibility.ts";
import { consumeReview, ownedReview, reviewLifetimeMs } from "./configuration-review.ts";
import {
  auditConfiguration, destinationRelations, ownedDestination, snapshotRule, type ConfigurationActor, type DestinationsRepository,
} from "./destinations.repository.ts";
import { recipientSummary, toDestinationView } from "./destinations.view.ts";
import { consumeLookup, ownedLookup, type RecipientEncryption } from "./recipient-lookups.ts";

const ruleReference = z.object({ id: z.uuid(), revision: z.int() });
const proposalSchema = z.object({
  destinationRevision: z.int(), recipientNumber: z.int(), lookupId: z.uuid(), eligibility: z.string(),
  rule: ruleReference.nullable(),
});
const resultSchema = z.object({ recipientNumber: z.int(), destination: z.record(z.string(), z.unknown()) });

export function createBankChangesService(
  repository: DestinationsRepository, encryption: RecipientEncryption, eligibility: EligibilitySettings,
  auth: Pick<AuthService, "verifyCurrentPassword">,
) {
  return {
    review(actor: ConfigurationActor, id: string, input: z.infer<typeof reviewBankChange>) {
      return repository.write(actor, async (tx, now) => {
        const state = await lockedEligibility(tx, actor.customerId, eligibility, now);
        if (!state.configureDrafts) throw new AuthError("CAPABILITY_DENIED");
        const row = await ownedDestination(tx, actor.customerId, id, "beneficiary");
        if (row.revision !== input.revision) throw new AuthError("STALE_CONFIGURATION");
        const recipient = row.recipients[0];
        if (!recipient) throw new AuthError("CONFIGURATION_UNAVAILABLE");
        const lookup = await ownedLookup(tx, actor, input.lookupId, now);
        const current = recipientSummary(actor.customerId, recipient, encryption);
        const proposed = recipientSummary(actor.customerId, lookup, encryption);
        const rule = row.rules[0];
        const expiresAt = new Date(Math.min(lookup.expiresAt.getTime(), now.getTime() + reviewLifetimeMs));
        const review = await tx.configurationReview.create({ data: {
          customerId: actor.customerId, sessionDigest: actor.sessionDigest, subjectId: id,
          operation: "bank_change", expiresAt, proposal: {
            destinationRevision: row.revision, recipientNumber: recipient.number, lookupId: lookup.id, eligibility: state.stamp,
            rule: rule ? { id: rule.id, revision: rule.revision } : null,
          },
        }, select: { id: true } });
        return bankChangeReview.parse({
          reviewId: review.id, expiresAt: expiresAt.toISOString(), destinationId: id, requiresPassword: true,
          current, proposed, pausesRule: rule?.status === "active"
            ? { id: rule.id, revision: rule.revision, name: rule.name, status: rule.status } : null,
        });
      });
    },
    async confirm(actor: ConfigurationActor, id: string, input: z.infer<typeof confirmReview>, ip: string) {
      await ownedDestination(repository.db, actor.customerId, id, "beneficiary");
      const scope = { id: input.reviewId, subjectId: id, operations: ["bank_change"] };
      const initial = await ownedReview(repository.db, actor, scope, new Date());
      const credentialVersion = initial.consumedAt ? null :
        await auth.verifyCurrentPassword(actor.customerId, input.password ?? "", ip);
      return repository.write(actor, async (tx, now) => {
        const review = await ownedReview(tx, actor, scope, now);
        if (review.consumedAt) {
          const receipt = resultSchema.parse(review.result);
          const saved = await tx.recipientRevision.findUniqueOrThrow({
            where: { customerId_destinationId_number: { customerId: actor.customerId, destinationId: id, number: receipt.recipientNumber } },
          });
          return destinationView.parse({ ...receipt.destination, ...recipientSummary(actor.customerId, saved, encryption) });
        }

        const state = await lockedEligibility(tx, actor.customerId, eligibility, now);
        if (!state.configureDrafts) throw new AuthError("CAPABILITY_DENIED");
        const proposal = proposalSchema.parse(review.proposal);
        if (state.credentialVersion !== credentialVersion || state.stamp !== proposal.eligibility) throw new AuthError("REVIEW_REQUIRED");
        const prior = await ownedDestination(tx, actor.customerId, id, "beneficiary");
        const rule = prior.rules[0];
        if (prior.revision !== proposal.destinationRevision || prior.recipients[0]?.number !== proposal.recipientNumber ||
            rule?.id !== proposal.rule?.id || rule?.revision !== proposal.rule?.revision) throw new AuthError("REVIEW_REQUIRED");
        const lookup = await ownedLookup(tx, actor, proposal.lookupId, now);
        const recipientNumber = proposal.recipientNumber + 1;
        if (rule?.status === "active") {
          const paused = await tx.splitRule.update({
            where: { customerId_id: { customerId: actor.customerId, id: rule.id } },
            data: { status: "paused", revision: { increment: 1 } },
          });
          await snapshotRule(tx, paused, proposal.recipientNumber);
          await auditConfiguration(tx, actor, paused, "rule.paused_for_bank_change");
        }
        const destination = await tx.destination.update({
          where: { customerId_id: { customerId: actor.customerId, id } },
          data: { revision: { increment: 1 }, recipients: { create: {
            number: recipientNumber, bankCode: lookup.bankCode, bankName: lookup.bankName,
            encryptedAccount: lookup.encryptedAccount, maskedAccountNumber: lookup.maskedAccountNumber,
          } } }, include: destinationRelations,
        });
        const result = toDestinationView(destination, encryption);
        if (result.kind !== "beneficiary") throw new AuthError("CONFIGURATION_UNAVAILABLE");
        const { accountName, ...safeResult } = result;
        await consumeLookup(tx, lookup.id, now);
        await consumeReview(tx, review.id, { recipientNumber, destination: safeResult }, now);
        await auditConfiguration(tx, actor, destination, "beneficiary.bank_changed");
        return { ...safeResult, accountName };
      });
    },
  };
}

export type BankChangesService = ReturnType<typeof createBankChangesService>;
