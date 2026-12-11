"use server";

import { resourceId } from "@paysplit/contracts/destinations";
import { notificationFilter, notificationParams } from "@paysplit/contracts/notifications";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { notificationsApi } from "../../lib/server/notifications-api";
import { isSameOrigin } from "../../lib/server/web-origin";

export async function openNotice(form: FormData) {
  const source = form.get("source");
  const filter = notificationFilter.safeParse(form.get("filter")).data ?? "all";
  const after = resourceId.safeParse(form.get("after")).data;
  const search = new URLSearchParams();
  if (filter !== "all") search.set("filter", filter);
  if (after) search.set("after", after);
  const returnTo = source === "dashboard" ? "/dashboard" : `/notifications${search.size ? `?${search}` : ""}`;
  const input = notificationParams.safeParse({ notificationId: form.get("id") });
  if (!input.success || !await isSameOrigin()) redirect("/notifications?result=unavailable");
  const result = await notificationsApi.read(input.data.notificationId);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status !== "ok") redirect("/notifications?result=unavailable");
  revalidatePath("/notifications");
  revalidatePath("/dashboard");
  redirect(result.value.href ?? returnTo);
}

type PreferencesStatus = { status: "idle" | "saved" | "failed" };

export async function saveNotificationPreferences(_previous: PreferencesStatus, form: FormData): Promise<PreferencesStatus> {
  if (!await isSameOrigin()) return { status: "failed" as const };
  const value = form.get("optionalEmail");
  if (value !== null && value !== "enabled") return { status: "failed" as const };
  const result = await notificationsApi.updatePreferences(value === "enabled");
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status !== "ok") return { status: "failed" as const };
  revalidatePath("/salary-account");
  return { status: "saved" as const };
}
