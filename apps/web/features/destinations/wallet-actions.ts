"use server";

import {
  archiveDestination, createDestination, editDestination, positiveMinor, resourceId,
} from "@paysplit/contracts/destinations";
import { redirect } from "next/navigation";
import { destinationsApi } from "../../lib/server/destinations-api";
import { isSameOrigin } from "../../lib/server/web-origin";
import { minorFromDecimal } from "./money";

type WalletFields = { name: string; category: string; description: string; target: string };
type WalletState = { error?: string; fields?: Record<string, string[]>; values?: WalletFields };

const invalidRequest = { error: "Open PaySplit directly and try again." };
const unavailable = { error: "This Wallet is unavailable." };

export async function saveWallet(walletId: string | null, _previous: WalletState, form: FormData): Promise<WalletState> {
  if (!await isSameOrigin()) return invalidRequest;
  if (walletId && !resourceId.safeParse(walletId).success) return unavailable;
  const values = {
    name: String(form.get("name") ?? "").slice(0, 80),
    category: String(form.get("category") ?? "").slice(0, 24),
    description: String(form.get("description") ?? "").slice(0, 240),
    target: String(form.get("target") ?? "").slice(0, 24),
  };
  const rawTarget = String(form.get("target") ?? "").trim();
  const targetMinor = rawTarget ? minorFromDecimal(rawTarget) : null;
  if (rawTarget && !positiveMinor.safeParse(targetMinor).success) {
    return { error: "Check the highlighted field.", fields: { target: ["Enter a positive amount with up to two decimal places."] }, values };
  }
  const input = { kind: "wallet", name: form.get("name"), category: form.get("category"),
    description: String(form.get("description") ?? "").trim() || null, targetMinor };
  const parsed = walletId
    ? editDestination.safeParse({ ...input, revision: Number(form.get("revision")) })
    : createDestination.safeParse(input);
  if (!parsed.success) {
    const fields: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (typeof field === "string") {
        fields[field] = [field === "category" ? "Choose a category." : "Check this field."];
      }
    }
    return { error: "Check the highlighted fields.", fields, values };
  }
  const result = "revision" in parsed.data && walletId
    ? await destinationsApi.edit(walletId, parsed.data)
    : !("revision" in parsed.data) ? await destinationsApi.create(parsed.data) : { status: "not-found" as const };
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found") return unavailable;
  if (result.status === "failed") return {
    error: result.problem?.title ?? "Could not save the Wallet. Try again.",
    fields: result.problem?.errors, values,
  };
  if (!walletId && form.get("intent") === "rule") redirect(`/split-rules/new?destination=${result.value.id}`);
  redirect(`/wallets/${result.value.id}`);
}

export async function removeWallet(walletId: string, _previous: WalletState, form: FormData): Promise<WalletState> {
  if (!await isSameOrigin()) return invalidRequest;
  if (!resourceId.safeParse(walletId).success) return unavailable;
  const rule = form.get("ruleId");
  const parsed = archiveDestination.safeParse({
    revision: Number(form.get("revision")),
    linkedRule: rule ? { id: rule, revision: Number(form.get("ruleRevision")) } : null,
  });
  if (!parsed.success) return { error: "Refresh the Wallet and review it again." };
  const result = await destinationsApi.archive(walletId, parsed.data);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found") return unavailable;
  if (result.status === "failed") return { error: result.problem?.title ?? "Could not remove the Wallet. Try again." };
  redirect("/wallets");
}
