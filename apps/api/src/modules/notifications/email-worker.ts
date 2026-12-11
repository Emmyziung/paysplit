import { randomUUID } from "node:crypto";
import { notificationKind } from "@paysplit/contracts/notifications";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import type { NoticeMailer } from "../../infrastructure/email/brevo.ts";
import { noticeCopy, noticeHref } from "./events.ts";

const retryWindowMs = 10 * 60_000;
const maximumAttempts = 4;

export function notificationEmailWorker(db: PrismaClient, mailer: NoticeMailer, options: {
  retryUncertain: boolean; clock?: () => Date;
}) {
  const clock = options.clock ?? (() => new Date());
  return async () => {
    const started = clock();
    const sendable = (now: Date) => ({
      emailState: "pending", emailDueAt: { lte: now },
      OR: [{ emailLeaseUntil: null }, { emailLeaseUntil: { lte: now } }],
    });
    const queue = await db.customerNotification.findMany({
      where: sendable(started), orderBy: [{ emailDueAt: "asc" }, { id: "asc" }], take: 2,
      select: { id: true, emailAttempts: true, firstAttemptAt: true },
    });
    const results = { accepted: 0, suppressed: 0, failed: 0, uncertain: 0, retried: 0 };
    for (const item of queue) {
      const now = clock();
      const leaseId = randomUUID();
      const [claimed] = await db.customerNotification.updateManyAndReturn({
        where: { ...sendable(now), id: item.id, emailAttempts: item.emailAttempts },
        data: { emailLeaseId: leaseId, emailLeaseUntil: new Date(now.getTime() + 45_000),
          firstAttemptAt: item.firstAttemptAt ?? now, emailAttempts: { increment: 1 } },
      });
      if (!claimed) continue;
      const customer = await db.customer.findUniqueOrThrow({ where: { id: claimed.customerId },
        select: { email: true, optionalEmail: true, disabledAt: true } });
      const notice = noticeCopy(claimed.kind);
      const oldAttempt = item.firstAttemptAt;
      const expired = oldAttempt && now.getTime() - oldAttempt.getTime() >= retryWindowMs;
      let state: "pending" | "accepted" | "suppressed" | "failed" | "uncertain";
      let next: Date | null = null;
      let firstAttemptAt = claimed.firstAttemptAt;
      if (oldAttempt && (expired || !options.retryUncertain || item.emailAttempts >= maximumAttempts)) {
        state = "uncertain";
      } else if (customer.disabledAt || (!notice.required && !customer.optionalEmail)) {
        state = oldAttempt ? "uncertain" : "suppressed";
      } else if (item.emailAttempts >= maximumAttempts) {
        state = "failed";
      } else {
        const kind = notificationKind.parse(claimed.kind);
        const result = await mailer({ id: item.id, recipient: customer.email, title: notice.title,
          message: notice.message, href: noticeHref(kind, claimed.resourceId) });
        if (result === "accepted") {
          state = "accepted";
        } else if (result === "retryable" && claimed.emailAttempts < maximumAttempts) {
          state = "pending";
          next = new Date(clock().getTime() + 60_000 * claimed.emailAttempts);
          firstAttemptAt = oldAttempt;
        } else if (result === "uncertain" && options.retryUncertain && claimed.emailAttempts < maximumAttempts) {
          state = "pending";
          next = new Date(clock().getTime() + 60_000);
        } else {
          state = oldAttempt || result === "uncertain" ? "uncertain" : "failed";
        }
      }
      const finished = await db.customerNotification.updateMany({
        where: { id: item.id, emailLeaseId: leaseId },
        data: { emailState: state, emailDueAt: next, emailLeaseId: null, emailLeaseUntil: null, firstAttemptAt,
          emailSentAt: state === "accepted" ? clock() : null },
      });
      if (finished.count) results[state === "pending" ? "retried" : state] += 1;
    }
    return results;
  };
}
