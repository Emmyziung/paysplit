"use client";

import type { ExecutionReview } from "@paysplit/contracts/split-execution";
import { useActionState, useState } from "react";
import { BrandLoader } from "../../components/ui/brand-loader";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { formatNaira } from "../destinations/money";
import { formatSalaryDate, formatSalaryMonth } from "../salary-account/salary-summary";
import { confirmRunNow, previewRunNow } from "./actions";
import { OutcomeBreakdown } from "./outcome-breakdown";

type Deposit = ExecutionReview["source"];

function Confirmation({ review }: { review: ExecutionReview }) {
  const [result, confirm, pending] = useActionState(confirmRunNow, {});
  if (!review.reviewId) return <p className="rounded-xl bg-[#fff2dc] p-3.5 text-sm text-[#714b0e]">No active rule can allocate this deposit.</p>;
  return (
    <form action={confirm} className="grid gap-3" aria-busy={pending}>
      <input type="hidden" name="receiptId" value={review.source.receiptId} />
      <input type="hidden" name="reviewId" value={review.reviewId} />
      <div className="grid gap-1.5">
        <Label htmlFor="run-now-password">Current password</Label>
        <Input id="run-now-password" name="password" type="password" autoComplete="current-password" maxLength={72} required />
      </div>
      {result.error && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
      <Button type="submit" disabled={pending} className="min-h-12">{pending && <BrandLoader label="Confirming…" inline />}Confirm split</Button>
    </form>
  );
}

export function RunNowForm({ deposits }: { deposits: readonly Deposit[] }) {
  const [receiptId, setReceiptId] = useState(deposits.length === 1 ? deposits[0].receiptId : "");
  const [result, preview, pending] = useActionState(previewRunNow, {});
  const review = !pending && result.review?.source.receiptId === receiptId ? result.review : undefined;

  return (
    <div className="grid gap-5">
      <form action={preview} className="grid gap-2" aria-busy={pending}>
        <Label htmlFor="run-now-deposit">Choose a salary deposit</Label>
        <select id="run-now-deposit" name="receiptId" required value={receiptId}
          onChange={(event) => setReceiptId(event.target.value)} className="min-h-12 w-full rounded-xl px-3 text-sm">
          <option value="">Select a deposit</option>
          {deposits.map((deposit) => <option key={deposit.receiptId} value={deposit.receiptId}>
            {formatNaira(deposit.amountMinor)} received {formatSalaryDate(deposit.paidAt)} · {formatSalaryMonth(deposit.month)}
          </option>)}
        </select>
        <Button type="submit" variant="outline" disabled={pending || !receiptId}>{pending && <BrandLoader label="Preparing review…" inline />}Review split</Button>
        {result.error && !pending && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
      </form>
      {review && <>
        <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-[#edf8ff] p-4 text-sm">
          <div><dt>Expected Wallet allocations</dt><dd className="mt-1 text-lg font-semibold">{formatNaira(review.walletAllocatedMinor ?? review.allocatedMinor)}</dd></div>
          {review.beneficiaryTransferredMinor && review.beneficiaryTransferredMinor !== "0" &&
            <div><dt>Expected Beneficiary transfers</dt><dd className="mt-1 text-lg font-semibold">{formatNaira(review.beneficiaryTransferredMinor)}</dd></div>}
          <div><dt>Stays in salary account</dt><dd className="mt-1 text-lg font-semibold">{formatNaira(review.remainderMinor)}</dd></div>
        </dl>
        <OutcomeBreakdown outcomes={review.outcomes} preview />
        <Confirmation key={review.reviewId ?? receiptId} review={review} />
      </>}
    </div>
  );
}
