# ADR 005 · Destination rules and confirmation

**Status** — Accepted for the assessment sandbox by the project owner on December 8, 2026 through the [approved Module 4 plan](../delivery/MODULE_04_DESTINATIONS_AND_RULES.md).

## Context

Customers can save configuration after email verification. Active rules authorize future financial instructions. Changes to those instructions and to recipient bank details need explicit approval and traceable revisions.

## Decision

- Save fixed amounts in integer kobo and percentages in basis points. Allow one current rule per destination, including drafts and paused rules. Apply priority, creation time, and stable ID in that order.
- Reject a proposed active set above 100% or at 100% with any positive fixed amount. Calculate an edit against the active set with the old rule replaced. Show the percentage and fixed totals together. Actual affordability uses the confirmed receipt under FR-19.
- Save a label-only edit directly. Keep the prior active instruction until the owner confirms the financial amendment. Archival and bank changes preserve approved instructions and recipient revisions. A bank replacement pauses the active rule in the same transaction.
- Bind a five-minute review to the customer, session, action, proposed values, and relevant revisions. Confirm the current password through Supabase Auth for external rule activation, resumption, financial amendment, and recipient bank replacement. Rate-limit attempts and consume the review with the write. A matching retry returns the original result.

## Consequences

Activation and amendments require a fresh eligibility and budget check inside the committing transaction. Posting and payouts remain subject to the later execution checks and [ledger decision](002-ledger-and-execution.md).
