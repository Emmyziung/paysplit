# PaySplit codebase guide

This guide describes how the deployed application is organized. Use the [README](../../README.md) for setup and the [tool-choice writeup](../../TOOL_CHOICES.md) for the technology rationale. [Demo video folder](https://drive.google.com/drive/folders/1Bxm6hiqda0cMfGieBj8zhlAhmli2DUDM?usp=sharing)

## Web and API

The Next.js application serves the customer and administrator interfaces. Its server-only data access layer sends requests to Express. Express enforces session, role, ownership, and eligibility checks. The shared Zod contracts define request and response shapes and generate the OpenAPI document. [Web application](../../apps/web/app) · [Data access layer](../../apps/web/lib/server) · [API entry point](../../apps/api/src/app.ts) · [OpenAPI](../../packages/contracts/openapi.json)

## Salary, splits, and payouts

Paystack Test Mode receives simulated funds. Signed callbacks queue a provider readback before a receipt is posted. The salary account ledger records amounts in integer minor units. A confirmed salary can fund Wallet allocations and Beneficiary payouts through the split engine. A Beneficiary payout places a hold until reconciliation verifies the provider outcome. The administrator and customer views read the same transaction records. [Salary records](../../apps/api/src/modules/salary/salary.repository.ts) · [Split execution](../../apps/api/src/modules/split-execution/split-execution.service.ts) · [Payout reconciliation](../../apps/api/src/modules/payouts/payout-worker.ts) · [Admin routes](../../apps/api/src/modules/admin/admin.routes.ts)

## Reporting and account settings

The transaction feed uses the provider payment time for salary history. Statements use ledger posting time and reconcile opening and closing balances. Receipts and statements are available through private download routes. The personal-data export requires password confirmation. [Transaction service](../../apps/api/src/modules/transactions/transactions.service.ts) · [Download routes](../../apps/api/src/modules/transactions/transactions.routes.ts)

The same inbox data drives the header bell and the latest three notices on the dashboard. The scheduled worker sends Brevo email with a stable delivery key. Account closure checks balances and unresolved activity before revoking access while retaining financial records. [Notification service](../../apps/api/src/modules/notifications/notifications.service.ts) · [Email delivery](../../apps/api/src/modules/notifications/email-worker.ts) · [Account closure](../../apps/api/src/modules/customer-settings/closure-worker.ts)

## Interface follow-up

See the [implementation record for loading, error states, and detail dialogs](UI_LOADING_ERRORS_AND_DETAILS.md).

## Sandbox evidence and scope

A hosted walkthrough exercised email verification, Didit KYC, a Paystack Test Mode pay-in, an automatic Wallet allocation, and a Beneficiary payout. The customer and administrator views agreed with the provider and ledger records. The notification test confirmed one Brevo delivery and duplicate suppression. [Automated checks](https://github.com/Emmyziung/paysplit/actions/runs/48739479372)

The assessment uses simulated funds. General withdrawals and Wallet-to-salary returns are outside the supported sandbox flows.
