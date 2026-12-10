"use server";

import { profileInput } from "@paysplit/contracts/onboarding";
import { redirect } from "next/navigation";
import { onboardingApi } from "../../lib/server/onboarding-api";
import { isSameOrigin } from "../../lib/server/web-origin";

type OnboardingFormState = {
  error?: string;
  fields?: Record<string, string[]>;
};

const rejected = { error: "Open PaySplit directly and try again." };

export async function saveProfile(_previous: OnboardingFormState, formData: FormData): Promise<OnboardingFormState> {
  if (!await isSameOrigin()) return rejected;
  const parsed = profileInput.safeParse({ country: formData.get("country"), phone: formData.get("phone") });
  if (!parsed.success) {
    const fields: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (key === "country") fields.country = ["Choose a supported country."];
      if (key === "phone") fields.phone = ["Enter a valid mobile phone number."];
    }
    return { error: "Check the highlighted fields.", fields };
  }
  const result = await onboardingApi.save(parsed.data);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "failed") {
    return { error: result.problem?.title ?? "Could not save your profile. Try again.", fields: result.problem?.errors };
  }
  redirect("/onboarding");
}

export async function updatePhone(_previous: OnboardingFormState, formData: FormData): Promise<OnboardingFormState> {
  if (!await isSameOrigin()) return rejected;
  const overview = await onboardingApi.overview();
  if (overview.status === "signed-out") redirect("/sign-in");
  if (overview.status !== "ok") return { error: "Could not load your profile. Try again." };
  const parsed = profileInput.safeParse({ country: overview.value.profile.country, phone: formData.get("phone") });
  if (!parsed.success) return { fields: { phone: ["Enter a valid mobile phone number."] } };
  const result = await onboardingApi.save(parsed.data);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "failed") {
    return { error: result.problem?.title ?? "Could not update your phone number.", fields: result.problem?.errors };
  }
  redirect("/salary-account");
}

export async function startVerification(_previous: OnboardingFormState): Promise<OnboardingFormState> {
  if (!await isSameOrigin()) return rejected;
  const result = await onboardingApi.start();
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "failed") return { error: result.problem?.title ?? "Could not open verification. Try again." };
  redirect(result.value.url);
}

export async function refreshVerification() {
  if (!await isSameOrigin()) return { status: "failed" } as const;
  const result = await onboardingApi.refresh();
  if (result.status === "signed-out") redirect("/sign-in");
  return result.status === "ok"
    ? { status: "ok", verification: result.value.verification } as const
    : { status: "failed" } as const;
}
