import "server-only";

import { adminPaths, adminSession } from "@paysplit/contracts/admin";
import { redirect } from "next/navigation";
import { adminApi } from "./admin-api";
import { accountApi } from "./auth-api";

export async function redirectAuthenticatedCustomer() {
  if ((await accountApi.readSession()).status === "signed-in") redirect("/dashboard");
}

export async function redirectAuthenticatedAdmin() {
  if ((await adminApi(adminPaths.session, adminSession)).ok) redirect("/admin");
}
