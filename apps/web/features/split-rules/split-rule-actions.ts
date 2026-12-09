"use server";

import { createSplitRule, editSplitRule, reviewSplitRule, revisionInput, type splitRuleReview } from "@paysplit/contracts/split-rules";
import { confirmReview, resourceId } from "@paysplit/contracts/destinations";
import type { z } from "zod";
import { redirect } from "next/navigation";
import { splitRulesApi } from "../../lib/server/split-rules-api";
import { isSameOrigin } from "../../lib/server/web-origin";
import { minorFromDecimal } from "../destinations/money";

type RuleState = { error?: string; review?: z.infer<typeof splitRuleReview>; savedDraftId?: string };
const rejected = { error: "Open PaySplit directly and try again." };

export async function saveSplitRule(id: string | null, _previous: RuleState, form: FormData): Promise<RuleState> {
  if (!await isSameOrigin()) return rejected;
  if (id && !resourceId.safeParse(id).success) return { error: "This rule is unavailable." };
  const method = form.get("method");
  const minor = minorFromDecimal(String(form.get("amount") ?? ""));
  const allocation = method === "fixed" ? { method, currency: "NGN", amountMinor: minor }
    : { method, basisPoints: minor === undefined ? undefined : Number(minor) };
  const values = { name: form.get("name"), destinationId: form.get("destination"), priority: Number(form.get("priority")), allocation };
  const draft = createSplitRule.safeParse(values);
  if (!draft.success) return { error: "Check the name, destination, allocation amount, and priority. Use up to two decimal places." };
  const edit = id ? editSplitRule.safeParse({ ...draft.data, revision: Number(form.get("revision")) }) : null;
  if (edit && !edit.success) return { error: "Refresh this rule and try again." };
  const result = id && edit?.success ? await splitRulesApi.edit(id, edit.data) : await splitRulesApi.create(draft.data);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found") return { error: "The rule or destination is unavailable." };
  if (result.status === "failed") {
    if (result.problem?.code === "RULE_EXISTS" && result.problem.resourceId) redirect(`/split-rules/${result.problem.resourceId}/edit`);
    if (id && edit?.success && result.problem?.code === "REVIEW_REQUIRED") {
      return openReview(id, { operation: "amend", revision: edit.data.revision, instruction: draft.data });
    }
    return { error: result.problem?.title ?? "Could not save your rule. Try again." };
  }
  const saved = result.value;
  if (!id && form.get("intent") === "review") {
    const review = await openReview(saved.id, { operation: "activate", revision: saved.revision });
    if (review.review) return review;
    return { savedDraftId: saved.id, error: `Your draft was saved. ${review.error ?? "Open the draft to review it again."}` };
  }
  redirect(`/split-rules/${saved.id}`);
}

async function openReview(id: string, input: z.infer<typeof reviewSplitRule>): Promise<RuleState> {
  const result = await splitRulesApi.review(id, input);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "ok") return { review: result.value };
  return { error: result.status === "failed" ? result.problem?.title ?? "Could not review this rule." : "This rule is unavailable." };
}

export async function manageSplitRule(id: string, _state: RuleState, form: FormData): Promise<RuleState> {
  if (!await isSameOrigin()) return rejected;
  if (!resourceId.safeParse(id).success) return { error: "This rule is unavailable." };
  const revision = Number(form.get("revision"));
  const operation = form.get("operation");
  if (operation === "activate" || operation === "resume") {
    const input = reviewSplitRule.safeParse({ operation, revision });
    return input.success ? openReview(id, input.data) : { error: "Refresh the rule before reviewing it." };
  }
  if ((operation !== "pause" && operation !== "archive") || !revisionInput.safeParse({ revision }).success) {
    return { error: "Refresh this rule and try again." };
  }
  const result = operation === "pause" ? await splitRulesApi.pause(id, revision) : await splitRulesApi.archive(id, revision);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status !== "ok") return {
    error: result.status === "failed" ? result.problem?.title ?? "Could not update this rule." : "This rule is unavailable.",
  };
  redirect(operation === "archive" ? "/split-rules" : `/split-rules/${id}?updated=paused`);
}

export async function confirmSplitRule(id: string, _state: RuleState, form: FormData): Promise<RuleState> {
  if (!await isSameOrigin()) return rejected;
  if (!resourceId.safeParse(id).success) return { error: "This rule is unavailable." };
  const input = confirmReview.safeParse({ reviewId: form.get("reviewId"), password: form.get("password") ?? undefined });
  if (!input.success) return { error: "Check the password and review the rule again." };
  const result = await splitRulesApi.confirm(id, input.data);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status !== "ok") return {
    error: result.status === "failed" ? result.problem?.title ?? "Could not confirm this rule." : "This rule is unavailable.",
  };
  redirect(`/split-rules/${id}?updated=confirmed`);
}
