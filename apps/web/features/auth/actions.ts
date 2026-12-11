"use server";

import { changePasswordInput, emailInput, registerInput, resetPasswordInput, signInInput } from "@paysplit/contracts";
import { redirect, RedirectType } from "next/navigation";
import { accountApi, type Problem } from "../../lib/server/auth-api";
import { clearProof, clearSessionCookie, confirmationFingerprint, readEmailVerification, readProof, setEmailVerification, setSessionCookie } from "../../lib/server/auth-cookies";
import { isSameOrigin } from "../../lib/server/web-origin";
import type { AuthFormState } from "./form-state";
import { readAuthForm } from "./form-validation";

async function allowed() {
  try { return await isSameOrigin(); } catch { return false; }
}

const requestRejected: AuthFormState = { status: "error", message: "Reload this page and try again." };
const invalidLink: AuthFormState = { status: "error", message: "This link is invalid, expired, or already used. Request a new email." };

function failed(problem?: Problem): AuthFormState {
  if (problem?.code === "INVALID_LINK") return invalidLink;
  return {
    status: "error", fields: problem?.errors,
    message: problem?.title || "Account access is temporarily unavailable. Try again shortly.",
  };
}

export async function registerAction(_state: AuthFormState, form: FormData): Promise<AuthFormState> {
  if (!await allowed()) return requestRejected;
  const input = readAuthForm(registerInput, form, ["firstName", "lastName", "email", "password", "confirmPassword"]);
  if (!input.ok) return input.state;
  const result = await accountApi.register(input.value);
  if (!result.ok) return failed(result.problem);
  await clearProof("email");
  await setEmailVerification({ pendingEmail: input.value.email });
  redirect("/verify-email?result=sent");
}

async function sendConfirmationEmail(email: string): Promise<AuthFormState> {
  const result = await accountApi.resend({ email });
  if (!result.ok) return failed(result.problem);
  await setEmailVerification({ pendingEmail: email });
  return { status: "success", message: "If this address needs confirmation, a new link is on its way." };
}

export async function resendAction(): Promise<AuthFormState> {
  if (!await allowed()) return requestRejected;
  const state = await readEmailVerification();
  if (!state || !("pendingEmail" in state)) redirect("/resend-confirmation");
  return sendConfirmationEmail(state.pendingEmail);
}

export async function resendFromAddressAction(_state: AuthFormState, form: FormData): Promise<AuthFormState> {
  if (!await allowed()) return requestRejected;
  const input = readAuthForm(emailInput, form, ["email"]);
  if (!input.ok) return input.state;
  return sendConfirmationEmail(input.value.email);
}

export async function confirmAction(_state: AuthFormState): Promise<AuthFormState> {
  if (!await allowed()) return requestRejected;
  const tokenHash = await readProof("email");
  if (!tokenHash) redirect("/verify-email?result=invalid");
  const result = await accountApi.confirm({ tokenHash });
  if (!result.ok) {
    if (result.problem?.code === "INVALID_LINK") {
      await clearProof("email");
      redirect("/verify-email?result=invalid");
    }
    return failed(result.problem);
  }
  await clearProof("email");
  await setEmailVerification({ confirmedProof: confirmationFingerprint(tokenHash) });
  redirect("/sign-in?result=confirmed");
}

export async function signInAction(_state: AuthFormState, form: FormData): Promise<AuthFormState> {
  if (!await allowed()) return requestRejected;
  const input = readAuthForm(signInInput, form, ["email", "password"]);
  if (!input.ok) return input.state;
  const result = await accountApi.signIn(input.value);
  if (!result.ok) return failed(result.problem);
  await setSessionCookie(result.value.credential, result.value.expiresAt);
  redirect(form.get("intent") === "welcome" ? "/welcome" : "/dashboard", RedirectType.replace);
}

export async function requestRecoveryAction(_state: AuthFormState, form: FormData): Promise<AuthFormState> {
  if (!await allowed()) return requestRejected;
  const input = readAuthForm(emailInput, form, ["email"]);
  if (!input.ok) return input.state;
  const result = await accountApi.requestRecovery(input.value);
  if (!result.ok) return failed(result.problem);
  return { status: "success", message: "If this address has an account, a reset link is on its way." };
}

export async function resetPasswordAction(_state: AuthFormState, form: FormData): Promise<AuthFormState> {
  if (!await allowed()) return requestRejected;
  const input = readAuthForm(resetPasswordInput, form, ["password", "confirmPassword"]);
  if (!input.ok) return input.state;
  const tokenHash = await readProof("recovery");
  if (!tokenHash) redirect("/reset-password?result=invalid");
  const result = await accountApi.completeRecovery({ tokenHash, ...input.value });
  if (!result.ok) {
    if (result.problem?.code === "INVALID_LINK") {
      await clearProof("recovery");
      redirect("/reset-password?result=invalid");
    }
    return failed(result.problem);
  }
  await clearProof("recovery");
  const remainingSession = await accountApi.readSession();
  if (remainingSession.status === "signed-out") await clearSessionCookie();
  redirect("/sign-in?result=reset");
}

export async function changePasswordAction(_state: AuthFormState, form: FormData): Promise<AuthFormState> {
  if (!await allowed()) return requestRejected;
  const input = readAuthForm(changePasswordInput, form, ["currentPassword", "password"]);
  if (!input.ok) return input.state;
  const result = await accountApi.changePassword(input.value);
  if (!result.ok) {
    if (result.problem?.code === "UNAUTHENTICATED") redirect("/sign-in");
    if (result.problem?.code === "INVALID_CREDENTIALS") return {
      status: "error", fields: { currentPassword: ["Check your current password."] },
    };
    return failed(result.problem);
  }
  await setSessionCookie(result.value.credential, result.value.expiresAt);
  return { status: "success", message: "Password updated." };
}

export async function signOutAction(_state: AuthFormState): Promise<AuthFormState> {
  if (!await allowed()) return requestRejected;
  const result = await accountApi.signOut();
  if (!result.ok) return failed(result.problem);
  await clearSessionCookie();
  redirect("/sign-in");
}
