import { createClient, type AuthError as SupabaseError, type User } from "@supabase/supabase-js";
import { z } from "zod";
import { AuthError } from "../../modules/auth/auth.errors.ts";
import type { AuthProvider, PasswordProof, VerifiedIdentity } from "../../modules/auth/auth.types.ts";

const identityFields = z.object({ id: z.uuid(), email: z.email(), email_confirmed_at: z.string().min(1) });
const profileMetadata = z.object({ firstName: z.string().trim().min(1).max(80), lastName: z.string().trim().min(1).max(80) });

export function verifiedIdentity(user: User | null): VerifiedIdentity {
  const identity = identityFields.safeParse(user);
  if (!identity.success) throw new AuthError("INVALID_CREDENTIALS");
  const names = profileMetadata.safeParse(user?.user_metadata);
  return {
    supabaseUserId: identity.data.id,
    email: identity.data.email.toLowerCase(),
    firstName: names.success ? names.data.firstName : null,
    lastName: names.success ? names.data.lastName : null,
  };
}

export function mailResult(error: SupabaseError | null) {
  if (!error || error.code === "user_already_exists" || error.code === "email_exists" ||
      error.code === "user_not_found" || error.code === "email_not_confirmed") return;
  if (error.status === 429) throw new AuthError("RATE_LIMITED", { retryAfter: 60 });
  if (error.code === "weak_password") throw new AuthError("VALIDATION_FAILED", {
    fields: { password: ["Choose a stronger password."] },
  });
  throw new AuthError("AUTH_UNAVAILABLE");
}

export function proofResult(error: SupabaseError | null, kind: "password" | "link") {
  if (!error) return;
  if (error.status === 429) throw new AuthError("RATE_LIMITED", { retryAfter: 60 });
  if (error.status === 400 || error.status === 401 || error.status === 403 || error.status === 422) {
    throw new AuthError(kind === "password" ? "INVALID_CREDENTIALS" : "INVALID_LINK");
  }
  throw new AuthError("AUTH_UNAVAILABLE");
}

export function supabaseAuthClient(url: string, key: string) {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(12_000) }) },
  }).auth;
}

export function supabaseAuth(url: string, key: string, callbackUrl: string): AuthProvider {
  const client = () => supabaseAuthClient(url, key);

  async function proveLink(tokenHash: string, type: "email" | "recovery") {
    const auth = client();
    const { data, error } = await auth.verifyOtp({ token_hash: tokenHash, type });
    proofResult(error, "link");
    if (!data.session) throw new AuthError("INVALID_LINK");
    const verified = await auth.getUser(data.session.access_token);
    proofResult(verified.error, "link");
    return { auth, identity: verifiedIdentity(verified.data.user) };
  }

  async function provePassword(email: string, password: string) {
    const auth = client();
    const { data, error } = await auth.signInWithPassword({ email, password });
    proofResult(error, "password");
    if (!data.session) throw new AuthError("INVALID_CREDENTIALS");
    const verified = await auth.getUser(data.session.access_token);
    proofResult(verified.error, "password");
    return { auth, identity: verifiedIdentity(verified.data.user) };
  }

  function passwordProof({ auth, identity }: Awaited<ReturnType<typeof provePassword>>): PasswordProof {
    return {
      identity,
      async updatePassword(password) {
        const { error } = await auth.updateUser({ password });
        if (error?.code === "same_password" || error?.code === "weak_password") {
          throw new AuthError("VALIDATION_FAILED", { fields: { password: ["Choose a different, strong password."] } });
        }
        if (error) throw new AuthError("AUTH_UNAVAILABLE");
      },
    };
  }

  return {
    async register({ email, password, firstName, lastName }) {
      const { error } = await client().signUp({
        email, password, options: { emailRedirectTo: callbackUrl, data: { firstName, lastName } },
      });
      mailResult(error);
    },
    async resend(email) {
      const { error } = await client().resend({ type: "signup", email, options: { emailRedirectTo: callbackUrl } });
      mailResult(error);
    },
    async confirm(tokenHash) {
      return (await proveLink(tokenHash, "email")).identity;
    },
    async signIn(email, password) {
      return (await provePassword(email, password)).identity;
    },
    async requestRecovery(email) {
      const { error } = await client().resetPasswordForEmail(email, { redirectTo: callbackUrl });
      mailResult(error);
    },
    async verifyRecovery(tokenHash) {
      return passwordProof(await proveLink(tokenHash, "recovery"));
    },
    async verifyPassword(email, password) {
      return passwordProof(await provePassword(email, password));
    },
  };
}
