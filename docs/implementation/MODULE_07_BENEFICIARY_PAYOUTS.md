# Module 7 — Beneficiary payouts and reconciliation

## 1. Scope and acceptance

Automatic splits and Run Now use the same salary claim and Paystack Test Mode payout path. Success requires a genuine hosted payout, matching ledger and customer views, and safe recovery from delayed or lost responses. FR-11 Wallet returns are still awaiting provider support. [Execution plan](../delivery/FULL_STACK_EXECUTION_PLAN.md#module-7--beneficiary-payouts-and-reconciliation) · [Ledger rules](../controls/FINANCIAL_INVARIANTS.md)

## 2. Implementation decisions

- Match Paystack transfers to the saved reference, original amount, NGN, test domain, and approved recipient. A transfer submission response triggers verification by reference.
- Reserve customer principal in kobo. The assessment uses zero customer fees. Track verified merchant fees separately from the customer ledger.
- Keep the receipt and rule snapshots immutable. A durable hold blocks spend of the reserved principal while the worker advances the remaining rules in order. Confirmed transfers and reversals each produce a balanced posting pair.
- The published Zenith Bank Test Mode recipient uses code `057` and account number `1000000001`. Paystack returned HTTP 201 for that recipient, and its API confirmed the bank and synthetic account. Code `001` resolved in the bank lookup API but returned HTTP 400 when creating a transfer recipient. Existing `001` records require the normal bank-change and rule review flow before a payout can use `057`. [Paystack Test Mode samples](https://paystack.com/docs/v2/developer-tools/integration/test-payments)

## 3. Deployment and recovery

- Apply the additive migration before deploying the API. Extend the existing Vault-backed Supabase Cron job with [the Module 7 SQL](../../scripts/module7-assessment-cron.sql). The same protected endpoint processes bounded payout and salary batches.
- The assessment gate in `sandbox."PayoutDispatch"` defaults to disabled. After verifying the Render worker and sandbox credentials, enable row 1 using the assessment migration role. Disabling it prevents new submissions while reference verification and settlement remain available.
- A signed transfer event wakes reconciliation. Leases expire after an interruption, and the next worker verifies the original reference. A successful transfer has a follow-up verification after one day. Signed reversal callbacks continue to work after that check.

## 4. Verification

- The migrations applied to local PostgreSQL and upgraded the assessment database after Module 6. The assessment cron now checks for due payouts.
- The workspace build, 62 unit and contract tests, 42 PostgreSQL integration tests, and 9 browser journeys passed. They cover accepted timeouts, expired leases, duplicate and invalid callbacks, amount mismatches, KYC changes, definitive failure, reversals, Wallet-first priority, and a replayed Run Now. The browser checks show the hold, settlement, and linked reversal. GitHub Checks passed for `dce5045`.

### Hosted sandbox acceptance

- On **10 December 2026**, a genuine **₦1,000 Paystack Demo Bank deposit** posted to the assessment salary account. The synthetic customer's automatic cycle was already used, so Run Now claimed and split the distinct new receipt.
- Scheduled recovery settled the **₦100 Beneficiary payout** without OTP and resumed the **₦300 Wallet allocation**. Paystack independently verified Test Mode success, with the reference ending in `6ed23f5a`. The **₦600 remainder** stayed in the salary account.
- The database recorded one salary claim, one submission attempt, one signed `transfer.success` event, one balanced pair of ₦100 settlement entries, and zero open holds. Paystack reported a ₦10 merchant fee. The customer fee was zero.
- Vercel showed the confirmed transfer in Beneficiary history and Transactions. Split details and the dashboard chart agreed with the ledger. Reversal and provider-outage evidence came from fault-injection and browser fixtures.
