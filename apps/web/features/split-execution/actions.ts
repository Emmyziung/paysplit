"use server";

import { runNowConfirmation, runNowInput, type ExecutionReview } from "@paysplit/contracts/split-execution";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { splitExecutionApi } from "../../lib/server/split-execution-api";
import { isSameOrigin } from "../../lib/server/web-origin";

type ReviewState = { review?: ExecutionReview; error?: string };

export async function previewRunNow(_state: ReviewState, form: FormData): Promise<ReviewState> {
  if (!await isSameOrigin()) return { error: "Reload this page and try again." };
  const parsed = runNowInput.safeParse({ receiptId: form.get("receiptId") });
  if (!parsed.success) return { error: "Choose a salary deposit." };
  const result = await splitExecutionApi.review(parsed.data.receiptId);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "ok") return { review: result.value };
  return { error: result.status === "failed" && result.problem?.title || "This deposit is no longer available for Run Now." };
}

export async function confirmRunNow(_state: { error?: string }, form: FormData): Promise<{ error?: string }> {
  if (!await isSameOrigin()) return { error: "Reload this page and try again." };
  const parsed = runNowConfirmation.safeParse({
    receiptId: form.get("receiptId"), reviewId: form.get("reviewId"), password: form.get("password"),
  });
  if (!parsed.success) return { error: "Enter your current password after reviewing the split." };
  const result = await splitExecutionApi.confirm(parsed.data);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "ok") {
    revalidatePath("/dashboard");
    revalidatePath("/wallets", "layout");
    revalidatePath("/salary-account");
    revalidatePath("/split-rules", "layout");
    redirect(`/split-rules/history/${result.value.id}`);
  }
  if (result.status === "failed") {
    const problem = result.problem;
    if (problem?.code === "STALE_CONFIGURATION" && problem.resourceId) redirect(`/split-rules/history/${problem.resourceId}`);
    if (problem?.code === "STALE_CONFIGURATION" || problem?.code === "REVIEW_REQUIRED") {
      return { error: "The split has changed or the review expired. Review the deposit again." };
    }
    if (problem?.code === "INVALID_CREDENTIALS") return { error: "Your current password could not be verified." };
    if (problem?.title) return { error: problem.title };
  }
  return { error: "Could not confirm the split. Check its status before retrying." };
}
