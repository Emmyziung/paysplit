import type { Prisma } from "../../generated/prisma/client.ts";
import { AuthError } from "../auth/auth.errors.ts";
import type { ConfigurationActor } from "./destinations.repository.ts";

export const reviewLifetimeMs = 5 * 60_000;

export interface ReviewScope {
  id: string;
  subjectId: string;
  operations: string[];
}

export async function ownedReview(
  db: Prisma.TransactionClient, actor: ConfigurationActor, scope: ReviewScope, now: Date,
) {
  const review = await db.configurationReview.findFirst({
    where: { id: scope.id, subjectId: scope.subjectId, customerId: actor.customerId,
      sessionDigest: actor.sessionDigest, operation: { in: scope.operations } },
  });
  if (!review || (!review.consumedAt && review.expiresAt <= now)) throw new AuthError("REVIEW_REQUIRED");
  return review;
}

export async function consumeReview(
  tx: Prisma.TransactionClient, id: string, result: Prisma.InputJsonValue, now: Date,
) {
  const consumed = await tx.configurationReview.updateMany({
    where: { id, consumedAt: null, expiresAt: { gt: now } }, data: { result, consumedAt: now },
  });
  if (consumed.count !== 1) throw new AuthError("REVIEW_REQUIRED");
}
