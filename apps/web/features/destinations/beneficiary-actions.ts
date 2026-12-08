"use server";

import {
  createDestination, editDestination, lookupAccount, resourceId, type lookupView, type bankChangeReview,
  reviewBankChange, confirmReview, archiveDestination,
} from "@paysplit/contracts/destinations";
import { redirect } from "next/navigation";
import type { z } from "zod";
import { destinationsApi } from "../../lib/server/destinations-api";
import { isSameOrigin } from "../../lib/server/web-origin";

type BeneficiaryState = {
  lookup?: z.infer<typeof lookupView>;
  review?: z.infer<typeof bankChangeReview>;
  error?: string;
};
const rejected = { error: "Open PaySplit directly and try again." };
const missing = { error: "This Beneficiary is unavailable." };

async function lookup(form: FormData): Promise<BeneficiaryState> {
  const input = lookupAccount.safeParse({ bankCode: form.get("bank"), accountNumber: form.get("accountNumber") });
  if (!input.success) return { error: "Choose a supported bank and enter a 10-digit account number." };
  const result = await destinationsApi.lookup(input.data);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "ok") return { lookup: result.value };
  if (result.status === "failed" && result.retryAfter) {
    return { error: `The bank lookup is busy. Try again in ${result.retryAfter} seconds.` };
  }
  return { error: result.status === "failed" ? result.problem?.title ?? "The bank lookup is unavailable. Retry shortly." : "Choose a supported bank." };
}

export async function saveBeneficiary(id: string | null, state: BeneficiaryState, form: FormData): Promise<BeneficiaryState> {
  if (!await isSameOrigin()) return rejected;
  if (id && !resourceId.safeParse(id).success) return missing;
  const intent = form.get("intent");
  if (intent === "reset") return {};
  if (!id && intent === "lookup") return lookup(form);
  const fields = { kind: "beneficiary", name: form.get("name"), category: form.get("category"),
    narration: String(form.get("narration") ?? "").trim() || null };
  const create = createDestination.safeParse({ ...fields, lookupId: form.get("lookupId") });
  const edit = editDestination.safeParse({ ...fields, revision: Number(form.get("revision")) });
  const result = id ? edit.success && await destinationsApi.edit(id, edit.data)
    : create.success && await destinationsApi.create(create.data);
  if (!result) return { ...state, error: id ? "Check the name and category." : "Check the name and category and confirm the account." };
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found") return missing;
  if (result.status === "failed") {
    return { lookup: result.problem?.code === "REVIEW_REQUIRED" ? undefined : state.lookup,
      error: result.problem?.title ?? "Could not save the Beneficiary. Try again." };
  }
  if (!id && intent === "rule") redirect(`/split-rules/new?destination=${result.value.id}`);
  redirect(`/beneficiaries/${result.value.id}`);
}

export async function changeBeneficiaryBank(id: string, state: BeneficiaryState, form: FormData): Promise<BeneficiaryState> {
  if (!await isSameOrigin()) return rejected;
  if (!resourceId.safeParse(id).success) return missing;
  const intent = form.get("intent");
  if (intent === "reset") return {};
  if (intent === "lookup") return lookup(form);
  const reviewing = intent === "review";
  const review = reviewBankChange.safeParse({ revision: Number(form.get("revision")), lookupId: form.get("lookupId") });
  const confirmation = confirmReview.safeParse({ reviewId: form.get("reviewId"), password: form.get("password") });
  if (reviewing && !review.success) return { error: "Look up the account before reviewing." };
  if (!reviewing && !confirmation.success) return { review: state.review, error: "Enter your current password." };
  if (reviewing && review.success) {
    const result = await destinationsApi.bankReview(id, review.data);
    if (result.status === "signed-out") redirect("/sign-in");
    if (result.status === "ok") return { review: result.value };
    return { error: result.status === "failed" ? result.problem?.title ?? "Could not review this bank change." : missing.error };
  }
  if (!confirmation.success) return { error: "Review the bank change again." };
  const result = await destinationsApi.bankConfirm(id, confirmation.data);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found") return missing;
  if (result.status === "failed") {
    return { review: result.problem?.code === "REVIEW_REQUIRED" ? undefined : state.review,
      error: result.problem?.title ?? "Could not confirm the bank change." };
  }
  redirect(`/beneficiaries/${id}`);
}

export async function removeBeneficiary(id: string, _state: BeneficiaryState, form: FormData): Promise<BeneficiaryState> {
  if (!await isSameOrigin()) return rejected;
  if (!resourceId.safeParse(id).success) return missing;
  const ruleId = form.get("ruleId");
  const input = archiveDestination.safeParse({
    revision: Number(form.get("revision")), linkedRule: ruleId ? { id: ruleId, revision: Number(form.get("ruleRevision")) } : null,
  });
  if (!input.success) return { error: "Refresh this Beneficiary and check it again." };
  const result = await destinationsApi.archive(id, input.data);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found") return missing;
  if (result.status === "failed") return { error: result.problem?.title ?? "Could not remove this Beneficiary." };
  redirect("/beneficiaries");
}
