"use client";

import type { SalaryDeposit, SalaryPreferences } from "@paysplit/contracts/salary-account";
import { useActionState, useState } from "react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { decimalFromMinor } from "../destinations/money";
import { clearSalaryPayer, resolveSalaryDeposit, retrySalaryAccount, saveSalaryPreferences } from "./actions";

export function ExpectedSalaryForm({ preferences }: { preferences: SalaryPreferences }) {
  const [result, action, pending] = useActionState(saveSalaryPreferences, {});
  return (
    <form action={action} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="salary-day">Expected payday</Label>
        <Input id="salary-day" name="day" type="number" min="1" max="31" defaultValue={preferences.expectedDay ?? ""}
          aria-describedby="salary-day-help" />
        <p id="salary-day-help" className="text-sm text-muted-foreground">Enter a day from 1 to 31. Shorter months use their last day.</p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="salary-amount">Usual take-home pay (₦)</Label>
        <Input id="salary-amount" name="amount" inputMode="decimal"
          defaultValue={preferences.expectedAmountMinor ? decimalFromMinor(preferences.expectedAmountMinor) : ""} />
      </div>
      <Button className="w-fit" disabled={pending}>{pending ? "Saving…" : "Save salary settings"}</Button>
      {result.error && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
      {result.saved && <p role="status" className="text-sm">Salary settings saved.</p>}
    </form>
  );
}

export function RetrySalaryAccount() {
  const [result, action, pending] = useActionState(retrySalaryAccount, {});
  return (
    <form action={action} className="grid gap-2">
      <Button className="w-fit" disabled={pending}>{pending ? "Retrying…" : "Retry setup"}</Button>
      {result.error && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
      {result.saved && <p role="status" className="text-sm">Setup is queued. Check again shortly.</p>}
    </form>
  );
}

export function SavedSalaryPayer({ bankName }: { bankName: string }) {
  const [result, action, pending] = useActionState(clearSalaryPayer, {});
  return (
    <details className="grid gap-2">
      <summary className="w-fit cursor-pointer text-link underline">Clear saved employer ({bankName})</summary>
      <form action={action} className="mt-2 grid gap-2">
        <p className="text-sm text-muted-foreground">Confirm your salary again to set up an employer.</p>
        <Button type="submit" variant="outline" className="w-fit" disabled={pending}>Clear saved employer</Button>
        {result.error && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
      </form>
    </details>
  );
}

const monthLabel = new Intl.DateTimeFormat("en-NG", { timeZone: "UTC", month: "long", year: "numeric" });

export function ReviewSalaryForm({ deposit, missingAmount }: { deposit: SalaryDeposit; missingAmount: boolean }) {
  const [result, action, pending] = useActionState(resolveSalaryDeposit.bind(null, deposit.id), {});
  const [confirmClose, setConfirmClose] = useState(false);
  const choices = deposit.monthChoices;
  const arrival = choices.at(-1);
  const label = (value: string) => monthLabel.format(new Date(`${value}-01T00:00:00Z`));
  return (
    <form action={action} className="grid gap-3">
      {choices.length > 0 ? (
        confirmClose && arrival ? (
          <>
            <p>Closing this review will use the payment for {label(arrival)} and queue that month’s split if it’s still open.</p>
            <div className="flex flex-wrap gap-2">
              <Button name="choice" value={arrival} disabled={pending}>Use for {label(arrival)} and continue</Button>
              <Button type="button" variant="outline" onClick={() => setConfirmClose(false)} disabled={pending}>Back</Button>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap gap-2">
            {choices.map((month) => (
              <Button key={month} name="choice" value={month} disabled={pending}>{label(month)} salary</Button>
            ))}
            {choices.length > 1 && <Button type="button" variant="outline" onClick={() => setConfirmClose(true)} disabled={pending}>Close</Button>}
          </div>
        )
      ) : (
        <div className="flex flex-wrap gap-2">
          <input type="hidden" name="reviewKind" value={deposit.reviewReason ?? ""} />
          <Button name="choice" value="yes" disabled={pending}>
            {deposit.reviewReason === "pay_change" ? "Yes, update my usual pay" : missingAmount ? "Yes, save as my usual pay" : "Yes, this is my salary"}
          </Button>
          <Button name="choice" value="no" variant="outline" disabled={pending}>No, this is another transfer</Button>
        </div>
      )}
      {pending && <p role="status" className="text-sm">Saving your choice…</p>}
      {result.error && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
    </form>
  );
}
