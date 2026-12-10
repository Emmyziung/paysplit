import { transactionView, type Transaction, type TransactionQuery } from "@paysplit/contracts/transactions";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.ts";
import { AuthError } from "../auth/auth.errors.ts";
import { paydayStart, paymentMonth, shiftMonth } from "../salary/salary-calendar.ts";

function movements(customerId: string) {
  return Prisma.sql`
    SELECT 'deposit:' || r.id::text AS id, r.reference,
      CASE WHEN r.classification = 'salary' THEN 'salary_deposit' ELSE 'other_deposit' END AS type,
      'incoming' AS direction, 'confirmed' AS status, r."amountMinor", r.currency,
      r."paidAt" AS "occurredAt", j."postedAt" AS "postedAt", 'Bank transfer' AS source,
      'Salary account' AS destination, 'Deposit' AS category, NULL::text AS "categoryFilter",
      NULL::text AS "ruleName", NULL::uuid AS "executionId", NULL::uuid AS "destinationId",
      NULL::text AS "relatedTransactionId", NULL::text AS "providerReference", NULL::text AS reason, NULL::text AS "customerFeeMinor"
    FROM "sandbox"."SalaryReceipt" r
    JOIN "sandbox"."LedgerJournal" j ON j."receiptId" = r.id AND j."customerId" = r."customerId"
    WHERE r."customerId" = ${customerId}::uuid
    UNION ALL
    SELECT 'wallet:' || w."outcomeId"::text, w."outcomeId"::text, 'wallet_allocation',
      'outgoing', 'confirmed', w."amountMinor", w.currency, w."postedAt", w."postedAt", 'Salary account',
      o."destinationName", d.category, 'wallet', o."ruleName", o."executionId", o."destinationId",
      NULL, NULL, NULL, NULL
    FROM "sandbox"."WalletAllocationEntry" w
    JOIN "sandbox"."SplitOutcome" o ON o.id = w."outcomeId" AND o."customerId" = w."customerId"
    JOIN "sandbox"."Destination" d ON d.id = o."destinationId" AND d."customerId" = o."customerId"
    WHERE w."customerId" = ${customerId}::uuid AND w.account = 'wallet_liability' AND w.side = 'credit'
    UNION ALL
    SELECT 'beneficiary:' || p."outcomeId"::text, p.reference, 'beneficiary_transfer', 'outgoing', p.status,
      p."amountMinor", 'NGN', p."createdAt", settlement."postedAt", 'Salary account', o."destinationName",
      d.category, 'beneficiary', o."ruleName", o."executionId", o."destinationId",
      CASE WHEN p.status = 'reversed' THEN 'reversal:' || p."outcomeId"::text END,
      p.reference, CASE WHEN p.status = 'failed' THEN
        CASE WHEN p.issue IN ('authorization_changed', 'provider_approval', 'provider_refused') THEN p.issue ELSE 'provider_failed' END
      END, '0'
    FROM "sandbox"."BeneficiaryPayout" p
    JOIN "sandbox"."SplitOutcome" o ON o.id = p."outcomeId" AND o."customerId" = p."customerId"
    JOIN "sandbox"."Destination" d ON d.id = o."destinationId" AND d."customerId" = o."customerId"
    LEFT JOIN "sandbox"."PayoutEntry" settlement ON settlement."outcomeId" = p."outcomeId"
      AND settlement.kind = 'settlement' AND settlement.account = 'salary_liability'
    WHERE p."customerId" = ${customerId}::uuid
    UNION ALL
    SELECT 'reversal:' || p."outcomeId"::text, p.reference || '-reversal', 'beneficiary_reversal', 'incoming', 'confirmed',
      entry."amountMinor", entry.currency, entry."postedAt", entry."postedAt", o."destinationName", 'Salary account',
      d.category, 'beneficiary', o."ruleName", o."executionId", o."destinationId",
      'beneficiary:' || p."outcomeId"::text, p.reference, NULL, '0'
    FROM "sandbox"."PayoutEntry" entry
    JOIN "sandbox"."BeneficiaryPayout" p ON p."outcomeId" = entry."outcomeId" AND p."customerId" = entry."customerId"
    JOIN "sandbox"."SplitOutcome" o ON o.id = p."outcomeId" AND o."customerId" = p."customerId"
    JOIN "sandbox"."Destination" d ON d.id = o."destinationId" AND d."customerId" = o."customerId"
    WHERE entry."customerId" = ${customerId}::uuid AND entry.kind = 'reversal' AND entry.account = 'salary_liability'
  `;
}

type Movement = Omit<Transaction, "occurredAt" | "amountMinor"> & { occurredAt: Date; amountMinor: bigint };
const fields = Prisma.sql`id, reference, type, direction, status, "amountMinor", currency, "occurredAt",
  source, destination, category, "ruleName", "executionId", "relatedTransactionId", "providerReference", "customerFeeMinor", reason`;

function view(row: Movement) {
  return transactionView.parse({
    ...row, customerFeeMinor: row.customerFeeMinor ?? undefined,
    amountMinor: String(row.amountMinor), occurredAt: row.occurredAt.toISOString(),
  });
}

const windowSize = 9;

export function createTransactions(db: PrismaClient) {
  return {
    async list(customerId: string, query: TransactionQuery) {
      const category = query.category ? Prisma.sql`AND "categoryFilter" = ${query.category}` : Prisma.empty;
      const destination = query.destinationId ? Prisma.sql`AND "destinationId" = ${query.destinationId}::uuid` : Prisma.empty;
      const source = Prisma.sql`WITH movements AS (${movements(customerId)}),
        filtered AS (SELECT * FROM movements WHERE true ${category} ${destination})`;
      const cursor = query.before ?? query.after;
      const anchor = cursor ? Prisma.sql`AND id = ${cursor}` : Prisma.empty;
      const position = query.before ? Prisma.sql`>` : Prisma.sql`<`;
      const order = query.before ? Prisma.sql`ASC` : Prisma.sql`DESC`;
      const boundary = cursor ? Prisma.sql`WHERE ("occurredAt", id) ${position}
        (SELECT "occurredAt", id FROM filtered WHERE id = ${cursor})` : Prisma.empty;
      const [summary, items] = await db.$transaction([
        db.$queryRaw<{ total: number; validCursor: boolean }[]>`${source}
          SELECT count(*)::int AS total, EXISTS(SELECT 1 FROM filtered WHERE true ${anchor}) AS "validCursor" FROM filtered`,
        db.$queryRaw<Movement[]>`${source}
          SELECT ${fields} FROM filtered ${boundary} ORDER BY "occurredAt" ${order}, id ${order} LIMIT ${query.limit + 1}`,
      ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
      if (cursor && !summary[0].validCursor) throw new AuthError("RESOURCE_NOT_FOUND");
      const more = items.length > query.limit;
      const page = items.slice(0, query.limit).map(view);
      if (query.before) page.reverse();
      return {
        items: page, total: summary[0].total,
        nextCursor: (query.before || more) ? page.at(-1)?.id ?? null : null,
        previousCursor: (query.after || (query.before && more)) ? page[0]?.id ?? null : null,
      };
    },
    async read(customerId: string, id: string) {
      const [row] = await db.$queryRaw<Movement[]>`WITH movements AS (${movements(customerId)})
        SELECT ${fields} FROM movements WHERE id = ${id}`;
      if (!row) throw new AuthError("RESOURCE_NOT_FOUND");
      return view(row);
    },
    async monthlyAllocations(customerId: string, fromMonth?: string, now = new Date()) {
      const current = paymentMonth(now);
      const cutoff = now.toISOString();
      const settled = Prisma.sql`status = 'confirmed' AND type IN ('wallet_allocation', 'beneficiary_transfer')
        AND "postedAt" <= ${cutoff}::timestamptz`;
      const [earliest] = await db.$queryRaw<{ posting: Date | null }[]>`WITH movements AS (${movements(customerId)})
        SELECT min("postedAt") AS posting FROM movements WHERE ${settled}`;
      if (!earliest.posting) return { months: [], previousMonth: null, nextMonth: null };
      const first = paymentMonth(earliest.posting);
      const start = fromMonth && fromMonth >= first && fromMonth <= current ? fromMonth : first;
      const dates = Array.from({ length: windowSize }, (_, index) => shiftMonth(start, index)).filter((month) => month <= current);
      const periods = dates.map((month) => Prisma.sql`(${month}, ${paydayStart(month, 1).toISOString()}::timestamptz,
        ${paydayStart(shiftMonth(month, 1), 1).toISOString()}::timestamptz)`);
      const months = await db.$queryRaw<{ month: string; walletAllocatedMinor: string; beneficiaryTransferredMinor: string }[]>`
        WITH movements AS (${movements(customerId)}), periods(month, starts, ends) AS (VALUES ${Prisma.join(periods)})
        SELECT periods.month,
          coalesce(sum("amountMinor") FILTER (WHERE type = 'wallet_allocation'), 0)::text AS "walletAllocatedMinor",
          coalesce(sum("amountMinor") FILTER (WHERE type = 'beneficiary_transfer'), 0)::text AS "beneficiaryTransferredMinor"
        FROM periods LEFT JOIN movements ON "postedAt" >= starts AND "postedAt" < ends AND ${settled}
        GROUP BY periods.month ORDER BY periods.month`;
      const previousStart = [first, shiftMonth(start, -windowSize)].sort().at(-1) ?? first;
      const next = shiftMonth(start, windowSize);
      return { months, previousMonth: start > first ? previousStart : null, nextMonth: next <= current ? next : null };
    },
  };
}
