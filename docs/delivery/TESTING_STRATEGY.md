# Testing strategy

Test through the real customer and admin entry points. Use the same use cases and persistence rules as the application. Link tests to PRD requirements, [financial invariants](../controls/FINANCIAL_INVARIANTS.md), and [security controls](../controls/SECURITY.md).

Use synthetic data and pin time, time zone, and fixtures. Test doubles can exercise deterministic failures. Deployed acceptance uses real sandbox providers.

## Test layers

| Layer | What to verify |
| --- | --- |
| Unit and property | Exact money, rounding, allocation conservation, priority, date clamping, state transitions, DTO fields |
| PostgreSQL integration | Migrations, constraints, balance, holds, immutable journals, rollback, inbox/outbox, and reconciliation |
| API and contract | Identity, eligibility, ownership, OpenAPI, problem types, pagination, statuses, and generated types |
| Browser | Auth and KYC, review and confirmation, dashboard/history, exports, admin pay-in, BFF routing, focus, and account switching |
| Deployed sandbox | Auth email and recovery, regional KYC and liveness, account provision, real deposit, verified payout, notifications, and restart recovery |

Use separate database connections for concurrency tests. Check adapter behavior against redacted provider contracts. Record the date, revision, environment, and masked provider references for deployed checks.

## Money and reliability assertions

### Allocation examples

| Receipt and rules | Expected result |
| --- | --- |
| ₦600,000. One 10% rule, fixed transfers of ₦100,000 and ₦50,000, and ₦200,000 to a Wallet | ₦60,000 for the percentage and ₦190,000 left when all complete with no user-borne fees |
| ₦1,000. A ₦1,200 rule followed by a ₦500 rule | Skip the first and allocate ₦500 |

Put a fixed rule before the 10% rule and check that the percentage still uses ₦600,000. Cover ties, exact funds, sub-kobo rounding, no rules, all skipped, partial success, and eligibility revoked before dispatch.

### Concurrency and recovery

- Race Run Now and the automatic worker for the same source. Expect one receipt/cycle claim.
- Deliver a provider event twice. Expect one posting and at most one payable instruction per allocation.
- Create two current rules for one destination concurrently. Expect one effective rule.
- Restart before dispatch. Then test a timeout after provider acceptance. Expect the original reference and hold to survive. Reconcile before retrying.
- Test duplicate and out-of-order results, late success, definitive failure, and reversal after success.
- Miss a scheduler tick and recover the work. A date tick without qualifying funds creates zero payouts.
- Force a journal, outbox, or status write failure and verify rollback.

### Reconcile the results

```text
Debits = credits per currency
Source funds = posted allocations + open holds + spendable remainder + posted fees
Opening balance + posted movements = closing balance
```

Check exact hold accounting and no overspend. Check statement totals after races. A receipt references a successful transaction.

## Security and accessibility assertions

### Access and privacy

- Cover anonymous, email-unverified, verified email with incomplete KYC, verified KYC, revoked, customer, read-only admin, and pay-in operator states.
- Test function, object, and field authorization at both BFF and API. Reject invalid service identities and cross-origin writes.
- Test expired or changed confirmations, reset-token reuse, session revocation, abuse limits, masking, and safe errors.
- An invalid or out-of-scope callback changes nothing. A duplicate verified callback has one effect.
- Inspect browser requests, bundles, auth callbacks, cache headers, and downloads for private data or credentials. Audit logs correlate events without exposing test identifiers, payout details, or secrets.

### Accessible journeys

- Check main screens and dialogs with automation. Resolve WCAG A/AA findings on the tested routes.
- Check keyboard-only use, a screen-reader flow, visible focus, validation announcements, zoom, contrast, and reflow at 320 CSS px.
- Test camera denial and provider timeout. Check financial review without relying on color, a pointer, or timed reading.
- Use manual testing as part of WCAG evidence.

## Acceptance traceability

| PRD | Minimum evidence |
| --- | --- |
| FR-01–FR-06 | Registration fields and duplicates, expired/repeated verification, onboarding resume, BVN-or-NIN plus required liveness, country config, status mapping, and eligibility denials |
| FR-07–FR-08 | Provisioning and provider references, copy/share, pending state, receipt dedupe, and month-end date behavior |
| FR-09–FR-13 | Wallet targets and activity, archive safeguards, conditional Wallet returns, Beneficiary validation/masking, and linked-rule navigation |
| FR-14–FR-20 | Unique rules, priority and math, activation/pause/archive, shared claim, insufficient funds, and immutable history |
| FR-21–FR-23 | Ledger-backed dashboard and history, failure/reversal, filters, pagination, authorized receipts, and correct CSV/PDF totals |
| FR-24–FR-25 | In-app/email delivery and dedupe, mandatory vs optional preferences, settings, and approval for sensitive updates |
| FR-26–FR-28 | ASVS evidence, financial and reliability checks, and reconciliation |
| FR-29–FR-33 | Admin auth/reset/MFA, audited profile, scoped views, ineligible targets denied, provider-backed pay-in, and its final result |

Keep individual criteria in tests or review notes. Record unsupported conditional features and approved deviations. For release evidence, list exact checks and outcomes as **pass**, **fail**, or **blocked**, with the revision. A test double passing leaves provider capability unverified.
