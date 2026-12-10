# PaySplit financial invariants

Apply these rules to web requests, provider callbacks, background jobs, Run Now, and admin test pay-ins. See PRD FR-06–FR-07, FR-11, FR-14–FR-23, FR-27–FR-28, FR-32, and §9.

The [decision register](../adr/README.md) and [ADR 002](../adr/002-ledger-and-execution.md) identify product decisions still under review.

## Amounts and rules

### FIN-01 · Exact amounts

- Store integer minor units and explicit ISO currency. NGN uses kobo.
- Parse decimal input directly to an integer. Reject excess precision, out-of-range values, and mixed currencies.
- Check provider unit conversions. Avoid floating-point money and unchecked conversion to JavaScript `number`. Format at the UI boundary.

### FIN-02 · Deterministic allocations

- A destination has at most one current rule, including draft and paused rules.
- Each rule has one owned, active Wallet or Beneficiary and one allocation method.
- Priorities range from 1 to 10. Break ties by immutable creation time, then stable rule ID.
- Fixed amounts are positive. A percentage always uses the original confirmed receipt.

Proposed percentage precision is 1–10,000 basis points, rounded down to a minor unit:

```text
requestedMinor = originalMinor × basisPoints ÷ 10,000
```

Use integer division. Record a zero result as skipped and create no movement.

### FIN-03 · Full amount or skip

- Check eligible funds after completed allocations, active holds, and authorized user-borne fees.
- Skip an unaffordable rule. Record its requested and available amounts. Evaluate later rules when funding is determinate.
- Hold funds for pending payouts. The proposed policy pauses the next rule until the higher-priority payout resolves.
- Leave the remainder in the salary account. Budget warnings help review. The runtime funds check still applies.

### FIN-04 · Authorized instructions and history

- Snapshot the rules, destinations, policy version, and calculation inputs.
- Apply edits and pauses to future work according to the mandate policy. Recheck current eligibility and destination authorization before an unsubmitted payout.
- Once submitted, keep the original reference and reconcile it even if eligibility changes.
- Preserve history after edits or archival. Protect Wallets with funds or pending activity from silent removal. A Wallet target is informational.

## Salary and execution

### FIN-05 · Confirmed funds only

```text
Expected date → forecast, Awaiting salary and month-choice cutoff
Verified deposit → match account, currency and available funds → post to ledger
  → identify salary → resolve the open cycle using credit time → eligible for a split
```

Clamp days 29–31 to month-end where needed in the configured business time zone. Quarantine ambiguous credits. A preview or admin request cannot create a confirmed receipt.

### FIN-06 · One claim per source and cycle

- Give automatic and manual runs one transactional claim path.
- Enforce uniqueness for the provider payment, the execution claim on each qualifying receipt, and the automatic claim for each customer and cycle. A separate eligible receipt can be used through Run Now without repeating the automatic cycle.
- On Run Now confirmation, recheck the reviewed receipt, rule version, and claimable funds. A competing caller gets the winning reference or a safe conflict.
- Resume the original execution. Under the proposed policy, remainders and funds released by failed rules do not start another run.

### FIN-07 · Replay-safe operations

- Persist a unique operation key and a stable provider reference per payout instruction.
- Bind request idempotency to the actor, operation, and normalized payload.
- Commit the allocation, hold, and dispatch intent together. Coordinate competing writes through consistent isolation or locking and database constraints.
- Submit externally only after commit. An aborted intent transaction cannot cause a payout.

### FIN-08 · Pending funds stay reserved

- Exclude pending, in-flight, and unknown payouts from spendable funds and successful allocations.
- Preserve holds through timeouts, duplicate delivery, and expired worker leases.
- Query the original reference before retrying. Retry only when the provider’s documented semantics prevent a second payout.
- On definitive failure, release the hold with the status change. On confirmed success, consume the hold and post once. Never resend a confirmed success as a new instruction.

## Ledger and reconciliation

### FIN-09 · Balanced, append-only journals

- Each posted movement has an immutable reference and at least two entries of the same currency.
- Debits equal credits. Commit the journal, entries, and state change together. Enforce balance and immutability at the database posting boundary.
- Derive balances from postings or a rebuildable projection maintained in the same transaction.
- Subtract each open hold once. Customer spending cannot make the spendable balance negative.

Illustrative sandbox accounts with credit-normal customer liabilities. Production account mapping requires partner and accounting approval.

| Movement | Debit | Credit |
| --- | --- | --- |
| Confirmed available salary | Provider cash or clearing asset | Salary liability |
| Successful Wallet allocation | Salary liability | Wallet liability |
| Confirmed Beneficiary payout | Salary liability | Provider cash or payout clearing asset |
| Supported Wallet return | Wallet liability | Salary liability |

This example uses a separate hold record. Success consumes it and posts the movement atomically. Failed or skipped rules record outcomes without payout postings. A hold-account journal must preserve the same availability and history.

### FIN-10 · Corrections and provider authority

- Post refunds, returns, and reversals as linked compensating entries. Preserve the original.
- Ignore stale events that would move a final success back to pending or failure. Process a verified reversal as its own transition.
- If a provider debit arrives after funds are spent, record the exception, restrict affected spending as appropriate, and use the approved accounting treatment.
- Review the accounting policy for fees, chargebacks, and negative positions.

### FIN-11 · Consistent read models

- Use the same ledger and transaction references in history, execution details, dashboard, receipts, and statements.
- Show confirmed salary, allocations, held payouts, and available remainder separately.
- Exclude internal transfers from new salary totals. Pending and failed attempts can appear in history without a successful receipt.

```text
Opening balance + signed posted movements = closing balance
```

Compare the same statement period and currency.

### FIN-12 · Reconciliation

- Match internal and provider records by environment, reference, account, currency, amount, and status.
- Reconcile pending instructions, missing or out-of-order events, and funded or settled balances where the rail exposes them.
- Quarantine mismatches. Preserve instructions and record authorized compensating actions.
- Deduplicate notifications by event, recipient, channel, and template or event type.

## Execution status

| State | Meaning |
| --- | --- |
| Pending | A relevant result is unresolved |
| Successful | All applicable rules succeeded |
| Partially completed | At least one succeeded and another failed or was skipped |
| Failed | No allocation succeeded and the attempt could not complete |

Use the approved pay-cycle policy for runs with no active rules. A job completing or a provider accepting a request is insufficient evidence of financial success.
