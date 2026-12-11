# ADR 007 · Customer reporting and account closure

**Status** · Accepted for the assessment by the project owner on December 11, 2026.

## Context

FR-22 and FR-23 require transaction history, receipts, and account statements. FR-25 requires supported settings and an account closure policy. A deposit can be paid in one Lagos month and posted in the next. Paystack documents virtual-account unassignment and the effect on future Demo Bank deposits still needs evidence.

## Decision

- Use Paystack payment time for deposit history. Keep verification and credit times for audit. Use ledger posting time for the dedicated salary account statement. Include each original posting and any compensating reversal in its respective period, and compute the opening and closing ledger balances in the same snapshot.
- Require an owner session for every receipt, statement, and data export. Use authenticated Next.js download routes, server-owned field allowlists, bounded requests, private responses, and audited download attempts. Require the current password for personal-data export. Share receipts as downloaded PDFs.
- Let a customer close their own account after confirming their password when balances are zero and money and provisioning work are settled. Keep financial and audit records and revoke active sessions. Enable closure of assigned salary accounts only after verified provider unassignment and proof that their old numbers reject deposits. Keep uncertain closure work available for reconciliation.

## Consequences

Statement totals can be reconciled independently of holds and the date shown in transaction history. A customer with funds sees the reason that closure is blocked. General withdrawals and Wallet returns remain documented assessment gaps. [Module 9 delivery plan](../delivery/MODULE_09_REPORTING_NOTIFICATIONS_AND_SETTINGS.md)
