import type { adminPayInHandoff, adminPayInReview } from "@paysplit/contracts/admin";
import type { z } from "zod";
import type { AuthFormState } from "../auth/form-state";

export type AdminFormState = AuthFormState & {
  enrollment?: { secret: string | null; expiresAt: string };
  review?: z.infer<typeof adminPayInReview>;
  handoff?: Omit<z.infer<typeof adminPayInHandoff>, "session">;
};
export const initialAdminFormState: AdminFormState = { status: "idle" };
