import { marketCountry, type ProfileInput } from "@paysplit/contracts/onboarding";
import type { VerificationAttempt } from "../../generated/prisma/client.ts";
import { AuthError } from "../auth/auth.errors.ts";
import {
  decisionStatus, effectiveStatus, normalizeProfile, onboardingViewFor,
  type MarketWorkflows, type VerificationProvider,
} from "./onboarding.domain.ts";
import type { OnboardingRepository } from "./onboarding.repository.ts";

const claimMs = 25_000;
const refreshCooldownMs = 4_000;

export function createOnboardingService({
  repository, provider, workflows, nigeriaPayments, clock = () => new Date(),
}: {
  repository: OnboardingRepository;
  provider?: VerificationProvider;
  workflows: MarketWorkflows;
  nigeriaPayments: boolean;
  clock?: () => Date;
}) {
  async function overview(customerId: string) {
    const { email, memberSince, profile, attempt, completed } = await repository.read(customerId);
    return { ...onboardingViewFor(profile, attempt, workflows, nigeriaPayments, clock(), completed), email, memberSince };
  }

  async function reconcile(attempt: VerificationAttempt, routine = false) {
    const country = marketCountry.safeParse(attempt.country);
    if (!provider || !attempt.providerSessionId || !country.success || workflows[country.data] !== attempt.workflowId) {
      return undefined;
    }
    const now = clock();
    const until = new Date(now.getTime() + claimMs);
    if (!await repository.claim(attempt, now, until)) return "busy" as const;
    try {
      const decision = await provider.decision(attempt.providerSessionId, country.data);
      if (decision.sessionId !== attempt.providerSessionId || decision.workflowId !== attempt.workflowId ||
          decision.vendorReference !== attempt.id) {
        await repository.defer(attempt, until, clock(), false);
        return undefined;
      }
      const status = decisionStatus(decision, Boolean(attempt.approvedAt));
      if (!await repository.saveDecision(attempt, until, decision, status, clock())) return undefined;
      return { decision, status };
    } catch {
      await repository.defer(attempt, until, clock(), routine);
      return undefined;
    } finally {
      await repository.release(attempt.id, until);
    }
  }

  return {
    overview,
    async saveProfile(customerId: string, input: ProfileInput) {
      await repository.save(customerId, normalizeProfile(input), clock());
      return overview(customerId);
    },
    async start(customerId: string) {
      if (!provider) throw new AuthError("VERIFICATION_UNAVAILABLE");
      let attempt = await repository.reserve(customerId, workflows, undefined, clock());
      if (attempt.providerSessionId) {
        if (effectiveStatus(attempt, clock()) === "approved" || attempt.status === "pending_review") {
          throw new AuthError("VERIFICATION_CONFLICT");
        }
        const checked = await reconcile(attempt);
        if (checked === "busy") throw new AuthError("VERIFICATION_CONFLICT");
        if (!checked) throw new AuthError("VERIFICATION_UNAVAILABLE");
        const { decision, status } = checked;
        const expires = decision.expiresAt ?? attempt.captureExpiresAt;
        if (decision.canResume && (status === "in_progress" || decision.status === "resubmitted") &&
            decision.url && (!expires || expires > clock())) return { url: decision.url };
        if (status === "approved" || status === "pending_review" || (status === "in_progress" && (!expires || expires > clock()))) {
          throw new AuthError("VERIFICATION_CONFLICT");
        }
        attempt = await repository.reserve(customerId, workflows, { id: attempt.id, revision: attempt.revision + 1 }, clock());
      }
      if (attempt.providerSessionId) throw new AuthError("VERIFICATION_CONFLICT");
      const now = clock();
      const until = new Date(now.getTime() + claimMs);
      if (!await repository.claim(attempt, now, until)) throw new AuthError("VERIFICATION_CONFLICT");
      try {
        const session = await provider.start({
          attemptId: attempt.id, country: marketCountry.parse(attempt.country), workflowId: attempt.workflowId,
        });
        if (!await repository.attach(attempt, until, session)) throw new AuthError("VERIFICATION_CONFLICT");
        return { url: session.url };
      } catch (error) {
        if (error instanceof AuthError) throw error;
        throw new AuthError("VERIFICATION_UNAVAILABLE");
      } finally {
        await repository.release(attempt.id, until);
      }
    },
    async refresh(customerId: string) {
      const { attempt } = await repository.read(customerId);
      if (attempt?.providerSessionId) {
        const now = clock().getTime();
        const retryDue = attempt.refreshAt ? attempt.refreshAt.getTime() <= now :
          !attempt.reviewedAt || now - attempt.reviewedAt.getTime() >= refreshCooldownMs;
        if (retryDue) await reconcile(attempt);
      }
      return overview(customerId);
    },
    enqueue(event: { id: string; sessionId: string; attemptId?: string; workflowId?: string }) {
      return repository.enqueue(event, clock());
    },
    async recover() {
      if (!provider) return 0;
      const attempts = await repository.due(clock(), 4, workflows);
      const results = await Promise.all(attempts.map(attempt => reconcile(attempt, !attempt.refreshAt)));
      return results.filter((result) => result && result !== "busy").length;
    },
  };
}

export type OnboardingService = ReturnType<typeof createOnboardingService>;
