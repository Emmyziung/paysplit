import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CustomerDialog } from "../../../../features/customer/customer-dialog";
import { AccountUnavailable, CustomerShell } from "../../../../features/customer/customer-shell";
import { WelcomeArt } from "../../../../features/customer/welcome-art";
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
  const deposit = view.monthReview ?? view.depositReview ?? view.deposits.find((item) => item.id === requested && item.reviewReason);
  if (view.status !== "active" || !deposit) redirect("/salary-account");
  const needsMonth = deposit.monthChoices.length > 0;
  const changedPay = deposit.reviewReason === "pay_change";
  return (
    <CustomerShell page="dashboard">
      <CustomerDialog
        key={`${deposit.id}-${deposit.reviewReason}`}
        title={needsMonth ? "Your salary has arrived!" : changedPay ? "Did your salary change?" : "Is this your salary?"}
        illustration={<WelcomeArt compact />}
      >
        <div className="mx-auto grid max-w-lg gap-4">
          <p className="text-center text-sm text-muted-foreground">
            {needsMonth ? "Which month is this salary for?" : changedPay
              ? "Your saved employer sent a different amount. Confirm it to update your usual pay."
              : deposit.reviewReason === "matching_salary" ? "This deposit matches your saved employer and usual pay. Confirm whether it is salary."
              : "Confirm this deposit to recognise future salary payments from this employer."}
          </p>
          <dl className="grid gap-2 rounded-2xl bg-[#edf8ff] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-sm text-[#344054]">Amount received</dt>
              <dd className="text-xl font-semibold text-[#134267]">{formatNaira(deposit.amountMinor)}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <dt>Payment date</dt>
              <dd><time dateTime={deposit.paidAt}>{formatSalaryDate(deposit.paidAt)}</time></dd>
            </div>
            {changedPay && view.preferences.expectedAmountMinor && <div className="flex flex-wrap justify-between gap-2 text-sm">
              <dt>Usual pay</dt>
              <dd>{formatNaira(view.preferences.expectedAmountMinor)}</dd>
            </div>}
          </dl>
          {query.changed && <p role="status" className="rounded-xl bg-[#fff4dc] p-3 text-sm text-[#714b0e]">The available choices have changed. Review the options below.</p>}
          <ReviewSalaryForm deposit={deposit} missingAmount={view.preferences.expectedAmountMinor === null} />
        </div>
      </CustomerDialog>
    </CustomerShell>
  );
}
