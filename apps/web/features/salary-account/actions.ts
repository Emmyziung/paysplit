"use server";

import { resourceId } from "@paysplit/contracts/destinations";
import { salaryDepositReview, salaryPreferences } from "@paysplit/contracts/salary-account";
import type { SalaryPreferences } from "@paysplit/contracts/salary-account";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { salaryAccountApi } from "../../lib/server/salary-account-api";
import { isSameOrigin } from "../../lib/server/web-origin";
import { minorFromDecimal } from "../destinations/money";

type ActionState = { error?: string; saved?: boolean; preferences?: SalaryPreferences };

export async function saveSalaryPreferences(_state: ActionState, form: FormData): Promise<ActionState> {
  if (!await isSameOrigin()) return { error: "Open PaySplit directly and try again." };
  const day = String(form.get("day") ?? "").trim();
  const amount = String(form.get("amount") ?? "").trim();
  const parsed = salaryPreferences.safeParse({
    expectedDay: day === "" ? null : /^\d{1,2}$/.test(day) ? Number(day) : undefined,
    expectedAmountMinor: amount === "" ? null : minorFromDecimal(amount),
    employerName: form.has("employerName") ? String(form.get("employerName") ?? "").trim() || null : undefined,
  });
  if (!parsed.success) {
    const employerError = parsed.error.issues.some((issue) => issue.path[0] === "employerName");
    return { error: employerError ? "Enter an employer name of 160 characters or fewer."
      : "Enter a day from 1 to 31 and a positive salary amount with up to two decimal places." };
  }
  const result = await salaryAccountApi.preferences(parsed.data);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status !== "ok") return { error: "Could not save your salary settings. Try again." };
  revalidatePath("/salary-account");
  return { saved: true, preferences: result.value.preferences };
}

export async function retrySalaryAccount(_state: ActionState, _form: FormData): Promise<ActionState> {
  if (!await isSameOrigin()) return { error: "Open PaySplit directly and try again." };
  const result = await salaryAccountApi.retry();
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status !== "ok") return { error: "Could not retry setup. Try again shortly." };
  revalidatePath("/salary-account");
  return { saved: true };
}

export async function clearSalaryPayer(_state: ActionState, _form: FormData): Promise<ActionState> {
  if (!await isSameOrigin()) return { error: "Open PaySplit directly and try again." };
  const result = await salaryAccountApi.clearPayer();
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status !== "ok") return { error: "Could not clear the saved employer. Try again." };
  revalidatePath("/salary-account");
  redirect("/salary-account");
}

export async function resolveSalaryDeposit(
  id: string, _state: ActionState, form: FormData,
): Promise<ActionState> {
  if (!await isSameOrigin()) return { error: "Open PaySplit directly and try again." };
  if (!resourceId.safeParse(id).success) return { error: "This deposit is unavailable." };
  const choice = form.get("choice");
  const parsed = salaryDepositReview.safeParse(choice === "yes" || choice === "no"
    ? { kind: form.get("reviewKind") === "pay_change" ? "pay_change" : "classification", isSalary: choice === "yes" }
    : { kind: "month", month: choice });
  if (!parsed.success) return { error: "Choose an available option." };
  const result = await salaryAccountApi.review(id, parsed.data);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "failed" && result.problem?.code === "STALE_CONFIGURATION") redirect("/salary-account/review?changed=1");
  if (result.status === "failed" && result.problem?.code === "REVIEW_REQUIRED") redirect("/salary-account/review");
  if (result.status !== "ok") return { error: "Could not save your choice. Refresh and try again." };
  revalidatePath("/salary-account", "layout");
  redirect(result.value.monthReview || result.value.depositReview ? "/salary-account/review" : "/salary-account");
}
