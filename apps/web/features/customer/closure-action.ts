"use server";

import { customerClosureInput } from "@paysplit/contracts/customer-settings";
import { redirect } from "next/navigation";
import { clearSessionCookie } from "../../lib/server/auth-cookies";
import { closureApi } from "../../lib/server/closure-api";
import { isSameOrigin } from "../../lib/server/web-origin";

export async function closeCustomerAccount(_previous: string, form: FormData): Promise<string> {
  if (!await isSameOrigin()) return "Open this form from PaySplit.";
  const input = customerClosureInput.safeParse({ currentPassword: form.get("currentPassword") });
  if (!input.success) return "Enter your current password.";
  const result = await closureApi.close(input.data.currentPassword);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "ok" && result.value.status === "closed") {
    await clearSessionCookie();
    redirect("/sign-in?result=closed");
  }
  if (result.status === "ok" && (result.value.status === "pending" || result.value.status === "needs_review")) {
    redirect("/salary-account?action=close-account");
  }
  if (result.status === "failed" && result.problem?.code === "INVALID_CREDENTIALS") return "The current password could not be verified.";
  if (result.status === "ok" && result.value.status === "blocked") return "Closure is blocked. Reopen this form to check your account status.";
  return "Account closure is temporarily unavailable.";
}
