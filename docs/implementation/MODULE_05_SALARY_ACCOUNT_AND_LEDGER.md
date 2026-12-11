# Module 5 — Dedicated salary account and ledger receipt

## 1. Requirements and scope

The original delivery was completed and verified on December 9, 2026. The salary identification and credit-time correction was deployed and verified on December 10, 2026. [Correction scope](../delivery/MODULE_05_SALARY_ACCOUNT_AND_LEDGER.md#2-salary-identification-and-cycle-corrections) Module 5 delivers salary account provisioning, deposit verification, customer salary identification and month selection, and an atomic handoff for Module 6. [Delivery plan](../delivery/MODULE_05_SALARY_ACCOUNT_AND_LEDGER.md)

## 2. Provider evidence

### Test Bank

The existing Test Mode deposit was checked through both the original webhook and Paystack Verify Transaction. Both gave a masked payer account number and no stable sender identifier. Both assigned virtual accounts were Test Bank accounts. The original Module 5 release used customer confirmation for each salary deposit.

### Titan

Paystack listed Titan as a provider but returned HTTP 400 when the Test Mode key requested a Titan account for a synthetic customer. The account was never assigned, so the inbound approval callback and completed-deposit correlation remain unverified. The correction keeps the assessment in Test Mode and uses the fixed Demo Bank identity described below. [Paystack inbound approval](https://paystack.com/docs/payments/dedicated-virtual-accounts/#inbound-transfer-approval)

## 3. Implementation and checks

### Backend and contract

- The Paystack adapter verifies incoming transfers independently. The protected worker records and retries deposit verification, and scans an overlapping window for missed events. [Provider adapter](../../apps/api/src/infrastructure/payments/paystack-salary.ts) · [Deposit worker](../../apps/api/src/modules/salary/salary-deposits.service.ts)
- The SQL posting function writes two balanced entries. The runtime role reads the ledger and calls the function. The exclusive month assignment creates the instruction for Module 6. A calendar cutoff cannot enqueue work. [Migration](../../apps/api/prisma/migrations/20261209000100_salary_accounts_and_ledger/migration.sql) · [Repository](../../apps/api/src/modules/salary/salary.repository.ts)
- Customer reads use the Next.js server-only DAL. An authenticated customer who still needs to choose a salary month returns to review from protected pages. [API contract](../../packages/contracts/src/salary-account.ts) · [Customer session guard](../../apps/web/lib/server/require-customer.ts)

### Local verification

- Clean PostgreSQL migrations passed. The upgrade from Module 4 retained the fixture customer and historical provider event and produced zero product receipts.
- The serial PostgreSQL suite passed 26 checks, including provisioning recovery, duplicate posting, missed-callback recovery across worker instances, the Lagos cutoff, two separate months paid in February, cross-customer access, and ledger immutability. The browser passed salary confirmation, the persistent month review, keyboard copy, sharing and clipboard fallbacks, and accessibility at 320 CSS pixels.
- The workspace build and generated contract check passed using the documented Node 22 fallback. Earlier concurrent runs timed out or returned intermittent local HTTP errors. The serial rerun passed.

### Hosted verification

- Supabase accepted the additive Module 5 migration over a temporary loopback connection that verified the upstream TLS hostname and certificate. Prisma's direct connection returned a schema engine error. The temporary connection was closed after apply.
- The existing Supabase cron job now checks for due salary work and KYC work using the same Vault credential. The hosted salary API returned 401 without credentials. The hosted salary page redirected signed-out users to sign-in. [Cron deployment SQL](../../scripts/module5-assessment-cron.sql)
- On December 9, 2026, revision `df3d4ac` provisioned a Test Bank account for a previously approved synthetic Nigerian customer. Vercel showed the account details and saved the expected payday and amount. [Design references](../design/MODULE_05_SALARY_ACCOUNT_AND_LEDGER.md)
- The first genuine Demo Bank transfer, reference ending in `xgektqs`, increased the confirmed balance by 100,000 kobo with no instruction before salary confirmation. Confirming it in Vercel queued one instruction. Paystack recorded the genuine webhook delivery as HTTP 200.
- Paystack returned HTTP 400 from its resend endpoint. The assessment worker independently reverified the same test transaction after requeueing its existing verification item. The receipt count, journal count, balance, and queued instruction count stayed at one receipt, one journal, 100,000 kobo, and one instruction.
- A second genuine transfer, reference ending in `xgeoumu`, added its own receipt and journal. The deployed user confirmed it as salary in the same month. The final assessment query showed two receipts and two journals, 200,000 kobo each in debits and credits, one split instruction, and zero ledger credits for another customer.

## 4. Salary payer and credit-time correction

The correction was deployed at revision `c6e0e2e`. The Test Mode adapter supplies a fixed Demo Bank identity after verification. A customer-scoped HMAC uses the same matcher for any future verified payer source. Amount matching uses kobo separately. The first payment confirmed with no expected amount saves that amount as usual pay after the customer explicitly chooses to save it.

The additive migration preserves the original payment timestamps and cycle records. It uses the existing journal posting time as the historical credit time and leaves unavailable historical verification times empty. Payday history begins with the last recorded preference save, so missing evidence of a previous payday does not create an overlap. [Correction migration](../../apps/api/prisma/migrations/20261210000100_salary_payer_and_credit_time/migration.sql)

Local checks passed for the clean migration, upgrade, builds, API contract generation, 31 PostgreSQL integration tests, and the salary browser journey. Tests cover recognizing repeat payroll, rejecting unrelated amounts and payers, confirming a change in pay, clearing a saved employer, historical payment dates, and preserving closed cycles after a payday edit or long delay.


### Deployed correction evidence

- The assessment migration preserved the two previous salary journals and their queued instruction. Their credit times match the original posted journal times. The old verification timestamps remain unknown.
- A previously approved synthetic Nigerian customer received a genuine ₦1,000 Demo Bank deposit ending in `xgvqot9`. Customer confirmation saved Demo Bank as the payer and queued one split.
- A second ₦1,000 deposit ending in `xgvsdie` qualified automatically. A third deposit for ₦1,200 ending in `xgvthw7` prompted for changed pay. Confirming it updated the saved usual pay to ₦1,200.
- Clearing the employer left three salary receipts and one queued instruction. Ledger debits and credits each totalled 320,000 kobo. Each new receipt preserved Paystack payment time, verification time, and credit time in order. The journal posting time matched its credit time.

## 5. Dashboard and profile follow-up

### Dashboard and Profile & Settings

- The dashboard has the four summary cards, two chart panels, and desktop activity and wallet previews from the supplied designs. It links to the customer's salary account details, salary settings, split rules, and wallets. The mobile carousel overlaps the header and puts Salary Partition first.
- The salary account route opens Profile & Settings. Personal details are read-only, with a separate phone dialog. The Security panel opens a password-change dialog that verifies the old password and rotates the session. Notifications has an empty panel.
- The salary income form stores the optional employer display name in its own nullable column. It never uses that name to identify salary. Deleting the employer clears the name and payer identity together, while retaining the configured amount, payday, and past receipts. The KYC lock uses existing verification history and requires no migration.
- Confirmed deposits feed the profile and dashboard activity. The cash flow and partition panels use the empty split state until execution produces the relevant ledger records. [Design references](../design/MODULE_05_SALARY_ACCOUNT_AND_LEDGER.md#dashboard-and-profile-follow-up) · [Data migration](../../apps/api/prisma/migrations/20261210000200_salary_employer_name/migration.sql)

### Mandatory salary review

- The authenticated page guard opens the shared customer dialog for a pending first salary, changed pay, or month selection. An unresolved month decision takes precedence. The API finds pending classification independently of receipt pagination and suppresses requests that no longer match the current employer and amount.
- Closing the month prompt requires explicit confirmation of the current-credit-month option. Review still uses server-side eligibility, receipt ownership, and cycle rules. [Review UI](../../apps/web/app/(customer)/salary-account/review/page.tsx) · [Salary repository](../../apps/api/src/modules/salary/salary.repository.ts)

### Verification

- Lint, the API and web builds, generated contracts, 75 API tests, 14 contract tests, and all 8 Chromium journeys passed. The browser exercises the permanent onboarding redirect, salary review from other customer pages, saved employer details, salary changes, phone and password edits, and the carousel and panel order at mobile and desktop sizes.
- PostgreSQL accepted the employer migration on the existing test database and assessment sandbox. A fresh PostgreSQL database applied all eight migrations and the restricted runtime role could read the new field.
- Compared the rendered desktop empty state, funded dashboard with three wallets, desktop profile, and mobile stack with the supplied Figma screenshots. [Empty dashboard](../design/.references/module-05-dashboard-empty-browser.png) · [Funded dashboard](../design/.references/module-05-dashboard-populated-browser.png) · [Profile & Settings](../design/.references/module-05-profile-settings-browser.png) · [Mobile dashboard](../design/.references/module-05-dashboard-mobile-browser.png) · [Salary dialog](../design/.references/module-05-salary-review-browser.png)
- After deployment at `041d0be`, the hosted approved Nigerian test customer reached the mobile dashboard, redirected from the old onboarding edit URL, and opened Profile & Settings, confirmed deposits, and the password dialog. The deployed API returned an active salary account with two confirmed deposits and exposed the new employer preference. An earlier smoke attempt timed out on the onboarding redirect during rollout. The rerun passed after Render served the updated contract. [Assessment app](https://www.splitpay.cv/dashboard) · [New-domain verification](MODULE_01_SANDBOX.md#16-assessment-domain)

## 6. Dashboard and settings polish

- Account ID, account details, and share actions use labelled corner icons. The payday dropdown shows the saved monthly day in the field. The empty Notifications panel shows a neutral envelope and status. [Profile & Settings](../../apps/web/app/(customer)/salary-account/page.tsx)
- The dashboard greeting uses a lighter single-line style. The three summary figures match the Cash Flow figure's font weight. Password and balance controls show an open eye for visible content and a crossed eye for hidden content. [Dashboard](../../apps/web/app/(customer)/dashboard/page.tsx)
- Confirmed deposits are ordered newest first and shown in pages of 20. More deposits opens the next batch. The final page has no More deposits link. [Salary repository](../../apps/api/src/modules/salary/salary.repository.ts)
- Lint, the web production build, and five Chromium journeys passed. The browser checked clipboard and share fallback, the saved payday label, visibility icons on password and balance controls, and the dashboard figure weights at mobile and desktop sizes. [Customer access test](../../apps/web/test/customer-access.spec.ts) · [Salary account test](../../apps/web/test/salary-account.spec.ts)
