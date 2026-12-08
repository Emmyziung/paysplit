import type {
  CreateDestination, EditDestination, archiveDestination, destinationQuery,
} from "@paysplit/contracts/destinations";
import type { z } from "zod";
import { AuthError } from "../auth/auth.errors.ts";
import {
  auditConfiguration, ownedDestination, snapshotRule, destinationRelations,
  type ConfigurationActor, type DestinationsRepository,
} from "./destinations.repository.ts";
import { toDestinationView } from "./destinations.view.ts";
import { consumeLookup, createRecipientLookups, ownedLookup, type RecipientEncryption } from "./recipient-lookups.ts";
import type { RecipientProvider } from "../../infrastructure/payments/paystack-recipients.ts";
import type { AuthRateLimit } from "../auth/rate-limit.ts";

function walletData(input: Extract<CreateDestination | EditDestination, { kind: "wallet" }>) {
  return {
    name: input.name, category: input.category, description: input.description ?? null,
    targetMinor: input.targetMinor ? BigInt(input.targetMinor) : null,
  };
}

export function createDestinationsService(
  repository: DestinationsRepository,
  { encryption, provider, limit }: { encryption?: RecipientEncryption; provider?: RecipientProvider; limit?: AuthRateLimit } = {},
) {
  return {
    ...createRecipientLookups({ repository, provider, encryption, limit }),
    async list(actor: ConfigurationActor, query: z.infer<typeof destinationQuery>) {
      const rows = await repository.list(actor, query);
      const items = rows.slice(0, query.limit).map((row) => toDestinationView(row, encryption));
      return { items, nextCursor: rows.length > query.limit ? items.at(-1)?.id ?? null : null };
    },
    async read(actor: ConfigurationActor, id: string) {
      return toDestinationView(await repository.read(actor, id), encryption);
    },
    create(actor: ConfigurationActor, input: CreateDestination) {
      return repository.write(actor, async (tx, now) => {
        if (input.kind === "wallet") {
          const row = await tx.destination.create({
            data: { ...walletData(input), kind: "wallet", customerId: actor.customerId }, include: destinationRelations,
          });
          await auditConfiguration(tx, actor, row, "wallet.created");
          return toDestinationView(row);
        }
        if (!encryption || !provider) throw new AuthError("CONFIGURATION_UNAVAILABLE");
        const lookup = await ownedLookup(tx, actor, input.lookupId, now);
        const row = await tx.destination.create({ data: {
          kind: "beneficiary", customerId: actor.customerId, name: input.name,
          category: input.category, narration: input.narration ?? null,
          recipients: { create: {
            number: 1, bankCode: lookup.bankCode, bankName: lookup.bankName,
            encryptedAccount: lookup.encryptedAccount, maskedAccountNumber: lookup.maskedAccountNumber,
          } },
        }, include: destinationRelations });
        await consumeLookup(tx, lookup.id, now);
        await auditConfiguration(tx, actor, row, "beneficiary.created");
        return toDestinationView(row, encryption);
      });
    },
    edit(actor: ConfigurationActor, id: string, input: EditDestination) {
      return repository.write(actor, async (tx) => {
        const prior = await ownedDestination(tx, actor.customerId, id, input.kind);
        if (prior.revision !== input.revision) throw new AuthError("STALE_CONFIGURATION");
        const fields = input.kind === "wallet" ? walletData(input)
          : { name: input.name, category: input.category, narration: input.narration };
        const row = await tx.destination.update({
          where: { customerId_id: { customerId: actor.customerId, id } },
          data: { ...fields, revision: { increment: 1 } }, include: destinationRelations,
        });
        await auditConfiguration(tx, actor, row, `${input.kind}.edited`);
        return toDestinationView(row, encryption);
      });
    },
    archive(actor: ConfigurationActor, id: string, input: z.infer<typeof archiveDestination>) {
      return repository.write(actor, async (tx, now) => {
        const prior = await ownedDestination(tx, actor.customerId, id);
        const rule = prior.rules[0];
        if (prior.revision !== input.revision || rule?.id !== input.linkedRule?.id.toLowerCase() ||
            rule?.revision !== input.linkedRule?.revision) throw new AuthError("STALE_CONFIGURATION");

        // These Wallets are configuration-only until the ledger module supplies the funds and pending-activity guard.
        if (rule) {
          const archived = await tx.splitRule.update({
            where: { customerId_id: { customerId: actor.customerId, id: rule.id } },
            data: { archivedAt: now, status: "archived", revision: { increment: 1 } },
          });
          await snapshotRule(tx, archived, prior.recipients[0]?.number ?? null);
          await auditConfiguration(tx, actor, archived, "rule.archived_with_destination");
        }
        const row = await tx.destination.update({
          where: { customerId_id: { customerId: actor.customerId, id } },
          data: { archivedAt: now, revision: { increment: 1 } },
        });
        await auditConfiguration(tx, actor, row, `${prior.kind}.archived`);
      });
    },
  };
}

export type DestinationsService = ReturnType<typeof createDestinationsService>;
