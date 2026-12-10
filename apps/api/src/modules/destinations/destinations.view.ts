import { destinationView, type DestinationView } from "@paysplit/contracts/destinations";
import { AuthError } from "../auth/auth.errors.ts";
import type { DestinationRow } from "./destinations.repository.ts";
import type { RecipientEncryption } from "./recipient-lookups.ts";

type SealedRecipient = {
  bankCode: string; bankName: string; encryptedAccount: string; maskedAccountNumber: string;
};

export function recipientSummary(customerId: string, recipient: SealedRecipient, encryption: RecipientEncryption) {
  const { accountName } = encryption.decrypt(customerId, recipient.bankCode, recipient.encryptedAccount);
  return {
    bank: { code: recipient.bankCode, name: recipient.bankName },
    maskedAccountNumber: recipient.maskedAccountNumber, accountName,
  };
}

export function toDestinationView(row: DestinationRow, encryption?: RecipientEncryption, balanceMinor = "0"): DestinationView {
  const rule = row.rules[0];
  const common = {
    id: row.id, revision: row.revision, name: row.name, currency: row.currency, category: row.category,
    createdAt: row.createdAt.toISOString(),
    linkedRule: rule ? { id: rule.id, name: rule.name, status: rule.status, revision: rule.revision } : null,
  };
  if (row.kind === "wallet") {
    return destinationView.parse({
      ...common, kind: row.kind, description: row.description, targetMinor: row.targetMinor?.toString() ?? null, balanceMinor,
    });
  }
  const recipient = row.recipients[0];
  if (row.kind !== "beneficiary" || !recipient || !encryption) throw new AuthError("CONFIGURATION_UNAVAILABLE");
  return destinationView.parse({
    ...common, kind: row.kind, narration: row.narration, ...recipientSummary(row.customerId, recipient, encryption),
  });
}
