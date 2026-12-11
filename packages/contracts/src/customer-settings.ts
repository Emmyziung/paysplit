import { z } from "zod";
import { credentialPassword } from "@paysplit/contracts";

export const customerClosurePath = "/v1/customer/closure";
export const customerClosureInput = z.strictObject({ currentPassword: credentialPassword });
export const closureIssue = z.enum(["funds", "money_pending", "provider"]);
export const customerClosureView = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("ready") }),
  z.strictObject({ status: z.literal("blocked"), reason: z.enum(["funds", "money_pending", "provisioning_pending", "assigned_account"]) }),
  z.strictObject({ status: z.literal("pending") }),
  z.strictObject({ status: z.literal("needs_review"), reason: closureIssue }),
  z.strictObject({ status: z.literal("closed") }),
]);
