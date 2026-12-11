# PaySplit Full-Stack Execution Plan

## How we’ll work

Build one working user flow at a time. Define what the screen needs from the API, prove the backend behavior, and connect the frontend in the same module. Expand each module into a detailed plan when we reach it. Use the [backend design](../engineering/BACKEND_PLAN.md) and [frontend design](../engineering/FRONTEND_PLAN.md) for technology choices and boundaries.

```text
Define the API contract → build and test the backend → connect the screen
  → verify success and failure paths → close the module
```

### Stack and provider status

- **Confirmed** — Supabase Auth, Supabase-hosted PostgreSQL with Prisma, and the PaySplit-owned API and OpenAPI contract.
- **Selected for sandbox verification** — Render (API), Vercel (web), Supabase Cron (scheduled jobs), Didit (KYC), Paystack (payments), Brevo (email), and Sentry (error reporting). See the [Module 1 record](../implementation/MODULE_01_SANDBOX.md) for account setup and test results.
- The owner-selected assessment domain is [splitpay.cv](https://www.splitpay.cv). Verification of hosted configuration and access is tracked in the [hosting record](../implementation/MODULE_01_SANDBOX.md#16-assessment-domain).

### Testing cadence

- **While building a slice** — Run focused Vitest, Supertest, and PostgreSQL checks for the code in scope.
- **After connecting its screen** — Run the relevant Playwright and accessibility checks.
- **At major checkpoints** — Run the full implemented suite after onboarding (Module 3), after payout reconciliation (Module 7), and before submission (Module 10).

Use each **Done when** gate to verify what works, what is rejected, and what recovers safely. See the [testing strategy](TESTING_STRATEGY.md) for coverage and the [development workflow](DEVELOPMENT_WORKFLOW.md) for review gates.

## Module 1 — Prove the sandbox and hosting

**Goal** — Confirm that the selected services can support the assessment flows.

- [x] Verify Supabase signup confirmation and password recovery through Brevo’s free sender option. Confirm delivery directly in Brevo and verify the new recovery link returns to the deployed Vercel URL. [Module 1 Auth evidence](../implementation/MODULE_01_SANDBOX.md#14--supabase-auth-and-brevo)
- [x] Verify Didit Sandbox BVN and NIN captures and liveness, plus an international sample workflow. Record the available payment coverage separately. [Module 1 Didit evidence and onboarding handoff](../implementation/MODULE_01_SANDBOX.md#13--didit-identity-verification)
- [x] Provision a dedicated Paystack test salary account, confirm the Demo Bank provider path for the FR-32 simulated pay-in, and send a test payout from Render. [Module 1 payment evidence](../implementation/MODULE_01_SANDBOX.md#12--paystack-payments)
- [x] Verify Vercel-to-Render connectivity and that Supabase Cron can trigger work after Render goes idle.

**Done when** — Required capabilities have real sandbox evidence. A failed check identifies the blocked flow and the decision needed to proceed. Admin-initiated pay-in (FR-32) stays required unless the assessment scope is explicitly revised.

## Module 2 — Workspace, database, and account access

**Goal** — Get a secure sign-up and sign-in flow running through both apps.

- [x] **Backend** — Set up the pnpm workspace, Express API, validation, logs, health checks, and PaySplit-owned OpenAPI contract.
- [x] **Database** — Configure locally installed PostgreSQL with separate development, test, and Prisma shadow databases. Verify migrations on the Supabase assessment database.
- [x] **Backend** — Connect Supabase registration, email confirmation, sign-in, sign-out, recovery, and server-managed sessions. Establish the authenticated BFF-to-API boundary.
- [x] **Frontend** — Set up Next.js and shadcn/ui. Connect auth screens and the protected onboarding entry. Use the official Figma MCP when the relevant frontend work begins and save the references locally. See the [Figma integration guidelines](../engineering/ENGINEERING_STANDARDS.md#figma-integration).

[Module 2 verification and hosted setup](../implementation/MODULE_02_ACCOUNT_ACCESS.md)

**Done when** — A user can sign up, verify their email, sign in, and recover access in the sandbox. Expired or reused recovery links fail safely. Signed-out or revoked sessions cannot access protected data.

## Module 3 — Profile, KYC, and financial eligibility

**Goal** — Let users verify their identity and show what they can do at each stage.

- [x] **Backend** — Save profile and country. Connect Nigeria’s BVN-or-NIN flow with liveness and the provider-defined flows for supported international countries.
- [x] **Backend** — Verify outcomes server-side. Derive financial capabilities from current verification status and market support.
- [x] **Frontend** — Connect profile setup, KYC handoff, progress, retry guidance, and the unverified dashboard.

[Module 3 verification and hosted setup](../implementation/MODULE_03_ONBOARDING.md)

**Done when** — A user can resume verification and see the correct outcome. Pending, rejected, or revoked verification cannot enable restricted actions. The onboarding checkpoint suite passes.

## Module 4 — Wallets, Beneficiaries, and split rules

**Goal** — Let customers set up destinations and review how salary will be split.

- [x] **Backend** — Manage Wallets, optional targets, and Beneficiaries. Validate supported recipient details and preserve historical references when records change.
- [x] **Backend** — Support one current rule per destination, fixed and percentage allocations, priority, review, activation, pausing, and archival. Allow permitted draft setup before KYC.
- [x] **Frontend** — Connect destination lists and details, create/edit forms, the rule builder, and activation review.

[Module 4 verification and setup](../implementation/MODULE_04_DESTINATIONS_AND_RULES.md)

**Done when** — Customers can configure and review rules for their own destinations. Cross-customer access, duplicate current rules, and ineligible activation are rejected without changing financial state.

## Module 5 — Dedicated salary account and ledger receipt

**Goal** — Turn a verified provider deposit into one authoritative salary receipt and balance.

- [x] **Backend** — Provision dedicated accounts for eligible customers. Store expected salary dates separately from confirmed funds.
- [x] **Backend** — Verify incoming events and match them to the right account. Commit the receipt, balanced journal, and downstream work together.
- [x] **Frontend** — Show provisioning status, account details and copy/share controls, expected salary, confirmed receipts, and the ledger-backed balance.
- [x] **Correction** — Add saved payer matching and raise confirmation, and base cycle eligibility on the ledger credit time and actual prior-month Awaiting salary state. [Module 5 corrections](MODULE_05_SALARY_ACCOUNT_AND_LEDGER.md#2-salary-identification-and-cycle-corrections)

[Module 5 detailed plan](MODULE_05_SALARY_ACCOUNT_AND_LEDGER.md) · [Implementation record](../implementation/MODULE_05_SALARY_ACCOUNT_AND_LEDGER.md)

**Done when** — A real sandbox deposit appears once in the correct customer’s account. Duplicate delivery cannot create a second posting. An unconfirmed deposit or an expected salary date cannot make funds available.

## Module 6 — Automatic splits and Run Now

**Goal** — Show the first working salary-to-Wallet split in the customer app.

- [x] **Backend** — Apply active rules in priority order. Calculate percentages from the original confirmed salary, skip unaffordable rules, and leave the remainder in the salary account.
- [x] **Backend** — Run one automatic split per assigned cycle. Give automatic execution and Run Now one transactional receipt claim path. For a separate confirmed salary deposit in an already-used cycle, Run Now can use its eligible, unallocated funds after review. Preserve the original automatic run and next month’s slot. Store rule snapshots and outcomes for history.
- [x] **Frontend** — Connect Run Now preview and confirmation. Show actual allocations, skipped rules, and remainder in the dashboard and split history.

[Implementation record](../implementation/MODULE_06_SPLIT_EXECUTION.md) · [Dashboard and transactions follow-up](../implementation/MODULE_06_DASHBOARD_AND_TRANSACTIONS.md)

**Done when** — A confirmed salary funds a Wallet and the screen agrees with the ledger. Automatic execution racing Run Now produces one claim. An unaffordable allocation is skipped without overspending.

## Module 7 — Beneficiary payouts and reconciliation

**Goal** — Complete the external payout path and recover safely from uncertain outcomes.

- [x] **Backend** — Create payout instructions with stable references and holds. Verify callbacks and reconcile pending transfers before retrying.
- [x] **Backend** — Connect Beneficiary transfer statuses and completed settlement postings to the shared transaction view and dashboard chart.
- [x] **Backend** — Recover durable work through scheduled jobs and record reversals as linked movements. FR-11 Wallet returns remain unavailable pending provider support.
- [x] **Frontend** — Show pending, skipped, failed, partial, successful, and reversed outcomes as applicable.

**Done** — A real ₦100 Paystack Test Mode payout reconciled to the ledger. Accepted-timeout, restart, and delayed-event tests passed alongside the full money-flow checkpoint suite. [Module 7 verification](../implementation/MODULE_07_BENEFICIARY_PAYOUTS.md#4-verification)

## Module 8 — Admin dashboard and sandbox pay-ins

**Goal** — Let an authorized operator initiate and trace a test salary run.

- [x] **Backend** — Add trusted admin provisioning, sign-in, recovery, MFA, and permission-scoped inspection of users, rules, and transactions.
- [x] **Backend** — Implement FR-32 through the provider. Link the admin request to the normal receipt and split flow. Record the actor and outcome.
- [x] **Frontend** — Connect the admin dashboard, detail views, pay-in review, run history, and admin settings.

**Done** — The hosted operator initiated a ₦1,000 Paystack Demo Bank payment. The dashboard distinguished the pending request from the confirmed receipt, then showed the automatic split for an unused salary cycle. Hosted customer and inspection-only sessions were denied pay-in access. [Module 8 verification](../implementation/MODULE_08_ADMIN_DASHBOARD_AND_SANDBOX_PAYINS.md#5-first-cycle-hosted-check)

[Module 8 detailed plan and acceptance checks](MODULE_08_ADMIN_DASHBOARD_AND_SANDBOX_PAYINS.md)

## Module 9 — Reporting, notifications, and settings

**Goal** — Give customers a consistent record of their money and control over their account.

The centralized transaction table and detail view moved into the [Module 6 follow-up](../implementation/MODULE_06_DASHBOARD_AND_TRANSACTIONS.md).

- [x] **Backend** — Extend the shared transaction feed with search and reporting. Complete receipts, CSV/PDF statements, and authorized user-data exports. Use Paystack payment time in transaction history and preserve verification and ledger credit times for audit.
- [x] **Backend** — Implement the documented notice events and Brevo delivery worker. Include the expected-pay reminder and the additional salary receipt notice, apply preferences, and deduplicate events and delivery. Complete profile, salary, and security settings, including guarded account closure.
- [x] **Frontend** — Connect search, receipts, and statements. Add an unread bell that opens the customer inbox and keep the latest three notifications on the dashboard with a View all link. Move sign-out into the Figma profile popover with copyable salary account details and a Profile & Settings link. Finish settings, loading, empty, and error states.
- [x] **Hosted verification** — Apply the migrations, deploy the API and web changes, activate the updated schedule, and verify delivery and duplicate suppression with a controlled Brevo inbox.

**Done when** — Dashboard, history, receipts, and statements reconcile to the ledger. Unauthorized downloads fail. A repeated event cannot send duplicate notices.

[Module 9 detailed plan and Figma references](MODULE_09_REPORTING_NOTIFICATIONS_AND_SETTINGS.md)

## Module 10 — Deployed verification and submission

**Goal** — Deliver a working, verifiable full-stack sandbox demo.

- [ ] Run the full automated suite and deployed smoke checks at `https://www.splitpay.cv`. The project owner confirmed access without a VPN on the previously affected networks. Verify DNS and HTTPS, customer and admin authentication and recovery callbacks, the Didit return, scheduled recovery, restart behavior, and redacted error reporting. [Domain verification](../implementation/MODULE_01_SANDBOX.md#16-assessment-domain)
- [ ] Walk through real signup and KYC, an admin pay-in, a confirmed deposit, a Wallet allocation, and a Beneficiary payout. Verify both views against the same records.
- [ ] Compare responsive screens with the approved Figma designs when the owner resumes design review. Check keyboard and screen-reader flows, financial confirmations, and failure states.
- [ ] Prepare the setup README, deployed URL, tool-choice writeup, and 3–5 minute demo. Record provider evidence and any approved scope gaps.

**Done when** — The deployed journey can be repeated with test accounts, financial records agree, and the submission states exactly what was verified.

## Decisions to resolve in the relevant module

- **Before split and payout work** — Use the corrected Module 5 salary intake for execution. Review rounding, fees, and pending payouts against the allocation rules and provider evidence.
- **Module 9 closure** — Paystack Test Mode confirmed the old number was rejected by Demo Bank after unassignment. See the [implementation evidence](../implementation/MODULE_09_REPORTING_NOTIFICATIONS_AND_SETTINGS.md#4-account-closure).
- **When a sandbox check fails** — Bring the evidence and alternatives to the project owner. Continue independent modules while the dependent decision is open.

Track open policies in the [decision register](../adr/README.md). Keep the first working sandbox journey early in the one-week assessment and review any change to required scope explicitly.
