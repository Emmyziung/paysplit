import { createHmac } from "node:crypto";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { AuthError } from "./auth.errors.ts";

export type RateAction = "register" | "resend" | "confirm" | "signIn" | "recoveryRequest" | "recoveryComplete" |
  "verificationStart" | "verificationRefresh" | "recipientLookup" | "stepUp" | "customerExport" |
  "adminSignIn" | "adminMfa" | "adminRecovery" | "adminRecoveryComplete";
export type AuthRateLimit = (action: RateAction, ip: string, email?: string) => Promise<void>;
const minute = 60_000;
const ipCaps: Record<RateAction, number> = {
  register: 5, resend: 10, confirm: 10, signIn: 10, recoveryRequest: 10, recoveryComplete: 10,
  verificationStart: 30, verificationRefresh: 120, recipientLookup: 30, stepUp: 15, customerExport: 40,
  adminSignIn: 10, adminMfa: 15, adminRecovery: 10, adminRecoveryComplete: 10,
};

export function createAuthRateLimit(db: PrismaClient, secret: string, clock = () => new Date()): AuthRateLimit {
  let lastCleanup = 0;

  async function enforce(keyParts: string[], cap: number, windowMs: number, now: Date) {
    const key = createHmac("sha256", secret).update(JSON.stringify(["paysplit-auth-limit-v1", ...keyParts])).digest("hex");
    const expires = new Date(now.getTime() + windowMs);
    const [result] = await db.$queryRaw<Array<{ count: number; expiresAt: Date }>>`
      INSERT INTO "sandbox"."AuthRateLimit" AS bucket ("key", "count", "expiresAt")
      VALUES (${key}, 1, ${expires})
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN bucket."expiresAt" <= ${now} THEN 1 ELSE LEAST(bucket."count" + 1, ${cap + 1}) END,
        "expiresAt" = CASE WHEN bucket."expiresAt" <= ${now} THEN ${expires} ELSE bucket."expiresAt" END
      RETURNING "count", "expiresAt"`;
    if (result.count > cap) {
      throw new AuthError("RATE_LIMITED", { retryAfter: Math.max(1, Math.ceil((result.expiresAt.getTime() - now.getTime()) / 1000)) });
    }
  }

  return async (action, ip, email) => {
    const now = clock();
    await enforce([action, "ip", ip], ipCaps[action], 15 * minute, now);
    if (email && action === "signIn") await enforce([action, ip, email], 5, 15 * minute, now);
    if (email && action === "stepUp") await enforce([action, email], 5, 15 * minute, now);
    if (email && ["adminSignIn", "adminMfa"].includes(action)) await enforce([action, email], 5, 15 * minute, now);
    if (email && action === "adminRecovery") await enforce([action, email], 1, minute, now);
    if (email && action === "recipientLookup") await enforce([action, email], 15, 15 * minute, now);
    if (email && action === "customerExport") await enforce([action, email], 20, 15 * minute, now);
    if (email && action === "verificationStart") await enforce([action, email], 10, 15 * minute, now);
    if (email && ["register", "resend", "recoveryRequest"].includes(action)) {
      const purpose = action === "recoveryRequest" ? "recovery-email" : "confirmation-email";
      await enforce([purpose, email], 1, minute, now);
    }
    if (now.getTime() - lastCleanup >= minute) {
      lastCleanup = now.getTime();
      await db.authRateLimit.deleteMany({ where: { expiresAt: { lte: now } } });
    }
  };
}
