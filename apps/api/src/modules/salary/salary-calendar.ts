const lagosDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", dateStyle: "short" });

export function paymentMonth(at: Date) {
  return lagosDate.format(at).slice(0, 7);
}

export function shiftMonth(month: string, offset: number) {
  const year = Number(month.slice(0, 4));
  const monthIndex = Number(month.slice(5)) - 1;
  return new Date(Date.UTC(year, monthIndex + offset, 1)).toISOString().slice(0, 7);
}

export function expectedDate(month: string, day: number) {
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5));
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return `${month}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}

export function priorMonthCutoff(arrivalMonth: string, day: number | null, paidAt: Date, now: Date) {
  if (day === null) return null;
  const cutoff = new Date(`${expectedDate(arrivalMonth, day)}T00:00:00+01:00`);
  return paidAt < cutoff && now < cutoff ? cutoff : null;
}

export function salaryForecast(now: Date, day: number | null, settledMonths: Set<string>) {
  if (day === null) return { nextExpectedDate: null, awaitingDate: null };
  const today = lagosDate.format(now);
  const currentMonth = today.slice(0, 7);
  const due = expectedDate(currentMonth, day);
  const settled = settledMonths.has(currentMonth);
  const previousMonth = shiftMonth(currentMonth, -1);
  const previousDue = expectedDate(previousMonth, day);
  return {
    nextExpectedDate: settled || today > due ? expectedDate(shiftMonth(currentMonth, 1), day) : due,
    awaitingDate: today >= due
      ? (settled ? null : due)
      : (settledMonths.has(previousMonth) ? null : previousDue),
  };
}
