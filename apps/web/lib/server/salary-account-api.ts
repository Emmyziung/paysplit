import "server-only";

import {
  salaryAccountDetails, salaryAccountView, salaryPaths, type SalaryDepositReview, type SalaryPreferences,
} from "@paysplit/contracts/salary-account";
import { cache } from "react";
import { configurationRequest } from "./configuration-api";

export const salaryAccountApi = {
  overview: cache((after?: string) => configurationRequest(
    after ? `${salaryPaths.overview}?${new URLSearchParams({ after })}` : salaryPaths.overview, salaryAccountView, "GET",
  )),
  details: () => configurationRequest(salaryPaths.details, salaryAccountDetails, "GET"),
  preferences: (input: SalaryPreferences) => configurationRequest(salaryPaths.preferences, salaryAccountView, "PUT", input),
  clearPayer: () => configurationRequest(salaryPaths.clearPayer, salaryAccountView, "POST"),
  retry: () => configurationRequest(salaryPaths.retry, salaryAccountView, "POST"),
  review: (id: string, input: SalaryDepositReview) =>
    configurationRequest(salaryPaths.review.replace("{receiptId}", id), salaryAccountView, "POST", input),
};
