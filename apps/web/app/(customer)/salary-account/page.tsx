import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountUnavailable, CustomerShell } from "../../../features/customer/customer-shell";
import { formatNaira } from "../../../features/destinations/money";
import { AccountDetailsControls } from "../../../features/salary-account/account-details-controls";
import { ExpectedSalaryForm, RetrySalaryAccount, SavedSalaryPayer } from "../../../features/salary-account/salary-forms";
import { formatSalaryDate, formatSalaryMonth, SalaryForecast } from "../../../features/salary-account/salary-summary";
import { requireCustomer } from "../../../lib/server/require-customer";
import { salaryAccountApi } from "../../../lib/server/salary-account-api";

export const metadata: Metadata = { title: "Salary account" };

const panel = "grid gap-4 rounded-2xl border border-border bg-card p-5 sm:p-6";

export default async function SalaryAccountPage({ searchParams }: { searchParams: Promise<{ after?: string }> }) {
  if (!await requireCustomer({ allowSalaryReview: true })) return <AccountUnavailable path="/salary-account" />;
  const query = await searchParams;
  const cursor = resourceId.safeParse(query.after).data;
  const result = await salaryAccountApi.overview(cursor);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found" && cursor) redirect("/salary-account");
  if (result.status !== "ok") return <AccountUnavailable path="/salary-account" />;
  const view = result.value;
  if (view.monthReview) redirect("/salary-account/review");

  const details = view.status === "active" ? await salaryAccountApi.details() : undefined;
  if (details?.status === "signed-out") redirect("/sign-in");
  return (
    <CustomerShell page="dashboard">
      <div className="grid gap-5">
        <h1 className="text-2xl font-semibold">Salary account</h1>
        <div className="grid gap-4 lg:grid-cols-2">
          <section aria-label="Salary account details" className={panel}>
            <div>
              <h2 className="font-semibold">Account details</h2>
              <p className="mt-2 text-2xl font-semibold">{formatNaira(view.balanceMinor)}</p>
              <p className="text-sm text-muted-foreground">Confirmed account balance</p>
            </div>
            {details?.status === "ok" ? <>
              <dl className="grid gap-2">
                <div><dt className="text-sm text-muted-foreground">Account name</dt><dd>{details.value.accountName}</dd></div>
                <div><dt className="text-sm text-muted-foreground">Account number</dt><dd>{details.value.accountNumber}</dd></div>
                <div><dt className="text-sm text-muted-foreground">Bank</dt><dd>{details.value.bankName}</dd></div>
              </dl>
              <AccountDetailsControls {...details.value} />
            </> : <>
              {view.status === "restricted" && <p>Salary accounts require a supported market and approved verification. <Link href="/onboarding" className="text-link underline">View verification</Link></p>}
              {view.status === "active" && <p role="alert">Account details are temporarily unavailable.</p>}
              {view.status === "unavailable" && <p role="alert">Salary account setup is temporarily unavailable.</p>}
              {view.status === "pending" && <p role="status">We’re setting up your salary account. <Link href="/salary-account" prefetch={false} className="text-link underline">Check again</Link></p>}
              {view.status === "failed" && <><p>We couldn’t finish setting up your salary account.</p><RetrySalaryAccount /></>}
            </>}
          </section>
          <section aria-labelledby="salary-settings-heading" className={panel}>
            <h2 id="salary-settings-heading" className="font-semibold">Salary settings</h2>
            <SalaryForecast view={view} />
            {view.noSplitMonth && <p className="text-sm text-muted-foreground">No split for {formatSalaryMonth(view.noSplitMonth)}.</p>}
            <ExpectedSalaryForm preferences={view.preferences} />
            {view.savedPayerBankName && <SavedSalaryPayer bankName={view.savedPayerBankName} />}
          </section>
        </div>
        <section aria-labelledby="salary-deposits-heading" className={panel}>
          <h2 id="salary-deposits-heading" className="font-semibold">Confirmed deposits</h2>
          {view.deposits.length ? (
            <ul className="grid gap-3">
              {view.deposits.map((receipt) => (
                <li className="grid gap-1 rounded-xl border border-border p-3 sm:grid-cols-[1fr_auto]" key={receipt.id}>
                  <div className="min-w-0">
                    <span className="font-semibold">{formatNaira(receipt.amountMinor)}</span>
                    <p className="text-sm text-muted-foreground"><time dateTime={receipt.paidAt}>{formatSalaryDate(receipt.paidAt)}</time></p>
                    <p className="break-all text-xs text-muted-foreground">{receipt.reference}</p>
                  </div>
                  {receipt.reviewReason && view.status === "active" ? (
                    <Link className="self-center text-link underline" href={`/salary-account/review?deposit=${receipt.id}${cursor ? `&after=${cursor}` : ""}`}>
                      {receipt.reviewReason === "pay_change" ? "Review changed salary" : "Confirm salary"}
                    </Link>
                  ) : <p className="text-sm text-muted-foreground">
                    {receipt.splitQueued ? "Split queued" : receipt.classification === "salary" ? "Salary received" : "Transfer received"}
                  </p>}
                </li>
              ))}
            </ul>
          ) : <p>No confirmed deposits yet.</p>}
          {view.nextCursor && <Link className="text-link underline" href={`/salary-account?after=${view.nextCursor}`}>More deposits</Link>}
        </section>
      </div>
    </CustomerShell>
  );
}
