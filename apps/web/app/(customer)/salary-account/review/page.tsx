import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountUnavailable, CustomerShell } from "../../../../features/customer/customer-shell";
import { formatNaira } from "../../../../features/destinations/money";
import { ReviewSalaryForm } from "../../../../features/salary-account/salary-forms";
import { formatSalaryDate } from "../../../../features/salary-account/salary-summary";
import { requireCustomer } from "../../../../lib/server/require-customer";
import { salaryAccountApi } from "../../../../lib/server/salary-account-api";

export const metadata: Metadata = { title: "Review salary deposit" };

export default async function SalaryReviewPage({ searchParams }: {
  searchParams: Promise<{ deposit?: string; changed?: string; after?: string }>;
}) {
  if (!await requireCustomer({ allowSalaryReview: true })) return <AccountUnavailable path="/salary-account/review" />;
  const query = await searchParams;
  const requested = resourceId.safeParse(query.deposit).data;
  const cursor = resourceId.safeParse(query.after).data;
  const result = await salaryAccountApi.overview(cursor);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status !== "ok") return <AccountUnavailable path="/salary-account/review" />;
  const view = result.value;
  const deposit = view.monthReview ?? view.deposits.find((item) => item.id === requested && item.reviewReason);
  if (view.status !== "active" || !deposit) redirect("/salary-account");
  const needsMonth = deposit.monthChoices.length > 0;
  const changedPay = deposit.reviewReason === "pay_change";
  return (
    <CustomerShell page="dashboard">
      <section className="mx-auto grid w-full max-w-xl gap-4 rounded-2xl border border-border bg-card p-5 sm:p-8" aria-labelledby="salary-review-heading">
        <h1 id="salary-review-heading" className="text-2xl font-semibold">{needsMonth ? "Your salary has arrived!" : changedPay ? "Did your salary change?" : "Is this your salary?"}</h1>
        {needsMonth && <p>Which month is this salary for?</p>}
        {changedPay && <p>We received a different amount from your saved employer. Confirm it to update your usual pay.</p>}
        <p className="font-semibold">{formatNaira(deposit.amountMinor)} received on {formatSalaryDate(deposit.paidAt)}</p>
        {query.changed && <p role="status">The available choices have changed. Review the options below.</p>}
        <ReviewSalaryForm key={deposit.id} deposit={deposit} missingAmount={view.preferences.expectedAmountMinor === null} />
      </section>
    </CustomerShell>
  );
}
