import type { Prisma } from "../../generated/prisma/client.ts";

export async function salaryBalance(tx: Prisma.TransactionClient, customerId: string) {
  const [row] = await tx.$queryRaw<{ amount: string }[]>`
    SELECT coalesce(sum(CASE side WHEN 'credit' THEN "amountMinor" ELSE -"amountMinor" END), 0)::text AS amount
    FROM "sandbox"."CustomerLedgerMovement"
    WHERE "customerId" = ${customerId}::uuid AND account = 'salary_liability'
  `;
  return row?.amount ?? "0";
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
