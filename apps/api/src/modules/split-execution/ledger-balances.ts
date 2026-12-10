import type { Prisma } from "../../generated/prisma/client.ts";

export async function salaryBalance(tx: Prisma.TransactionClient, customerId: string) {
  const [row] = await tx.$queryRaw<{ balance: string; held: string }[]>`
    SELECT balance::text, held::text FROM "sandbox"."salary_funds"(${customerId}::uuid)
  `;
  const balance = BigInt(row.balance);
  const held = BigInt(row.held);
  return { balance, held, available: balance - held };
}

export async function walletBalances(tx: Prisma.TransactionClient, customerId: string, ids: readonly string[]) {
  if (ids.length === 0) return new Map<string, string>();
  const rows = await tx.$queryRaw<{ destinationId: string; amount: string }[]>`
    SELECT "destinationId", sum(CASE side WHEN 'credit' THEN "amountMinor" ELSE -"amountMinor" END)::text AS amount
    FROM "sandbox"."CustomerLedgerMovement"
    WHERE "customerId" = ${customerId}::uuid AND "destinationId" = ANY(${[...ids]}::uuid[]) AND account = 'wallet_liability'
    GROUP BY "destinationId"
  `;
  return new Map(rows.map(({ destinationId, amount }) => [destinationId, amount]));
}
