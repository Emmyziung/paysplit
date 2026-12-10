import { z } from "zod";
import { AuthError } from "../../modules/auth/auth.errors.ts";
import { mailResult, proofResult, supabaseAuthClient, verifiedIdentity } from "./supabase-auth.ts";

const tokens = z.object({ access_token: z.string().min(1), refresh_token: z.string().min(1) });
export type AdminProviderTokens = z.infer<typeof tokens>;

export function supabaseAdminAuth(url: string, key: string, callbackUrl: string) {
  const client = () => supabaseAuthClient(url, key);
  async function restore(proof: AdminProviderTokens) {
    const auth = client();
    const result = await auth.setSession(proof);
    proofResult(result.error, "password");
    return auth;
  }

  return {
    async password(email: string, password: string) {
      const { data, error } = await client().signInWithPassword({ email, password });
      proofResult(error, "password");
      if (!data.session) throw new AuthError("INVALID_CREDENTIALS");
      return { identity: verifiedIdentity(data.user), tokens: tokens.parse(data.session) };
    },
    async factor(proof: AdminProviderTokens, expectedFactor: string | null) {
      const auth = await restore(proof);
      const factors = await auth.mfa.listFactors();
      proofResult(factors.error, "password");
      const current = factors.data?.totp.find(factor => !expectedFactor || factor.id === expectedFactor);
      if (current) return { id: current.id, secret: null };
      if (expectedFactor) throw new AuthError("INVALID_CREDENTIALS");
      // Supabase withholds the setup key after enrollment and rejects a duplicate pending factor.
      for (const factor of factors.data?.all ?? []) {
        if (factor.factor_type !== "totp" || factor.status !== "unverified") continue;
        const removed = await auth.mfa.unenroll({ factorId: factor.id });
        if (removed.error?.code !== "mfa_factor_not_found") proofResult(removed.error, "password");
      }
      const enrolled = await auth.mfa.enroll({ factorType: "totp" });
      proofResult(enrolled.error, "password");
      if (!enrolled.data) throw new AuthError("AUTH_UNAVAILABLE");
      return { id: enrolled.data.id, secret: enrolled.data.totp.secret };
    },
    async verifyFactor(proof: AdminProviderTokens, factorId: string, code: string) {
      const auth = await restore(proof);
      const verified = await auth.mfa.challengeAndVerify({ factorId, code });
      proofResult(verified.error, "password");
      if (!verified.data) throw new AuthError("INVALID_CREDENTIALS");
      const { data, error } = await auth.getUser(verified.data.access_token);
      proofResult(error, "password");
      const assurance = await auth.mfa.getAuthenticatorAssuranceLevel(verified.data.access_token);
      if (assurance.error || assurance.data.currentLevel !== "aal2") throw new AuthError("INVALID_CREDENTIALS");
      return { identity: verifiedIdentity(data.user), tokens: tokens.parse(verified.data) };
    },
    async requestRecovery(email: string) {
      const { error } = await client().resetPasswordForEmail(email, { redirectTo: callbackUrl });
      mailResult(error);
    },
    async recovery(tokenHash: string) {
      const { data, error } = await client().verifyOtp({ token_hash: tokenHash, type: "recovery" });
      proofResult(error, "link");
      if (!data.session) throw new AuthError("INVALID_LINK");
      return { identity: verifiedIdentity(data.user), tokens: tokens.parse(data.session) };
    },
    async updatePassword(proof: AdminProviderTokens, password: string) {
      const auth = await restore(proof);
      const { error } = await auth.updateUser({ password });
      if (error?.code === "same_password" || error?.code === "weak_password") {
        throw new AuthError("VALIDATION_FAILED", { fields: { password: ["Choose a different, strong password."] } });
      }
      if (error) throw new AuthError("AUTH_UNAVAILABLE");
    },
  };
}

export type AdminAuthProvider = ReturnType<typeof supabaseAdminAuth>;
