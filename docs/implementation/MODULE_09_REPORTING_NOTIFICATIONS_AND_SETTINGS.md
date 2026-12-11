# Module 9 — Reporting, notifications, and settings

## 1. Goal

Give customers a single record of their money, a notification inbox, and control over supported account settings. The work extends the transaction and ledger reads from Modules 6 and 7. [Delivery plan and Figma frames](../delivery/MODULE_09_REPORTING_NOTIFICATIONS_AND_SETTINGS.md) · [Transaction implementation](MODULE_06_DASHBOARD_AND_TRANSACTIONS.md)

## 2. Reporting

The shared transactions API remains the source for dashboard activity, destination history, and transaction details. Statement periods follow Lagos calendar dates and select posted salary-account movements. The [reporting and closure decision](../adr/007-customer-reporting-and-closure.md) records the financial and access boundaries.

- Search matches descriptions and references with status, type, destination, and date filters. The existing time-and-ID cursor keeps filtered pages stable. History uses the Paystack payment timestamp. Statements use posting timestamps and one repeatable-read database snapshot for opening balance, posted entries, and closing balance. Pending holds remain in the existing available-balance calculation. [Transaction query](../../apps/api/src/modules/transactions/transactions.service.ts)
- Transactions and Dashboard open the shared statement picker. A posted transaction offers a tagged PDF receipt and can share the downloaded file. The Settings export requires the current password and projects only the owner's allowlisted account data. Express verifies the actor, throttles exports, and audits results. Next.js checks authentication and origin where required and relays private attachments. [Download endpoints](../../apps/api/src/modules/transactions/transactions.routes.ts) · [Next.js download layer](../../apps/web/lib/server/customer-download.ts)
- Retrieved the Transactions and receipt screens through the official Figma MCP. The downloaded references are ignored local design files. [Transactions frame](https://www.figma.com/design/Shl1r0BABU4ltwpZzJ2bsR/PaySplit--Copy-?node-id=6049-27749) · [Receipt modal](https://www.figma.com/design/Shl1r0BABU4ltwpZzJ2bsR/PaySplit--Copy-?node-id=6517-13016)

### Reporting verification

- Passed lint, OpenAPI generation and validation, API type checking, the production web build, 52 API unit checks, and 17 contract checks. Used the documented Node 22 fallback because Node 24 cannot launch on this Mac. For local browser verification used the Next.js webpack build and an isolated PostgreSQL 17 instance with the restricted runtime role.
- Passed 22 focused PostgreSQL cases. The delayed-deposit fixture initially had stale verification. Moving fixture setup to just before the Lagos cutoff let the test demonstrate that the deposit remains in January history and enters February's statement. Settlement and reversal both appear in the ledger-backed statement and a pending payout has no receipt. [Integration checks](../../apps/api/src/modules/split-execution/split-execution.integration.test.ts)
- Both salary-account browser journeys passed, including filtered search, receipt authorization, CSV and tagged PDF downloads, and cross-origin and incorrect-password rejection for the personal-data export. The initial browser run found that the export response can use an unquoted filename. The download controls now handle both header forms. [Browser checks](../../apps/web/test/salary-account.spec.ts)

## 3. Open work

Continue with the notification events, delivery worker, inbox and header, profile popover, and account closure. Hosted evidence and PDF reading-order verification remain release checks.
