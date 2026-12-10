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

export function paydayStart(month: string, day: number) {
  return new Date(`${expectedDate(month, day)}T00:00:00+01:00`);
}

export function priorMonthCutoff(creditMonth: string, day: number | null, creditedAt: Date) {
  if (day === null) return null;
  const cutoff = paydayStart(creditMonth, day);
  return creditedAt < cutoff ? cutoff : null;
}

export type PaydaySetting = { day: number | null; effectiveAt: Date };

export function awaitedPayday(
  month: string, history: readonly PaydaySetting[], activatedAt: Date | null, asOf: Date,
) {
  if (!activatedAt) return null;
  for (const [index, setting] of history.entries()) {
    if (setting.day === null) continue;
    const due = paydayStart(month, setting.day);
    const changedAt = history[index + 1]?.effectiveAt;
    if (due >= activatedAt && due >= setting.effectiveAt && due <= asOf && (!changedAt || due < changedAt)) {
      return expectedDate(month, setting.day);
    }
  }
  return null;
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
