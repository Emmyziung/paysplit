# Financial reliability repairs

## 1. Payout reconciliation

The [worker](../../apps/api/src/modules/payouts/payout-worker.ts) discards stale lookups under its lease and checks recorded success and reversal signals before releasing a hold. A verified conflict after release blocks further spending through the existing financial gates. Worker retries preserve the block.

For an affected sandbox customer, the owner checks the original Paystack reference against the payout recipient, amount, settlement and reversal entries, and any spending since release. Inspect existing payout conflict audit entries as well as the current issue. Record the evidence and obtain owner approval for any correction before clearing a block. Keep unresolved cases blocked.

The restricted local PostgreSQL suite passed all 13 split-execution cases, including callback ordering before and during lookup, conflict retention through an outage, and twelve concurrent recoveries or deposit deliveries.
