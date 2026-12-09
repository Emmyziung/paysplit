# Module 5 — Dedicated salary account and ledger receipt

## 1. Requirements and scope

In progress. Module 5 delivers salary account provisioning, deposit verification, customer salary identification and month selection, and an atomic handoff for Module 6. [Delivery plan](../delivery/MODULE_05_SALARY_ACCOUNT_AND_LEDGER.md)

## 2. Provider evidence

### Test Bank

The existing Test Mode deposit was checked through both the original webhook and Paystack Verify Transaction. Both gave a masked payer account number and no stable sender identifier. Both assigned virtual accounts were Test Bank accounts. Use the customer's salary confirmation in this path.

### Titan

Paystack listed Titan as a provider but returned HTTP 400 when the Test Mode key requested a Titan account for a synthetic customer. The account was never assigned, so the inbound approval callback and completed-deposit correlation remain unverified. Test Bank uses customer salary confirmation. [Paystack inbound approval](https://paystack.com/docs/payments/dedicated-virtual-accounts/#inbound-transfer-approval)

## 3. Implementation and checks

### Backend and contract

- The Paystack adapter verifies incoming transfers independently. The protected worker records and retries deposit verification, and scans an overlapping window for missed events. [Provider adapter](../../apps/api/src/infrastructure/payments/paystack-salary.ts) · [Deposit worker](../../apps/api/src/modules/salary/salary-deposits.service.ts)
- The SQL posting function writes two balanced entries. The runtime role reads the ledger and calls the function. The exclusive month assignment creates the instruction for Module 6. A calendar cutoff cannot enqueue work. [Migration](../../apps/api/prisma/migrations/20261209000100_salary_accounts_and_ledger/migration.sql) · [Repository](../../apps/api/src/modules/salary/salary.repository.ts)
- Customer reads use the Next.js server-only DAL. An authenticated customer who still needs to choose a salary month returns to review from protected pages. [API contract](../../packages/contracts/src/salary-account.ts) · [Customer session guard](../../apps/web/lib/server/require-customer.ts)

### Local verification

- Clean PostgreSQL migrations passed. The upgrade from Module 4 retained the fixture customer and historical provider event and produced zero product receipts.
- The focused salary integration tests passed for duplicate posting, the Lagos cutoff, cross-customer access, and ledger immutability. The browser passed the customer workflow and accessibility checks at 320 CSS pixels.
- The workspace build and generated contract check passed using the documented Node 22 fallback. The full PostgreSQL integration suite passed on a serial rerun after concurrent runs timed out or returned intermittent local HTTP errors.

### Hosted verification

- Supabase accepted the additive Module 5 migration over a temporary loopback connection that verified the upstream TLS hostname and certificate. Prisma's direct connection returned a schema engine error. The temporary connection was closed after apply.
- The existing Supabase cron job now checks for due salary work and KYC work using the same Vault credential. The hosted salary API returned 401 without credentials. The hosted salary page redirected signed-out users to sign-in. [Cron deployment SQL](../../scripts/module5-assessment-cron.sql)
- The hosted synthetic Nigerian customer signed in, received an active Test Bank account and saved its salary settings. The Demo Bank deposit and duplicate-delivery checks are in progress. [Design references](../design/MODULE_05_SALARY_ACCOUNT_AND_LEDGER.md)
