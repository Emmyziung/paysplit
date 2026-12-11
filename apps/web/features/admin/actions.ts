"use server";

import { emailAccepted, emailInput, signInInput } from "@paysplit/contracts";
import { adminMfaChallenge, adminMfaInput, adminPasswordInput, adminPaths, adminPayInConfirmation, adminPayInHandoff,
  adminPayInInput, adminPayInReview, adminProfile, adminProfileInput, adminRecoveryInput, issuedAdminSession } from "@paysplit/contracts/admin";
import { redirect, RedirectType } from "next/navigation";
import { adminApi, adminCookie, clearAdminCookie, saveAdminCookie } from "../../lib/server/admin-api";
import { isSameOrigin } from "../../lib/server/web-origin";
import { readAuthForm } from "../auth/form-validation";
import { minorFromDecimal } from "../destinations/money";
import type { AdminFormState } from "./form-state";

const invalid: AdminFormState = { status: "error", message: "Reload this page and try again." };
const expired: AdminFormState = { status: "error", message: "This sign-in challenge expired. Start again." };
const failure = (result: { status?: number; problem?: { title: string; errors?: Record<string, string[]> } }): AdminFormState => ({
  status: "error", message: result.status === 401 ? "Verification failed or your session expired. Check your credentials." :
    result.problem?.title ?? "PaySplit admin is temporarily unavailable. Try again shortly.", fields: result.problem?.errors,
});

export async function signInAdmin(_state: AdminFormState, form: FormData): Promise<AdminFormState> {
  if (!await isSameOrigin()) return invalid;
  const input = readAuthForm(signInInput, form, ["email", "password"]);
  if (!input.ok) return input.state;
  const result = await adminApi(adminPaths.signIn, adminMfaChallenge, input.value, "POST", false);
  if (!result.ok) return failure(result);
  await saveAdminCookie("mfa", result.value.challenge, result.value.expiresAt);
  return { status: "success", enrollment: { secret: result.value.enrollmentSecret, expiresAt: result.value.expiresAt } };
}

export async function verifyAdmin(_state: AdminFormState, form: FormData): Promise<AdminFormState> {
  if (!await isSameOrigin()) return invalid;
  const challenge = await adminCookie("mfa");
  if (!challenge) return expired;
  const input = adminMfaInput.safeParse({ challenge, code: form.get("code") });
  if (!input.success) return { status: "error", message: "Enter the six-digit authenticator code." };
  const result = await adminApi(adminPaths.verifyMfa, issuedAdminSession, input.data, "POST", false);
  if (!result.ok) return failure(result);
  await clearAdminCookie("mfa");
  await saveAdminCookie("session", result.value.credential, result.value.expiresAt);
  redirect("/admin", RedirectType.replace);
}

export async function sendAdminRecovery(_state: AdminFormState, form: FormData): Promise<AdminFormState> {
  if (!await isSameOrigin()) return invalid;
  const input = readAuthForm(emailInput, form, ["email"]);
  if (!input.ok) return input.state;
  const result = await adminApi(adminPaths.requestRecovery, emailAccepted, input.value, "POST", false);
  return result.ok ? { status: "success", message: "If an admin account exists, a reset link is on its way." } : failure(result);
}

export async function resetAdminPassword(_state: AdminFormState, form: FormData): Promise<AdminFormState> {
  if (!await isSameOrigin()) return invalid;
  const tokenHash = await adminCookie("recovery");
  if (!tokenHash) return { status: "error", message: "Request a new admin password reset link." };
  form.set("tokenHash", tokenHash);
  const input = readAuthForm(adminRecoveryInput, form, ["tokenHash", "password", "confirmPassword", "code"]);
  if (!input.ok) return input.state;
  const result = await adminApi(adminPaths.completeRecovery, null, input.value, "POST", false);
  if (!result.ok) {
    if (result.status === 401 || result.status === 422) {
      await clearAdminCookie("recovery");
      return { status: "error", message: "The link or authenticator code could not be verified. Request a fresh reset link." };
    }
    return failure(result);
  }
  await clearAdminCookie("recovery");
  await clearAdminCookie("session");
  redirect("/admin/sign-in?result=password-reset");
}

export async function exitAdmin() {
  if (!await isSameOrigin()) return;
  await adminApi(adminPaths.session, null, undefined, "DELETE");
  await clearAdminCookie("session");
  await clearAdminCookie("mfa");
  redirect("/admin/sign-in");
}

export async function updateAdminProfile(_state: AdminFormState, form: FormData): Promise<AdminFormState> {
  if (!await isSameOrigin()) return invalid;
  const input = readAuthForm(adminProfileInput, form, ["firstName", "lastName", "phone"]);
  if (!input.ok) return input.state;
  const result = await adminApi(adminPaths.profile, adminProfile, input.value, "PUT");
  if (!result.ok) return failure(result);
  return { status: "success", message: "Profile saved." };
}

export async function changeAdminPassword(_state: AdminFormState, form: FormData): Promise<AdminFormState> {
  if (!await isSameOrigin()) return invalid;
  const input = readAuthForm(adminPasswordInput, form, ["currentPassword", "password", "confirmPassword", "code"]);
  if (!input.ok) return input.state;
  const result = await adminApi(adminPaths.password, null, input.value);
  if (!result.ok) return failure(result);
  await clearAdminCookie("session");
  redirect("/admin/sign-in?result=password-reset");
}

export async function reviewAdminPayIn(customerId: string, _state: AdminFormState, form: FormData): Promise<AdminFormState> {
  if (!await isSameOrigin()) return invalid;
  const decimal = form.get("amount");
  const input = adminPayInInput.safeParse({ customerId, amountMinor: typeof decimal === "string" ? minorFromDecimal(decimal) : undefined });
  if (!input.success) return { status: "error", message: "Enter a valid positive salary amount in naira.", fields: { amount: ["Check the amount."] } };
  const result = await adminApi(adminPaths.review, adminPayInReview, input.data);
  return result.ok ? { status: "success", review: result.value } : failure(result);
}

export async function confirmAdminPayIn(reviewId: string, _state: AdminFormState, form: FormData): Promise<AdminFormState> {
  if (!await isSameOrigin()) return invalid;
  form.set("reviewId", reviewId);
  const input = readAuthForm(adminPayInConfirmation, form, ["reviewId", "password", "code"]);
  if (!input.ok) return input.state;
  const result = await adminApi(adminPaths.confirm, adminPayInHandoff, input.value);
  if (!result.ok) return failure(result);
  const { session, ...handoff } = result.value;
  if (session) await saveAdminCookie("session", session.credential, session.expiresAt);
  return { status: "success", handoff };
}
