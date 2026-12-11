"use client";

import type { SalaryPreferences } from "@paysplit/contracts/salary-account";
import { NavigationLink as Link } from "../../components/ui/navigation-link";
import { useActionState, useState } from "react";
import { BrandLoader } from "../../components/ui/brand-loader";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { decimalFromMinor, minorFromDecimal } from "../destinations/money";
import { saveSalaryPreferences } from "./actions";

function ordinal(day: number) {
  if (day >= 11 && day <= 13) return `${day}th`;
  return `${day}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th"}`;
}

const paydayOptions = Array.from({ length: 31 }, (_, index) => index + 1);

export function SalaryIncomeForm({ preferences, hasEmployer }: { preferences: SalaryPreferences; hasEmployer: boolean }) {
  const [draft, setDraft] = useState<Partial<{ employerName: string; day: string; amount: string }>>({});
  const [result, submit, pending] = useActionState(async (prior: Awaited<ReturnType<typeof saveSalaryPreferences>>, form: FormData) => {
    const response = await saveSalaryPreferences(prior, form);
    if (response.saved) setDraft({});
    return response;
  }, {});

  const saved = preferences;
  const employerName = draft.employerName ?? saved.employerName ?? "";
  const day = draft.day ?? String(saved.expectedDay ?? "");
  const amount = draft.amount ?? (saved.expectedAmountMinor ? decimalFromMinor(saved.expectedAmountMinor) : "");
  const dirty = employerName.trim() !== (saved.employerName ?? "")
    || day !== String(saved.expectedDay ?? "")
    || (amount.trim() ? minorFromDecimal(amount) : null) !== saved.expectedAmountMinor;
  const savedCurrentValues = result.preferences?.employerName === saved.employerName
    && result.preferences?.expectedDay === saved.expectedDay
    && result.preferences?.expectedAmountMinor === saved.expectedAmountMinor;

  return (
    <form action={submit} aria-busy={pending} className="grid gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="salary-employer">Employer</Label>
        <Input id="salary-employer" name="employerName" autoComplete="organization" maxLength={160}
          value={employerName} onChange={(event) => setDraft({ ...draft, employerName: event.target.value })}
          placeholder="Employer name" readOnly={pending} className="min-h-[60px] rounded-xl" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 sm:gap-5">
        <div className="grid min-w-0 gap-1.5">
          <Label htmlFor="salary-amount">Monthly Salary Amount</Label>
          <div className="flex min-w-0">
            <span className="grid place-content-center rounded-l-xl border border-r-0 border-[#cbd5e1] bg-field px-3 text-sm">NGN</span>
            <Input id="salary-amount" name="amount" inputMode="decimal"
              value={amount} onChange={(event) => setDraft({ ...draft, amount: event.target.value })}
              placeholder="0.00" readOnly={pending} className="min-h-[60px] min-w-0 rounded-l-none rounded-r-xl" />
          </div>
        </div>
        <div className="grid min-w-0 gap-1.5">
          <Label htmlFor="salary-day">Expected Payday Day of Month</Label>
          <select id="salary-day" name="day" className="min-h-[60px] w-full rounded-xl px-3"
            value={day} onChange={(event) => setDraft({ ...draft, day: event.target.value })} disabled={pending}>
            <option value="">Select day</option>
            {paydayOptions.map((option) => <option key={option} value={option}>{ordinal(option)} of each month</option>)}
          </select>
        </div>
      </div>
      {result.error && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        {(hasEmployer || saved.employerName) && <Link href="/salary-account?action=employer"
          className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm text-destructive hover:underline">Delete employer</Link>}
        <Button disabled={!dirty || pending} className="ml-auto min-w-27">
          {pending && <BrandLoader label="Saving…" inline />}{result.saved && savedCurrentValues && !dirty && !pending ? "✓ Saved" : "Save"}
        </Button>
      </div>
    </form>
  );
}
