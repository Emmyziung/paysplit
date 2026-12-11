import type { changePasswordInput, recoveryInput, signInInput } from "@paysplit/contracts";
import type { z } from "zod";
import { AuthError } from "./auth.errors.ts";
import type { AuthProvider, PasswordProof, Registration } from "./auth.types.ts";
import type { AuthRateLimit } from "./rate-limit.ts";
import type { SessionRepository } from "./session.repository.ts";
import { createSessionService } from "./session.service.ts";

export function createAuthService({ provider, repository, limit, clock = () => new Date() }: {
  provider: AuthProvider; repository: SessionRepository; limit: AuthRateLimit; clock?: () => Date;
}) {
  const sessions = createSessionService(repository, clock);

  async function replacePassword(customerId: string, proof: PasswordProof, password: string, expectedVersion?: number) {
    const now = clock();
    const version = await repository.startRecovery(customerId, now, new Date(now.getTime() - 60_000), expectedVersion);
    if (version === null) throw new AuthError("AUTH_UNAVAILABLE");
    try {
      await proof.updatePassword(password);
    } catch (error) {
      // Only a definitive provider rejection can safely clear the credential-change fence.
      if (error instanceof AuthError && error.code === "VALIDATION_FAILED") {
        await repository.finishRecovery(customerId, version);
      }
      throw error;
    }
    if (!await repository.finishRecovery(customerId, version, clock())) throw new AuthError("AUTH_UNAVAILABLE");
    return version;
  }

  return {
    async register(input: Registration, ip: string) {
      await limit("register", ip, input.email);
      await provider.register(input);
    },
    async resend(email: string, ip: string) {
      await limit("resend", ip, email);
      await provider.resend(email);
    },
    async confirm(tokenHash: string, ip: string) {
      await limit("confirm", ip);
      const identity = await provider.confirm(tokenHash);
      await repository.ensureCustomer(identity);
    },
    async signIn(input: z.infer<typeof signInInput>, ip: string, previous?: string) {
      await limit("signIn", ip, input.email);
      const version = await repository.credentialVersion(input.email);
      const identity = await provider.signIn(input.email, input.password);
      if (identity.email !== input.email) throw new AuthError("INVALID_CREDENTIALS");
      const customer = await repository.ensureCustomer(identity);
      return sessions.issue(customer.id, version, previous, true);
    },
    async verifyCurrentPassword(customerId: string, password: string, ip: string) {
      await limit("stepUp", ip, customerId);
      const customer = await repository.currentIdentity(customerId);
      if (!customer) throw new AuthError("UNAUTHENTICATED");
      const identity = await provider.signIn(customer.email, password);
      if (identity.supabaseUserId !== customer.supabaseUserId || identity.email !== customer.email) {
        throw new AuthError("INVALID_CREDENTIALS");
      }
      return customer.credentialVersion;
    },
    async requestRecovery(email: string, ip: string) {
      await limit("recoveryRequest", ip, email);
      if (!await repository.recoveryExcluded(email)) await provider.requestRecovery(email);
    },
    async completeRecovery(input: z.infer<typeof recoveryInput>, ip: string) {
      await limit("recoveryComplete", ip);
      const proof = await provider.verifyRecovery(input.tokenHash);
      const customer = await repository.ensureCustomer(proof.identity);
      await replacePassword(customer.id, proof, input.password);
    },
    async changePassword(credential: string, input: z.infer<typeof changePasswordInput>, ip: string) {
      const { customer: { id } } = await sessions.read(credential);
      await limit("stepUp", ip, id);
      const customer = await repository.currentIdentity(id);
      if (!customer) throw new AuthError("UNAUTHENTICATED");
      const proof = await provider.verifyPassword(customer.email, input.currentPassword);
      if (proof.identity.supabaseUserId !== customer.supabaseUserId || proof.identity.email !== customer.email) {
        throw new AuthError("INVALID_CREDENTIALS");
      }
      const version = await replacePassword(id, proof, input.password, customer.credentialVersion);
      return sessions.issue(id, version);
    },
    readSession: sessions.read,
    signOut: sessions.revoke,
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
