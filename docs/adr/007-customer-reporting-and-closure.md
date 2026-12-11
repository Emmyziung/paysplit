# ADR 007 · Customer reporting and account closure

**Status** · Accepted for the assessment by the project owner on December 11, 2026.

## Context

FR-22 and FR-23 require transaction history, receipts, and account statements. FR-25 requires supported settings and an account closure policy. A deposit can be paid in one Lagos month and posted in the next. A disposable Paystack Test Bank number resolved in Demo Bank before unassignment. After Paystack readback returned `assigned: false`, Demo Bank rejected the old number at name enquiry.

## Decision

- Use Paystack payment time for deposit history. Keep verification and credit times for audit. Use ledger posting time for the dedicated salary account statement. Include each original posting and any compensating reversal in its respective period, and compute the opening and closing ledger balances in the same snapshot.
- Require an owner session for every receipt, statement, and data export. Use authenticated Next.js download routes, server-owned field allowlists, bounded requests, private responses, and audited download attempts. Require the current password for personal-data export. Share receipts as downloaded PDFs.
- Let a customer close their own account after confirming their password when balances are zero and money and provisioning work are settled. Keep financial and audit records and revoke active sessions. Fence new money instructions for assigned accounts during closure. After verifying provider unassignment, allow five minutes for delayed deposit discovery, then read back the provider's customer transactions and check local balances and pending work again.
- Keep the account accessible when final checks need review. A provider-confirmed late credit or payout reversal is posted to the original ledger and reopens access for a fresh sign-in if closure had already finished. Previously revoked sessions remain invalid. The financial fence stays in place while funds need review. [Paystack unassignment API](https://paystack.com/docs/api/dedicated-virtual-account/#deactivate-dedicated-account)

## Consequences

Statement totals can be reconciled independently of holds and the date shown in transaction history. A customer with funds sees the reason that closure is blocked. General withdrawals and Wallet returns remain documented assessment gaps. [Module 9 delivery plan](../delivery/MODULE_09_REPORTING_NOTIFICATIONS_AND_SETTINGS.md)
