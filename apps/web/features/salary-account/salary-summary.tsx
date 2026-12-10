import type { SalaryAccountView } from "@paysplit/contracts/salary-account";
import Link from "next/link";
import { formatNaira } from "../destinations/money";

const dateLabel = new Intl.DateTimeFormat("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium" });

export function formatSalaryDate(value: string) {
  return dateLabel.format(new Date(value.length === 10 ? `${value}T00:00:00+01:00` : value));
}

export function formatSalaryMonth(month: string) {
  const format = new Intl.DateTimeFormat("en-NG", { timeZone: "UTC", month: "long", year: "numeric" });
  return format.format(new Date(`${month}-01T00:00:00Z`));
}

export function SalaryForecast({ view, split = false }: { view: SalaryAccountView; split?: boolean }) {
  return (
    <div className="grid gap-1 text-sm">
      {view.nextExpectedDate ? (
        <p>{split ? "Expected split date" : "Next expected salary"} <time dateTime={view.nextExpectedDate}>{formatSalaryDate(view.nextExpectedDate)}</time></p>
      ) : <p>Set an expected payday in <Link className="text-link underline" href="/salary-account">salary account settings</Link>.</p>}
      {view.awaitingDate && <p className="text-muted-foreground">Awaiting salary expected on {formatSalaryDate(view.awaitingDate)}.</p>}
    </div>
  );
}

export function SalarySummary({ view }: { view?: SalaryAccountView }) {
  const review = view?.deposits.find((deposit) => deposit.reviewReason);
  return (
    <section className="grid gap-3 rounded-2xl border border-border bg-card p-5" aria-labelledby="salary-summary-heading">
      <h2 id="salary-summary-heading" className="font-semibold">Salary account</h2>
      {view ? <>
        <p className="text-2xl font-semibold">{formatNaira(view.balanceMinor)}</p>
        <SalaryForecast view={view} />
        {review && <Link className="w-fit text-link underline" href={`/salary-account/review?deposit=${review.id}`}>
          {review.reviewReason === "pay_change" ? "Review changed salary" : "Confirm salary"}
        </Link>}
        {view.deposits.find((receipt) => receipt.classification === "salary") &&
          <ul className="grid gap-2 text-sm" aria-label="Recent salary received">
            {view.deposits.filter((receipt) => receipt.classification === "salary").slice(0, 3).map((receipt) => (
              <li className="flex flex-wrap justify-between gap-2" key={receipt.id}>
                <time dateTime={receipt.paidAt}>{formatSalaryDate(receipt.paidAt)}</time>
                {formatNaira(receipt.amountMinor)}
              </li>
            ))}
          </ul>}
      </> : <p role="status">Balance unavailable.</p>}
      <Link className="w-fit text-link underline" href="/salary-account">View salary account</Link>
    </section>
  );
}
