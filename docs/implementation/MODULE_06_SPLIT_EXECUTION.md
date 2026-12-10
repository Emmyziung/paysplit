# Module 6 — Automatic splits and Run Now

## 1. Scope

Module 6 implements FR-15 and FR-18–FR-21 for internal Wallet allocations. Its worker consumes Module 5's existing queue, including eligible instructions already waiting at deployment. Run Now uses one distinct, verified salary deposit and asks for a fresh password. Beneficiary payouts follow in Module 7. [Execution policy](../adr/002-ledger-and-execution.md) · [Acceptance criteria](../delivery/FULL_STACK_EXECUTION_PLAN.md#module-6--automatic-splits-and-run-now)

## 2. Financial posting

Execution shares the customer lock with rule updates, salary intake and Wallet archival. Each successful allocation debits salary liability and credits the destination Wallet liability. Original salary postings are preserved. All hosted tests use the owner-designated assessment account. Concurrency and rollback checks use isolated PostgreSQL fixtures.

## 3. Customer flow

- Run Now lists eligible salary deposits by payment date and amount. Preview and confirmation bind the deposit and rule revisions to the signed-in session. Confirmation verifies the current password.
- Reuse the existing customer dialog for Run Now. Split History links back to Wallets and rules through owner-scoped reads. The dashboard uses posted Wallet credits and confirmed payroll in separate cash-flow series. The partition shows the latest run's retained amount.

## 4. Rollout and evidence

- The additive migration applied to a fresh PostgreSQL database with a restricted runtime role and to the assessment sandbox. The original salary journals remained available.
- The clean local API suite passed 80 tests, including exact allocation arithmetic, Wallet archival protection, a Run Now confirmation racing an automatic worker, Run Now replay, and rollback when claimed money has no postings. All eight local Chromium journeys passed.
- GitHub CI caught a missing query schema in the OpenAPI generator's type union. The contract build now passes. Queue tests also scope recovery to their own customer fixtures so concurrent tests cannot take each other's queued work.

### Hosted sandbox acceptance

- The December worker processed the ₦1,000 salary already queued by Module 5. It skipped the ₦10,000 rule, credited ₦500 to the test Wallet, and left ₦500 in the salary account. The Wallet and the automatic split detail showed the posted amount and outcome.
- A separate ₦10,000 Paystack Demo Bank deposit was verified and appeared in Run Now. The customer reviewed the ordered rules, confirmed with their password, and saw a ₦10,000 allocation, one skipped rule, and zero remainder for that deposit.
- A read-only ledger check found ₦10,500 in matched allocation debits and Wallet credits, with a ₦22,500 salary account balance. December retained one completed automatic cycle. The original automatic run and the original next payday were still present after Run Now.
- The hosted dashboard showed the same salary and Wallet totals, a ₦10,000 latest allocation, zero remainder, and one skipped rule.
