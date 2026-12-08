import type { lookupAccount } from "@paysplit/contracts/destinations";
import type { z } from "zod";
import type { Prisma } from "../../generated/prisma/client.ts";
import type { RecipientProvider } from "../../infrastructure/payments/paystack-recipients.ts";
import { AuthError } from "../auth/auth.errors.ts";
import type { AuthRateLimit } from "../auth/rate-limit.ts";
import { reviewLifetimeMs } from "./configuration-review.ts";
import type { ConfigurationActor, DestinationsRepository } from "./destinations.repository.ts";
import type { recipientEncryption } from "./recipient-encryption.ts";

export type RecipientEncryption = NonNullable<ReturnType<typeof recipientEncryption>>;

export async function ownedLookup(
  tx: Prisma.TransactionClient, actor: ConfigurationActor, id: string, now: Date,
) {
  const lookup = await tx.recipientLookup.findFirst({
    where: { id, customerId: actor.customerId, sessionDigest: actor.sessionDigest, consumedAt: null, expiresAt: { gt: now } },
  });
  if (!lookup) throw new AuthError("REVIEW_REQUIRED");
  return lookup;
}

export async function consumeLookup(tx: Prisma.TransactionClient, id: string, now: Date) {
  const result = await tx.recipientLookup.updateMany({ where: { id, consumedAt: null }, data: { consumedAt: now } });
  if (result.count !== 1) throw new AuthError("REVIEW_REQUIRED");
}

export function createRecipientLookups({
  repository, provider, encryption, limit,
}: {
  repository: DestinationsRepository; provider?: RecipientProvider; encryption?: RecipientEncryption; limit?: AuthRateLimit;
}) {
  return {
    async banks() {
      if (!provider || !encryption) throw new AuthError("CONFIGURATION_UNAVAILABLE");
      return { items: await provider.banks() };
    },
    async lookup(actor: ConfigurationActor, input: z.infer<typeof lookupAccount>, ip: string) {
      if (!provider || !encryption || !limit) throw new AuthError("CONFIGURATION_UNAVAILABLE");
      await limit("recipientLookup", ip, actor.customerId);
      const recipient = await provider.resolve(input.bankCode, input.accountNumber);
      if (!recipient || recipient.accountNumber !== input.accountNumber || recipient.bank.code !== input.bankCode) {
        throw new AuthError("RECIPIENT_INVALID");
      }
      const maskedAccountNumber = `******${recipient.accountNumber.slice(-4)}`;
      const encryptedAccount = encryption.encrypt(actor.customerId, input.bankCode, {
        accountNumber: recipient.accountNumber, accountName: recipient.accountName,
      });
      return repository.write(actor, async (tx, now) => {
        const expiresAt = new Date(now.getTime() + reviewLifetimeMs);
        const lookup = await tx.recipientLookup.create({ data: {
          customerId: actor.customerId, sessionDigest: actor.sessionDigest, expiresAt,
          bankCode: recipient.bank.code, bankName: recipient.bank.name, encryptedAccount, maskedAccountNumber,
        }, select: { id: true } });
        return { lookupId: lookup.id, expiresAt: expiresAt.toISOString(), bank: recipient.bank,
          maskedAccountNumber, accountName: recipient.accountName };
      });
    },
  };
}
