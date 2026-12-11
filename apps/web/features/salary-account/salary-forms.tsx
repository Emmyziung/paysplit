"use client";

import type { SalaryDeposit } from "@paysplit/contracts/salary-account";
import { useActionState, useState } from "react";
import { BrandLoader } from "../../components/ui/brand-loader";
import { Button } from "../../components/ui/button";
import { clearSalaryPayer, resolveSalaryDeposit, retrySalaryAccount } from "./actions";

export function RetrySalaryAccount() {
  const [result, action, pending] = useActionState(retrySalaryAccount, {});
  return (
    <form action={action} className="grid gap-2">
      <Button className="w-fit" disabled={pending}>{pending && <BrandLoader label="Retrying setup…" inline />}Retry setup</Button>
      {result.error && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
      {result.saved && <p role="status" className="text-sm">Setup is queued. Check again shortly.</p>}
    </form>
  );
}

export function DeleteEmployerForm() {
  const [result, action, pending] = useActionState(clearSalaryPayer, {});
  return (
    <form action={action} className="grid gap-4" aria-busy={pending}>
      <p className="text-sm text-muted-foreground">PaySplit will ask you to confirm your next matching salary deposit to set up your employer again.</p>
      <Button type="submit" className="min-h-12 bg-destructive text-white" disabled={pending}>{pending && <BrandLoader label="Deleting employer…" inline />}Delete employer</Button>
      {result.error && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
    </form>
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
            <p className="rounded-xl bg-[#fff4dc] p-3 text-sm text-[#714b0e]">Closing this review will use the payment for {label(arrival)} and queue that month’s split if it’s still open.</p>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
              <Button name="choice" value={arrival} disabled={pending}>Use for {label(arrival)} and continue</Button>
              <Button type="button" variant="outline" onClick={() => setConfirmClose(false)} disabled={pending}>Back</Button>
            </div>
          </>
        ) : (
          <div className="grid gap-2">
            {choices.map((month) => (
              <Button key={month} name="choice" value={month} disabled={pending} className="min-h-12">{label(month)} salary</Button>
            ))}
            {choices.length > 1 && <Button type="button" variant="link" onClick={() => setConfirmClose(true)} disabled={pending}>Close</Button>}
          </div>
        )
      ) : (
        <div className="grid gap-2">
          <input type="hidden" name="reviewKind" value={deposit.reviewReason ?? ""} />
          <Button name="choice" value="yes" disabled={pending} className="min-h-12">
            {deposit.reviewReason === "pay_change" ? "Yes, update my usual pay" : missingAmount ? "Yes, save as my usual pay" : "Yes, this is my salary"}
          </Button>
          <Button name="choice" value="no" variant="outline" disabled={pending}>No, this is another transfer</Button>
        </div>
      )}
      {pending && <BrandLoader label="Saving your choice…" />}
      {result.error && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
    </form>
  );
}
