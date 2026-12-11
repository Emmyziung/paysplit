import type { PrismaClient } from "../../generated/prisma/client.ts";
import { lockedEligibility, type EligibilitySettings } from "../destinations/configuration-eligibility.ts";
import { salaryForecast } from "../salary/salary-calendar.ts";
import { enqueueNotice } from "./events.ts";

const lagosDate = new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeZone: "Africa/Lagos" });
const batchSize = 40;

export function scanSalaryNoticeReminders(db: PrismaClient, eligibility: EligibilitySettings, now = new Date()) {
  return db.$transaction(async (tx) => {
    const [scan] = await tx.$queryRaw<{ afterCustomerId: string | null }[]>`
      SELECT "afterCustomerId" FROM "sandbox"."CustomerNotificationScan"
      WHERE id = 1 AND "dueAt" <= ${now} FOR UPDATE SKIP LOCKED`;
    if (!scan) return 0;
    const accounts = await tx.salaryAccount.findMany({
      where: { status: "active", customerId: scan.afterCustomerId ? { gt: scan.afterCustomerId } : undefined,
        customer: { disabledAt: null, recoveryPendingAt: null, country: "NG" } },
      orderBy: { customerId: "asc" }, take: batchSize + 1,
      select: { customerId: true },
    });
    let count = 0;
    const tomorrow = lagosDate.format(new Date(now.getTime() + 86_400_000));
    const page = accounts.slice(0, batchSize);
    for (const { customerId } of page) {
      const [owner] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "sandbox"."Customer" WHERE id = ${customerId}::uuid
        AND "disabledAt" IS NULL AND "recoveryPendingAt" IS NULL FOR UPDATE SKIP LOCKED`;
      if (!owner) continue;
      const customer = await tx.customer.findUniqueOrThrow({ where: { id: customerId }, select: {
        salaryAccount: { select: { status: true } },
        salaryPreference: { select: { expectedDay: true, expectedAmountMinor: true } },
        salaryCycles: { select: { month: true }, where: { month: { gte: lagosDate.format(now).slice(0, 7) } } },
        splitRules: { where: { status: "active", archivedAt: null, destination: { archivedAt: null } }, take: 1, select: { id: true } },
      } });
      if (customer.salaryAccount?.status !== "active") continue;
      const { salaryPreference, salaryCycles, splitRules } = customer;
      const access = await lockedEligibility(tx, customerId, eligibility, now);
      if (!access.executeSplits) continue;
      if (!salaryPreference?.expectedAmountMinor) {
        count += (await enqueueNotice(tx, {
          customerId, kind: "salary_setup", eventKey: "expected-pay", createdAt: now,
        })).count;
      }
      const forecast = salaryForecast(now, salaryPreference?.expectedDay ?? null, new Set(salaryCycles.map(({ month }) => month)));
      if (splitRules.length && forecast.nextExpectedDate === tomorrow) {
        count += (await enqueueNotice(tx, {
          customerId, kind: "salary_upcoming", eventKey: tomorrow.slice(0, 7), createdAt: now,
        })).count;
      }
    }
    const more = accounts.length > batchSize;
    await tx.customerNotificationScan.updateMany({
      where: { id: 1 },
      data: { dueAt: more ? now : new Date(now.getTime() + 3_600_000), afterCustomerId: more ? page.at(-1)?.customerId : null },
    });
    return count;
  }, { timeout: 15_000 });
}
