import type { PrismaClient } from "../../generated/prisma/client.ts";
import { SalaryProviderError, type paystackSalary } from "../../infrastructure/payments/paystack-salary.ts";
import type { salaryRepository } from "./salary.repository.ts";

const minute = 60_000;
const hour = 60 * minute;
const leaseDuration = minute;

export function salaryDeposits(
  db: PrismaClient, repository: ReturnType<typeof salaryRepository>,
  provider: Pick<NonNullable<ReturnType<typeof paystackSalary>>, "listDeposits" | "verify">,
) {
  async function enqueue(reference: string, amount: number | null) {
    await db.salaryDepositCheck.createMany({
      data: { reference, expectedAmountMinor: amount === null ? null : BigInt(amount) }, skipDuplicates: true,
    });
  }

  async function scan() {
    const now = new Date();
    const saved = await db.salaryScan.findUniqueOrThrow({ where: { id: 1 } });
    if (saved.dueAt > now) return;
    const lease = new Date(now.getTime() + leaseDuration);
    const end = saved.windowEnd ?? now;
    const claim = await db.salaryScan.updateMany({
      where: { id: saved.id, dueAt: saved.dueAt }, data: { dueAt: lease, windowEnd: end },
    });
    if (!claim.count) return;
    try {
      const from = new Date(saved.through.getTime() - 72 * hour);
      const { deposits, hasMore } = await provider.listDeposits(from, end, saved.page);
      await db.$transaction(async (tx) => {
        await tx.salaryDepositCheck.createMany({
          data: deposits.map((item) => ({ reference: item.reference, expectedAmountMinor: BigInt(item.amount) })),
          skipDuplicates: true,
        });
        await tx.salaryScan.updateMany({
          where: { id: saved.id, dueAt: lease },
          data: hasMore ? { page: saved.page + 1, dueAt: new Date() }
            : { page: 1, windowEnd: null, through: end, dueAt: new Date(Date.now() + 5 * minute) },
        });
      });
    } catch {
      await db.salaryScan.updateMany({ where: { id: saved.id, dueAt: lease }, data: { dueAt: new Date(Date.now() + 5 * minute) } });
    }
  }

  async function recover() {
    await scan();
    const due = await db.salaryDepositCheck.findMany({
      where: { status: "pending", dueAt: { lte: new Date() } }, orderBy: { dueAt: "asc" }, take: 8,
    });
    let posted = 0;
    let exceptions = 0;
    for (const item of due) {
      const lease = new Date(Date.now() + leaseDuration);
      const claim = await db.salaryDepositCheck.updateMany({
        where: { reference: item.reference, status: "pending", dueAt: item.dueAt },
        data: { dueAt: lease, attempts: { increment: 1 } },
      });
      if (!claim.count) continue;
      let result: string;
      try {
        const payment = await provider.verify(item.reference);
        if (typeof payment !== "string" && "status" in payment) {
          const update = await db.$transaction(async (tx) => {
            const evidence = await tx.salaryDepositCheck.updateMany({
              where: { reference: item.reference, status: "pending", dueAt: lease },
              data: { status: "exception", reason: "provider_rejected" },
            });
            if (evidence.count) await repository.recordFailedPayIn(tx, payment, item.expectedAmountMinor);
            return evidence;
          });
          exceptions += update.count;
          continue;
        }
        result = typeof payment === "string" ? payment : await repository.postDeposit(payment, item.expectedAmountMinor);
      } catch (error) {
        result = "pending";
        if (error instanceof SalaryProviderError && error.outcome !== "transient") {
          result = error.outcome === "mismatch" ? "payment_mismatch" : "provider_rejected";
        }
      }
      const pending = result === "pending"
        || (["ineligible", "unknown_assignment"].includes(result) && item.attempts < 5);
      const retryDelay = item.attempts >= 10 ? 6 * hour : Math.min(2 ** item.attempts * minute, hour);
      const completed = result === "posted" || result === "unrelated";
      const update = await db.salaryDepositCheck.updateMany({
        where: { reference: item.reference, dueAt: lease },
        data: {
          status: completed ? "done" : pending ? "pending" : "exception",
          dueAt: pending ? new Date(Date.now() + retryDelay) : lease,
          reason: completed ? null : result,
        },
      });
      if (update.count) {
        if (result === "posted") posted++;
        if (!completed && !pending) exceptions++;
      }
    }
    return { posted, exceptions };
  }

  return { enqueue, recover };
}
