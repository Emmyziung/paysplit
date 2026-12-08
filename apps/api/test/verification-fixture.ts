import { randomUUID } from "node:crypto";
import type { VerificationProvider } from "../src/modules/onboarding/onboarding.domain.ts";

export function verificationFixture() {
  type Session = Awaited<ReturnType<VerificationProvider["decision"]>>;
  const sessions = new Map<string, Session>();
  const provider: VerificationProvider = {
    async start(input) {
      const sessionId = randomUUID();
      const url = `https://verify.didit.me/session/${sessionId}`;
      sessions.set(sessionId, {
        sessionId, workflowId: input.workflowId, vendorReference: input.attemptId,
        status: "in progress", approvedMethod: null, url, canResume: true, expiresAt: null,
      });
      return { sessionId, url, expiresAt: null };
    },
    async decision(sessionId) {
      const session = sessions.get(sessionId);
      if (!session) throw Error("Unknown verification fixture");
      return { ...session, canResume: ["not started", "in progress", "resubmitted"].includes(session.status) };
    },
  };
  return { provider, sessions };
}
