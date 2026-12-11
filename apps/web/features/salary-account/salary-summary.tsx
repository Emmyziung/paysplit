import type { SalaryAccountView } from "@paysplit/contracts/salary-account";
import { NavigationLink as Link } from "../../components/ui/navigation-link";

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
      ) : !view.awaitingDate && <p>Set an expected payday in <Link className="text-link underline" href="/salary-account">salary account settings</Link>.</p>}
      {view.awaitingDate && <p className="text-muted-foreground">Awaiting salary expected on {formatSalaryDate(view.awaitingDate)}.</p>}
    </div>
  );
}
