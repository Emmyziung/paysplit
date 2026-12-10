# ADR 002 · Transactional ledger and salary execution

**Status:** Proposed for foundation approval · **Date:** 2026-12-06

## Context

Provider events can arrive late, twice, or out of order. Manual and automatic splits may compete for the same funds. FR-18, FR-19, and FR-28 define the invariants. Detailed cycle and timing policies remain open.

## Decision

- Post balanced double-entry journals. Keep unique operation references and durable payout holds.
- Commit each financial state change and its work intent together. Call the provider after commit.
- Give automatic and manual runs one atomic source claim. Use account-scoped concurrency controls and database uniqueness.
- Preserve an uncertain payout’s reference and reconcile the outcome before retrying.

See the [financial invariants](../controls/FINANCIAL_INVARIANTS.md) and [PostgreSQL transaction isolation](https://www.postgresql.org/docs/current/transaction-iso.html).

### Salary intake and execution policy

**Receipt and cycle**

- Record verified credits independently of salary classification. Confirm the first payroll source with the customer. Match future payer identity and expected amount separately. A confirmed change in pay updates the saved amount and qualifies that receipt.
- Use the ledger credit timestamp in Africa/Lagos for cycle eligibility. Keep the original provider payment and PaySplit verification timestamps. The previous month is available only when salary was genuinely awaited and the choice remains within the cutoff. A closed cycle cannot trigger an automatic split.
- Reserve one automatic instruction per customer and cycle. Additional salary receipts leave the next month's slot open. [Module 5 corrections](../delivery/MODULE_05_SALARY_ACCOUNT_AND_LEDGER.md#2-salary-identification-and-cycle-corrections)

**Run Now. Module 6**

- Let the customer preview and confirm a run on a distinct, eligible, unallocated salary receipt. This includes a second receipt in a cycle whose automatic split already ran. Record the manual run separately and preserve the automatic cycle record.
- Automatic execution and Run Now share the same receipt claim. If no rule can run, show that outcome and leave the receipt unclaimed. Exclude attempted runs, pooled funds, prior remainders, and Wallet returns. Module 7 adds external Beneficiary payouts.

**Rule decisions**

- Break ties in immutable creation order. Use integer basis points and round down.
- Pause lower-priority work until an uncertain payout resolves. Continue after a definitive failure or an insufficient-funds skip. Record each result.
- Confirm the fee bearer, amount, limits, and settlement/reversal mapping before enabling those paths.

**Beneficiary payouts. Module 7**

- Claim each salary receipt once. Keep the ordered mandate snapshot immutable. Recover through a stable Paystack reference and retain the hold through uncertainty. Allow at most one resubmission under that reference after a confirmed absent lookup. Use the existing restricted cron to resume the split.
- Post the confirmed principal against the salary liability and Paystack clearing. Release a definitive failure without a posting. Record a verified refund as a linked compensating journal. Restore salary availability without reopening a finished split.
- Use the published Zenith Test Mode recipient and the documented NGN amount limits. Merchant fees are separate from customer principal. The assessment charges the customer zero fees.

## Alternatives and consequences

| Alternative | Trade-off |
| --- | --- |
| Store balances only | Loses movement history required by FR-27 |
| Use provider-only accounting | Cannot represent internal Wallet allocations and mandates |
| Post holds to separate journal accounts | Valid with more accounts and explicit transitions |
| Let Run Now use pooled remainders | Requires a per-source consumption policy and approval |
| Process lower rules during uncertainty | Faster runs. Needs a policy for funds released later. |

Serial evaluation makes funding decisions deterministic and can leave a run pending longer.

### Assessment recovery policy

Check the current lease and event version before applying provider evidence. A recorded success or reversal signal requires reconciliation before releasing principal. A verified conflict after release blocks further spending until owner review. Retain the one-day settlement check and signed reversal callbacks. A missed later reversal requires owner reconciliation.
