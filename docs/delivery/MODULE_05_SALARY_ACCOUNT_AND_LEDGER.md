# Module 5 — Dedicated salary account and ledger receipt

## 1. Scope and acceptance

Implement FR-07 and FR-08, the receipt and cycle handoff for FR-18 and FR-28, and the ledger read for the salary portion of FR-21. An eligible user obtains a Paystack Test Bank account. One genuine verified incoming transfer produces one balanced posting and at most one instruction after salary and month are resolved. Module 6 executes the instruction and Module 8 initiates admin pay-ins. [Execution plan](FULL_STACK_EXECUTION_PLAN.md#module-5--dedicated-salary-account-and-ledger-receipt)

## 2. Customer decisions

- Save usual take-home pay and an editable expected day from 1 to 31. Clamp to month-end in Africa/Lagos. Forecasts and late notices never advance money.
- Verify deposits independently against the assigned account. Record verified transfers even if the customer declines salary classification. An exact amount match prompts the customer to confirm salary. Changed amounts can be reviewed from the deposit list. Only verified, classified salary may generate an instruction.
- Use the provider's actual payment month. Before that month's expected day, offer the previous month if it is still awaiting salary. Keep the decision visible on signed-in customer pages. The previous-month option closes at Lagos midnight on the expected day. Closing the prompt requires explicit confirmation of the arrival month. Payday and dismissal without confirmation produce zero instructions.
- Selecting the previous month leaves the arrival month's opportunity open. Selecting the arrival month closes the unresolved previous month as No split this month. With no payday use the arrival month. A second deposit in an already assigned month adds to the balance without another instruction.
- Use Test Bank and customer confirmation as the assessment path. Test Titan's payer details and reliable correlation to completed deposits separately. Enable recognition only when verified provider evidence distinguishes repeat payments from payments by different senders. The expected amount alone never identifies the sender. [Module 1 evidence](../implementation/MODULE_01_SANDBOX.md#12-paystack-payments)

## 3. Implementation and verification

- Add the customer salary-account contract, backend provider adapter, durable deposit inbox, ledger, cycle decisions, and retry processing through the existing protected cron.
- Add the salary page, settings, review flow, and dashboard read through Next.js Server Components, the server-only DAL, and authenticated Server Actions.
- Check clean and upgrade migrations, database permissions and immutable double-entry postings, duplicate and concurrent delivery, review races and rollback, Lagos cutoff and calendaring, protected browser journeys and accessibility, and a deployed Demo Bank deposit with a second distinct credit. Record real provider evidence and keep the module open until the deployed gate passes.
