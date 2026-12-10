# Module 8 — Admin dashboard and sandbox pay-ins

## 1. Requirements and scope

Implement FR-29–FR-33 using dedicated admin identities and the existing Test Mode salary receipt flow. The operator completes the transfer in Demo Bank. PaySplit links the verified receipt to the admin run in the background. [Delivery plan](../delivery/MODULE_08_ADMIN_DASHBOARD_AND_SANDBOX_PAYINS.md) · [Provider decision](../adr/003-sandbox-provider-boundaries.md#admin-pay-in-fr-32)

## 2. Access and trust boundaries

- The `/admin` routes use a separate HttpOnly session cookie. The BFF sends the admin credential to Express over the existing service-authenticated channel. Supabase Auth verifies the password and authenticator. An encrypted five-minute proof is consumed before an admin session is issued. [Admin access ADR](../adr/006-admin-access.md) · [Admin routes](../../apps/api/src/modules/admin/admin.routes.ts)
- Provisioning takes a verified Supabase Auth user UUID. The operator script derives the email from that verified account and grants explicit inspection or pay-in access. The database rejects overlap with customer accounts. [Operator script](../../scripts/module8-admin.sql)

### Assessment setup

1. Apply the additive admin access and pay-in migrations before deploying their API and web changes. Confirm the previously repaired cron job is active and picks up due verification and payout continuation. [Cron script](../../scripts/module7-assessment-cron.sql)
2. In **Supabase → Authentication → URL Configuration**, add the application's `/admin/auth/callback` URL to Redirect URLs. The existing recovery template uses the supplied redirect URL and token hash.
3. Create or identify dedicated verified synthetic accounts in **Supabase → Authentication → Users**. Run the operator script using the assessment database owner connection. The `can_pay_in` variable grants test pay-in permission when true. Sign in at `/admin/sign-in` and enroll an authenticator.
4. For an existing administrator, run the same script with `auth_user_id`, `disable`, and `can_pay_in`. Changing the grants revokes existing sessions and invalidates pending MFA challenges.

## 3. Pay-in and inspection

- Review and confirmation recheck the same KYC and spending gates as customer execution. Confirmation binds the account, amount, and rule revisions to the authorized admin. The admin session rotates and one outstanding request becomes visible in run history.
- The normal salary receipt transaction links a matching, verified Test Mode deposit to the open request before queuing a split. Matching uses the account assignment, exact amount, provider payment time, and posted receipt. The provider reference reaches the run through the receipt. Failed or unconfirmed attempts have no customer balance or split effects. [Receipt matching](../../apps/api/src/modules/admin/admin-payins.repository.ts)
- The overview, user details, salary transactions, run history, and settings render through the server-only admin DAL. Run details use the existing split and ledger projections for confirmed allocations and held funds. [Design references](../design/MODULE_08_ADMIN_DASHBOARD_AND_SANDBOX_PAYINS.md)

## 4. Verification

- All 16 migrations applied to a fresh PostgreSQL database. Applying the admin pay-in migration after the admin access migration and auth fixtures also passed. The operator command provisioned and disabled a synthetic administrator in a separate disposable database.
- The restricted PostgreSQL integration suite passed 64 cases. The admin checks covered identity and session separation, MFA replay and expiry, recovery, inspection-only access, KYC recheck, concurrent initiation, signed callbacks, incorrect payment evidence, and replay. The 49 API unit tests and 17 contract tests passed, including amount bounds and authenticator code validation.
- The first full build showed that Next.js attempted to prerender the protected admin layout. The corrected layout renders on demand, and the production build and lint checks passed. A parallel build and integration attempt exceeded the existing five-second test timeout on this machine. The sequential database rerun passed.
- The first GitHub run left an admin receipt pending in the parallel integration run. The suites share one database and can each run a global worker with their own provider responses. Run integration files serially through the standard test command. Concurrency cases still race requests and workers inside their suites.
- GitHub Checks passed on `04e8b27` after the integration runner fix, including the production build, a clean database migration, and the browser suite. [GitHub run](https://github.com/Emmyziung/paysplit/actions/runs/48669064993)
- The nine existing customer browser journeys passed. The first admin browser run confirmed the deposit and split but found that the narrow-screen outcomes table could not receive keyboard focus. After the fix, both admin browser journeys passed, including 320 px reflow and axe. With a local provider fixture, a ₦1,000 request became a ₦1,000 confirmed deposit, a ₦300 Wallet allocation, and a ₦700 remainder. [Browser checks](../../apps/web/test/admin.spec.ts)
- TLS-verified assessment readback confirmed the earlier reliability migrations and the active recovery job's split-continuation condition. The direct Prisma connection reported a schema-engine error. Prisma applied both Module 8 migrations through a temporary local bridge that verified the Supabase certificate and hostname. The migration history confirmed both records after the bridge closed. Hosted administrator sessions and the end-to-end Demo Bank run remain open.
- The hosted rollout at `2f091e5` presented the Vercel admin sign-in page with `private, no-store`. Signed-out visits to the overview and pay-in history redirected to admin sign-in. Render returned `401` at the admin API entry point. A real synthetic customer session returned `200` for its customer session and `401` for both admin overview and pay-in review. The test session was revoked. [Hosted admin sign-in](https://web-seven-pink-t02m901gir.vercel.app/admin/sign-in)
- On December 11, 2026, the official Demo Bank rejected an invalid Test Bank account during its name enquiry with HTTP 400 and “Account number is invalid.” This path stopped before a transfer submission. PaySplit has no provider transaction to match in that case. Failure evidence for a transfer rejected after submission remains open.
- A read-only check of the assessment merchant's Paystack Test Mode records returned 15 dedicated-account transactions in the first 50 successful results. The six failed and 27 abandoned results contained zero dedicated-account transactions. The admin run therefore stays pending when Demo Bank supplies no verifiable failed transaction for the account and amount. The check only covers records available in this sandbox.
