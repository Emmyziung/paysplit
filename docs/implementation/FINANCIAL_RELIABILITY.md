# Financial reliability repairs

## 1. Payout reconciliation

The [worker](../../apps/api/src/modules/payouts/payout-worker.ts) discards stale lookups under its lease and checks recorded success and reversal signals before releasing a hold. A verified conflict after release blocks further spending through the existing financial gates. Worker retries preserve the block.

For an affected sandbox customer, the owner checks the original Paystack reference against the payout recipient, amount, settlement and reversal entries, and any spending since release. Inspect existing payout conflict audit entries as well as the current issue. Record the evidence and obtain owner approval for any correction before clearing a block. Keep unresolved cases blocked.

The restricted local PostgreSQL suite passed all 13 split-execution cases, including callback ordering before and during lookup, conflict retention through an outage, and twelve concurrent recoveries or deposit deliveries.

## 2. Salary receipt recovery

[Deposit verification](../../apps/api/src/modules/salary/salary-deposits.service.ts) keeps transient failures on the same pending inbox row. After eleven unsuccessful checks the worker retries every six hours. Definitive rejection and mismatches enter exception review. For an old exhausted reference, verify the original assignment and evidence before the owner requeues that single row for provider readback.

All 15 salary adapter and deposit checks passed, including recovery by cron without a replacement callback.

## 3. Mandate continuity

[Split authorization](../../apps/api/src/modules/split-execution/split-progress.ts) accepts intervening revisions only when every revision preserves the active instruction and recipient. The original snapshot supplies the historical name and payment details. All 19 execution and rule integration checks passed, including rename and pause/resume during a pending payout.

## 4. Overlapping salary reviews

The existing [review form](../../apps/web/features/salary-account/salary-forms.tsx) confirms a matching, already-credited receipt independently of payroll preferences. The backend checks its original review evidence and current payer and amount. The new response reason uses the existing classification command. All 27 deposit and execution checks passed with one automatic cycle and a separately reviewable receipt.
