# Module 6 — Automatic splits and Run Now

## 1. Scope

Module 6 implements FR-15 and FR-18–FR-21 for internal Wallet allocations. Its worker consumes Module 5's existing queue, including eligible instructions already waiting at deployment. Run Now uses one distinct, verified salary deposit and asks for a fresh password. Beneficiary payouts follow in Module 7. [Execution policy](../adr/002-ledger-and-execution.md) · [Acceptance criteria](../delivery/FULL_STACK_EXECUTION_PLAN.md#module-6--automatic-splits-and-run-now)

## 2. Financial posting

Execution shares the customer lock with rule updates, salary intake and Wallet archival. Each successful allocation debits salary liability and credits the destination Wallet liability. Original salary postings are preserved. All hosted tests use the owner-designated assessment account. Concurrency and rollback checks use isolated PostgreSQL fixtures.

## 3. Customer flow

- Run Now lists eligible salary deposits by payment date and amount. Preview and confirmation bind the deposit and rule revisions to the signed-in session. Confirmation verifies the current password.
- Reuse the existing customer dialog for Run Now. Split History links back to Wallets and rules through owner-scoped reads. The dashboard uses posted Wallet credits and confirmed payroll in separate cash-flow series. The partition shows the latest run's retained amount.
- The first assessment deposit is ₦1,000. Its primary rule requests ₦10,000 and an additional test Wallet rule requests ₦500. The verified worker result must skip the former and post the latter.

## 4. Rollout and evidence

- The additive migration applied to a fresh PostgreSQL database with a restricted runtime role and to the assessment sandbox. The original salary journals remained available.
- The clean local API suite passed 80 tests, including exact allocation arithmetic, Wallet archival protection, a stale Run Now confirmation racing an automatic worker, Run Now replay, and rollback when claimed money has no postings.
