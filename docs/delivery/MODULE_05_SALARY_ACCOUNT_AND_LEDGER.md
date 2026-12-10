# Module 5 — Dedicated salary account and ledger receipt

## 1. Scope and acceptance

Implement FR-07 and FR-08, the receipt and cycle handoff for FR-18 and FR-28, and the ledger read for the salary portion of FR-21. An eligible user obtains a Paystack Test Bank account. One genuine verified incoming transfer produces one balanced posting and at most one instruction after salary and month are resolved. Module 6 executes the instruction and Module 8 initiates admin pay-ins. [Execution plan](FULL_STACK_EXECUTION_PLAN.md#module-5--dedicated-salary-account-and-ledger-receipt)

## 2. Salary identification and cycle corrections

### Payroll identification

- Verify and credit genuine test deposits once before classifying them. In the assessment sandbox, the Test Mode adapter supplies a fixed synthetic Demo Bank bank code and account string after successful deposit verification. A masked sender value is not evidence of identity. Document Paystack-Titan for future production only. Its Inbound Transfer Approval payload documents a payer bank name, bank code, and full account number. A live integration would need to correlate those details to the completed payment. [Paystack provider documentation](https://paystack.com/docs/payments/dedicated-virtual-accounts/#inbound-transfer-approval)
- Use one mode-agnostic matcher. Compute a server-side HMAC-SHA256 over the bank code and account number as strings, preserving leading zeros. Keep the expected amount separate and compare it exactly in kobo. Scope saved payer identities to the customer and environment.
- With no saved payer, let the customer identify their first salary if expected pay is unset. If expected pay is set, prompt only on an exact match. Confirming saves the payer identity and qualifies the deposit. If usual pay is unset, the confirmation also saves the received amount as usual pay. With a saved payer, a match on payer and amount qualifies automatically. A matching payer with a changed amount prompts for confirmation and updates expected pay and classifies that receipt together when confirmed. Other deposits are recorded without a salary prompt or automatic split. Allow clearing the saved payer and repeating setup while preserving prior receipts and split history.

### Receipt times and month selection

- Preserve Paystack's `paid_at` for transaction history, record `verified_at` for provider verification, and use the ledger posting time `credited_at` to determine applicable salary cycles in Africa/Lagos. Late verification cannot reopen a closed cycle. Preserve original timestamps on existing records.
- Save an editable expected day from 1 to 31 and clamp shorter months to month-end. Use it for the forecast, Awaiting salary, and the previous-month cutoff. Early salary can qualify immediately when the applicable cycle is open. With no saved payday, use the credited month.
- Offer the previous month only if PaySplit had an active salary account and an expected payday for that customer in that month and salary actually became overdue. Check both the credited date and the decision deadline. The previous-month option closes at midnight in Lagos on the current expected payday. An existing unresolved review still requires an explicit current-month choice. Leaving the app or reaching payday creates no work. Choosing the current month closes the unresolved prior month as No split this month.
- Queue at most one automatic split for each customer and cycle. A second distinct salary in a used cycle remains credited without booking next month's cycle. Module 6 owns Run Now for eligible unallocated funds. Module 9 owns salary notices. [Execution plan](FULL_STACK_EXECUTION_PLAN.md#module-6--automatic-splits-and-run-now)

## 3. Implementation and verification

- Add the customer salary-account contract, backend provider adapter, durable deposit inbox, ledger, cycle decisions, and retry processing through the existing protected cron.
- Add the salary page, settings, review flow, and dashboard read through Next.js Server Components, the server-only DAL, and authenticated Server Actions.
- Check clean and upgrade migrations, database permissions and immutable double-entry postings, duplicate and concurrent delivery, review races and rollback, Lagos cutoff and calendaring, protected browser journeys and accessibility, and a deployed Demo Bank deposit with a second distinct credit. For the corrections, verify the first-salary paths, exact matches, confirmed raises, payer reset, ignored deposits, timestamp preservation, prior-month eligibility, and a late credit against closed cycles. Record real Test Mode evidence before closing the corrections.
