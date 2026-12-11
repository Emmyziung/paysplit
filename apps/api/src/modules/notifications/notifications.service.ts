import { notification, notificationKind, type NotificationQuery } from "@paysplit/contracts/notifications";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.ts";
import { AuthError } from "../auth/auth.errors.ts";
import { auditConfiguration, configurationWrite, type ConfigurationActor } from "../destinations/destinations.repository.ts";
import { noticeCopy, noticeHref } from "./events.ts";

const fields = { id: true, kind: true, resourceId: true, createdAt: true, readAt: true } satisfies Prisma.CustomerNotificationSelect;
const order = [{ createdAt: "desc" }, { id: "desc" }] satisfies Prisma.CustomerNotificationOrderByWithRelationInput[];

function view(row: Prisma.CustomerNotificationGetPayload<{ select: typeof fields }>) {
  const kind = notificationKind.parse(row.kind);
  const { title, message } = noticeCopy(kind);
  return notification.parse({
    id: row.id, kind, title, message, href: noticeHref(kind, row.resourceId),
    createdAt: row.createdAt.toISOString(), readAt: row.readAt?.toISOString() ?? null,
  });
}

export function createNotifications(db: PrismaClient) {
  return {
    async summary(customerId: string) {
      const [rows, unreadCount] = await db.$transaction([
        db.customerNotification.findMany({ where: { customerId }, orderBy: order, select: fields, take: 3 }),
        db.customerNotification.count({ where: { customerId, readAt: null } }),
      ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
      return { items: rows.map(view), unreadCount };
    },
    async list(customerId: string, { filter, after, limit }: NotificationQuery) {
      const cursor = after && await db.customerNotification.findFirst({ where: { id: after, customerId }, select: { createdAt: true } });
      if (after && !cursor) throw new AuthError("RESOURCE_NOT_FOUND");
      const rows = await db.customerNotification.findMany({
        where: {
          customerId,
          ...(filter === "all" ? {} : { readAt: filter === "unread" ? null : { not: null } }),
          ...(cursor ? { OR: [{ createdAt: { lt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { lt: after } }] } : {}),
        },
        orderBy: order, select: fields, take: limit + 1,
      });
      const items = rows.slice(0, limit);
      return { items: items.map(view), nextCursor: rows.length > limit ? items.at(-1)?.id ?? null : null };
    },
    read(actor: ConfigurationActor, id: string) {
      return configurationWrite(db, actor, async (tx, now) => {
        await tx.customerNotification.updateMany({ where: { id, customerId: actor.customerId, readAt: null }, data: { readAt: now } });
        const row = await tx.customerNotification.findFirst({ where: { id, customerId: actor.customerId }, select: fields });
        if (!row) throw new AuthError("RESOURCE_NOT_FOUND");
        return view(row);
      });
    },
    async preferences(customerId: string) {
      const row = await db.customer.findUnique({ where: { id: customerId }, select: { optionalEmail: true } });
      if (!row) throw new AuthError("UNAUTHENTICATED");
      return row;
    },
    updatePreferences(actor: ConfigurationActor, optionalEmail: boolean) {
      return configurationWrite(db, actor, async (tx) => {
        const updated = await tx.customer.updateMany({
          where: { id: actor.customerId, optionalEmail: { not: optionalEmail } }, data: { optionalEmail },
        });
        if (updated.count) await auditConfiguration(tx, actor, { id: actor.customerId, revision: 1 }, "notification_preferences_updated");
        return { optionalEmail };
      });
    },
  };
}
