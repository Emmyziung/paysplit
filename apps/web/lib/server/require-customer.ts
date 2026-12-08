import "server-only";

import { redirect } from "next/navigation";
import { accountApi } from "./auth-api";

export async function requireCustomer() {
  const result = await accountApi.readSession();
  if (result.status === "signed-out") redirect("/sign-in");
  return result.status === "signed-in" ? result.session.customer : null;
}
