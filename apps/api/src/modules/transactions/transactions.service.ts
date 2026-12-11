import { transactionLabels, transactionView, type StatementQuery, type Transaction, type TransactionQuery } from "@paysplit/contracts/transactions";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.ts";
import { AuthError } from "../auth/auth.errors.ts";
import type { AuthRateLimit } from "../auth/rate-limit.ts";
import { auditConfiguration, configurationWrite, type ConfigurationActor } from "../destinations/destinations.repository.ts";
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

type Movement = Omit<Transaction, "occurredAt" | "amountMinor" | "receiptAvailable"> & {
  occurredAt: Date; amountMinor: bigint; postedAt: Date | null;
};
const fields = Prisma.sql`id, reference, type, direction, status, "amountMinor", currency, "occurredAt", "postedAt",
  source, destination, category, "ruleName", "executionId", "relatedTransactionId", "providerReference", "customerFeeMinor", reason`;

function view({ postedAt, ...row }: Movement) {
  return transactionView.parse({
    ...row, customerFeeMinor: row.customerFeeMinor ?? undefined,
    amountMinor: String(row.amountMinor), occurredAt: row.occurredAt.toISOString(), receiptAvailable: postedAt !== null,
  });
}

const windowSize = 9;
const statementLimit = 1_000;
const personalDataLimit = 10_000;
const dayMs = 86_400_000;
const lagosDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", dateStyle: "short" });

const descriptions = Prisma.join(Object.entries(transactionLabels).map(([type, label]) => Prisma.sql`WHEN ${type} THEN ${label}`), " ");

export function createTransactions(db: PrismaClient, limit?: AuthRateLimit) {
  async function movement(customerId: string, id: string) {
    const [row] = await db.$queryRaw<Movement[]>`WITH movements AS (${movements(customerId)})
      SELECT ${fields} FROM movements WHERE id = ${id}`;
    if (!row) throw new AuthError("RESOURCE_NOT_FOUND");
    return row;
  }

  return {
    async exportFile<T>(actor: ConfigurationActor, ip: string, kind: "receipt" | "statement" | "personal_data", subjectId: string, render: () => Promise<T>) {
      function audit(outcome: "downloaded" | "denied" | "failed") {
        return auditConfiguration(db, actor, { id: subjectId, revision: 1 }, `${kind}_export_${outcome}`);
      }
      let file: T;
      try {
        if (!limit) throw new AuthError("CONFIGURATION_UNAVAILABLE");
        await limit("customerExport", ip, actor.customerId);
        file = await render();
      } catch (error) {
        await audit(error instanceof AuthError && error.status < 500 ? "denied" : "failed");
        throw error;
      }
      await audit("downloaded");
      return file;
    },
    async list(customerId: string, query: TransactionQuery) {
      const category = query.category ? Prisma.sql`AND "categoryFilter" = ${query.category}` : Prisma.empty;
      const destination = query.destinationId ? Prisma.sql`AND "destinationId" = ${query.destinationId}::uuid` : Prisma.empty;
      const type = query.type ? Prisma.sql`AND type = ${query.type}` : Prisma.empty;
      const status = query.status ? Prisma.sql`AND status = ${query.status}` : Prisma.empty;
      const from = query.from ? Prisma.sql`AND "occurredAt" >= (${query.from}::date::timestamp AT TIME ZONE 'Africa/Lagos')` : Prisma.empty;
      const to = query.to ? Prisma.sql`AND "occurredAt" < ((${query.to}::date + 1)::timestamp AT TIME ZONE 'Africa/Lagos')` : Prisma.empty;
      const search = query.search ? Prisma.sql`AND strpos(lower(concat_ws(' ', reference, source, destination, category,
        "ruleName", CASE type ${descriptions} END)), lower(${query.search})) > 0` : Prisma.empty;
      const source = Prisma.sql`WITH movements AS (${movements(customerId)}),
        filtered AS (SELECT * FROM movements WHERE true ${category} ${destination} ${type} ${status} ${from} ${to} ${search})`;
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
      return view(await movement(customerId, id));
    },
    async receipt(customerId: string, id: string) {
      const row = await movement(customerId, id);
      if (!row.postedAt) throw new AuthError("RESOURCE_NOT_FOUND");
      return { transaction: view(row), postedAt: row.postedAt };
    },
    personalData(actor: ConfigurationActor, credentialVersion: number) {
      return configurationWrite(db, actor, async (tx, now) => {
        const customerId = actor.customerId;
        const [customer, verification, salary, destinations, rules, history] = await Promise.all([
          tx.customer.findFirst({ where: { id: customerId, credentialVersion }, select: {
            id: true, firstName: true, lastName: true, email: true, country: true, phone: true, createdAt: true, optionalEmail: true,
          } }),
          tx.verificationAttempt.findFirst({ where: { customerId, supersededAt: null }, orderBy: { createdAt: "desc" },
            select: { status: true, reviewedAt: true } }),
          tx.salaryPreference.findUnique({ where: { customerId },
            select: { expectedDay: true, expectedAmountMinor: true, employerName: true } }),
          tx.destination.findMany({ where: { customerId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            take: personalDataLimit + 1, select: {
              id: true, kind: true, name: true, category: true, targetMinor: true, createdAt: true, archivedAt: true,
            } }),
          tx.splitRule.findMany({ where: { customerId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            take: personalDataLimit + 1, select: {
              id: true, destinationId: true, name: true, status: true, fixedMinor: true, basisPoints: true, priority: true, archivedAt: true,
            } }),
          tx.$queryRaw<Movement[]>`WITH movements AS (${movements(customerId)})
            SELECT ${fields} FROM movements ORDER BY "occurredAt" ASC, id ASC LIMIT ${personalDataLimit + 1}`,
        ]);
        if (!customer) throw new AuthError("UNAUTHENTICATED");
        if ([destinations.length, rules.length, history.length].some((size) => size > personalDataLimit)) {
          throw new AuthError("VALIDATION_FAILED", { fields: { export: ["Your account data exceeds the self-service export limit."] } });
        }
        const { optionalEmail, ...profile } = customer;
        return {
          generatedAt: now.toISOString(),
          profile,
          notificationPreferences: { optionalEmail },
          verification: verification ?? { status: "not_started", reviewedAt: null },
          salarySettings: salary && { ...salary, expectedAmountMinor: salary.expectedAmountMinor?.toString() ?? null },
          destinations: destinations.map(({ targetMinor, ...destination }) => ({ ...destination, targetMinor: targetMinor?.toString() ?? null })),
          splitRules: rules.map(({ fixedMinor, ...rule }) => ({ ...rule, fixedMinor: fixedMinor?.toString() ?? null })),
          transactions: history.map((row) => {
            const { providerReference: _providerReference, receiptAvailable: _receiptAvailable, ...activity } = view(row);
            return activity;
          }),
        };
      });
    },
    async statement(customerId: string, query: StatementQuery, now = new Date()) {
      const today = lagosDate.format(now);
      const from = query.from ?? `${today.slice(0, 7)}-01`;
      const to = query.to ?? today;
      if (to > today || Date.parse(to) - Date.parse(from) >= 366 * dayMs) {
        throw new AuthError("VALIDATION_FAILED", { fields: { to: ["Choose a period of up to one year ending today or earlier."] } });
      }
      const start = Prisma.sql`(${from}::date::timestamp AT TIME ZONE 'Africa/Lagos')`;
      const end = Prisma.sql`((${to}::date + 1)::timestamp AT TIME ZONE 'Africa/Lagos')`;
      const source = Prisma.sql`WITH movements AS (${movements(customerId)})`;
      const [[balance], rows] = await db.$transaction([
        db.$queryRaw<{ opening: string }[]>`${source}
          SELECT coalesce(sum(CASE WHEN direction = 'incoming' THEN "amountMinor" ELSE -"amountMinor" END), 0)::text AS opening
          FROM movements WHERE "postedAt" < ${start}`,
        db.$queryRaw<(Movement & { postedAt: Date })[]>`${source}
          SELECT ${fields} FROM movements
          WHERE "postedAt" >= ${start} AND "postedAt" < ${end}
          ORDER BY "postedAt", CASE WHEN direction = 'incoming' THEN 0 ELSE 1 END, id LIMIT ${statementLimit + 1}`,
      ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
      if (rows.length > statementLimit) {
        throw new AuthError("VALIDATION_FAILED", { fields: { from: ["Too many entries. Choose a shorter statement period."] } });
      }
      const opening = BigInt(balance.opening);
      let closing = opening;
      const entries = rows.map((row) => {
        closing += row.direction === "incoming" ? row.amountMinor : -row.amountMinor;
        return { transaction: view(row), postedAt: row.postedAt, balance: closing };
      });
      return { from, to, opening, closing, entries };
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
