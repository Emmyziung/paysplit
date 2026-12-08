import type { registerInput } from "@paysplit/contracts";
import type { z } from "zod";

export type Registration = z.infer<typeof registerInput>;

export type VerifiedIdentity = {
  supabaseUserId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
};

export interface AuthProvider {
  register(input: Registration): Promise<void>;
  resend(email: string): Promise<void>;
  confirm(tokenHash: string): Promise<VerifiedIdentity>;
  signIn(email: string, password: string): Promise<VerifiedIdentity>;
  requestRecovery(email: string): Promise<void>;
  verifyRecovery(tokenHash: string): Promise<{
    identity: VerifiedIdentity;
    updatePassword(password: string): Promise<void>;
  }>;
}
