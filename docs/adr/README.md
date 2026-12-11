# Architecture decision records

The Next.js BFF, real sandbox integrations, and accurate money processing are established requirements. Proposed policies need review. Record the approver and date when accepting an ADR. Link superseded records to their replacement.

| Record | Covers |
| --- | --- |
| [ADR 001](001-server-first-bff.md) | Server-first BFF and dedicated API |
| [ADR 002](002-ledger-and-execution.md) | Ledger, allocation, receipt and cycle claims |
| [ADR 003](003-sandbox-provider-boundaries.md) | Provider adapters and sandbox evidence |
| [ADR 004](004-customer-account-access.md) | Customer password policy, sessions, and sandbox MFA exception |
| [ADR 005](005-destination-rules-and-confirmation.md) | Destination rules, budgets, and password confirmation |
| [ADR 006](006-admin-access.md) | Assessment administrator identities, sessions, and MFA |
| [ADR 007](007-customer-reporting-and-closure.md) | Customer reporting, private downloads, and account closure |

## PRD gaps and review decisions

### Salary and splits

- **Funding** — Use dedicated collection accounts. The full-stack brief excludes external bank debits. Confirmed available salary triggers splits. Expected dates are forecasts. Jobs handle reminders, recovery, and reconciliation.
- **Receipt and cycle** — The Module 5 corrections define payer recognition, changed salary confirmation, and eligibility based on ledger credit time. Production provider validation remains open. [Module 5 corrections](../delivery/MODULE_05_SALARY_ACCOUNT_AND_LEDGER.md#2-salary-identification-and-cycle-corrections)
- **Run Now** — Module 6 supports a distinct eligible, unallocated receipt even when its month has already used its automatic split. FR-18 and FR-28 still require a shared receipt claim. [ADR 002](002-ledger-and-execution.md#salary-intake-and-execution-policy)
- **Allocation details** — FR-15 sets the earlier-created tie-breaker. Confirm a stable fallback, rounding, and behavior while a higher-priority payout is pending. Keep the runtime funds ceiling and skip unaffordable rules under FR-19.

### Providers and access

- **Markets** — Cover Nigeria and provider-supported international KYC. Verify BVN/NIN, challenges, liveness, and local identity fields. Confirm payment support separately for each market.
- **Admin pay-in** — Use one pending request per assessment salary account and match the verified Demo Bank transfer automatically through the normal salary receipt flow. Verify the linked result in the deployed admin dashboard. [ADR 003](003-sandbox-provider-boundaries.md#admin-pay-in-fr-32)
- **Wallet returns** — FR-11 is conditional on provider and operating model. Confirm fees, limits, settlement, authorization, and accounting for refunds/reversals.
- **Auth assurance** — The owner approved a customer MFA exception for the assessment sandbox. Verify recovery and server-only customer sessions in Module 2. Admin MFA is required in Module 8. [ADR 004](004-customer-account-access.md)

### Delivery and live release

- **Reporting and privacy** — Confirm statement ranges, fields, cutoff, PDF format, sharing, and retention. In-app and email are required. Confirm optional preferences and event coverage against FR-24 and shared scope §6.
- **Design fidelity** — Defer Figma review to the relevant frontend work. Verify screen parity with the [Figma integration guidelines](../engineering/ENGINEERING_STANDARDS.md#figma-integration).
- **Assessment scope** — Verify free credentials, limits, and recovery. Review any deviation against the full-stack brief and must-haves.
- **Production** — Review operating model, regulation, and accounting independently of sandbox delivery.
