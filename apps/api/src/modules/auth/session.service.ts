import { createHash, randomBytes } from "node:crypto";
import { AuthError } from "./auth.errors.ts";
import type { SessionRepository } from "./session.repository.ts";

export const idleSessionMs = 30 * 60_000;
const absoluteSessionMs = 12 * 60 * 60_000;

export function sessionDigest(credential: string) {
  return createHash("sha256").update(credential).digest("hex");
}

function summary(session: { customer: { id: string; firstName: string | null; lastName: string | null }; expiresAt: Date }) {
  const { id, firstName, lastName } = session.customer;
  return { customer: { id, firstName, lastName }, expiresAt: session.expiresAt.toISOString() };
}

export function createSessionService(repository: SessionRepository, clock = () => new Date()) {
  return {
    async issue(customerId: string, version: number, previous?: string, notifySignIn = false) {
      const credential = randomBytes(32).toString("base64url");
      const now = clock();
      const session = await repository.issue({
        customerId, version, digest: sessionDigest(credential), now,
        expiresAt: new Date(now.getTime() + absoluteSessionMs), previousDigest: previous ? sessionDigest(previous) : undefined, notifySignIn,
      });
      if (!session) throw new AuthError("INVALID_CREDENTIALS");
      return { ...summary(session), credential };
    },
    async read(credential: string) {
      const now = clock();
      const session = await repository.touch(sessionDigest(credential), now, new Date(now.getTime() - idleSessionMs));
      if (!session || session.customer.disabledAt || session.customer.recoveryPendingAt) {
        throw new AuthError("UNAUTHENTICATED");
      }
      return summary(session);
    },
    async revoke(credential: string) {
      await repository.revoke(sessionDigest(credential), clock());
    },
  };
}
