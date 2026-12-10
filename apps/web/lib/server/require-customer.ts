import "server-only";

import { redirect } from "next/navigation";
import { accountApi } from "./auth-api";
import { salaryAccountApi } from "./salary-account-api";

export async function requireCustomer({ allowSalaryReview = false } = {}) {
  const result = await accountApi.readSession();
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status !== "signed-in") return null;
  if (!allowSalaryReview) {
    const salary = await salaryAccountApi.overview();
    if (salary.status === "ok" && (salary.value.monthReview || salary.value.depositReview?.reviewReason)) {
      redirect("/salary-account/review");
    }
  }
  return result.session.customer;
}
