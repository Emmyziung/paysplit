# Module 1 — Sandbox and hosting

**Completed December 8, 2026.** PaySplit verified its sandbox providers and removed the temporary test controls. The deployed web app still checks connectivity through Render to Supabase. Account access is the focus of Module 2. [Execution plan](../delivery/FULL_STACK_EXECUTION_PLAN.md#module-2--workspace-database-and-account-access)

## 1.1 Hosting and database

### Setup

- **Vercel** serves the Next.js app from `apps/web`. The server calls Render using `PAY_SPLIT_API_URL` and `BFF_TOKEN`. The owner-selected assessment domain is [splitpay.cv](https://www.splitpay.cv). Its configuration and verification are tracked in [section 1.6](#16-assessment-domain).
- **Render** runs the Express API with a restricted `DATABASE_URL`, the same `BFF_TOKEN` as Vercel, and a separate `CRON_TOKEN`. [API health check](https://paysplit-sandbox-api.onrender.com/healthz) · [Render Blueprint](../../render.yaml)
- **Supabase** hosts the `sandbox` schema that Prisma uses. The migration and runtime connections are separate. The runtime verifies PostgreSQL TLS using the bundled Supabase CA. [Schema](../../apps/api/prisma/schema.prisma) · [Database configuration](../../apps/api/src/database-config.ts)

The repo targets Node 24 and pins pnpm in `package.json`. Local verification on this Mac used Node 22.23.2. [Local setup for the API and web app](../../README.md#start-paysplit-locally)

### What passed

After a Render redeploy, Vercel displayed **Database round trip verified**. The database marker survived the redeploy, and the hosting route denied unauthenticated reads. [Web hosting check](../../apps/web/app/page.tsx) · [API routes](../../apps/api/src/app.ts)

The public landing page streams independently of the hosting check. In a December 9 local production-build check, the landing content arrived in 139 ms and the deliberately delayed diagnostic arrived in 3.1 seconds.

## 1.2 Paystack payments

### Setup

Use a registered merchant's **Test Mode** account with dedicated accounts and transfers enabled. Test deposits go through Paystack Demo Bank into a Test Bank dedicated virtual account. Render receives callbacks at `/webhooks/paystack`. It verifies the legacy callback signature using `PAYSTACK_TEST_SECRET_KEY`. [Dedicated test accounts](https://paystack.com/docs/v2/developer-tools/integration/test-payments#dedicated-virtual-accounts) · [Signature verification](../../apps/api/src/security.ts)

### What passed

- **Dedicated account.** Paystack provisioned an active NGN Test Bank account for a synthetic customer and confirmed the assignment.
- **Test deposit and webhook.** Paystack confirmed a ₦1,000 Demo Bank deposit as a successful Test Mode transaction. Render recorded the genuine `charge.success` event once. Replaying the callback kept the count at one.
- **Receipt and missed webhook.** Render matched the ₦1,000 receipt to the customer's account assignment and transaction. In a separate run with an empty event inbox, Render recovered the receipt from Paystack. A repeat kept the count at one. A wrong amount added no receipt.
- **Payout.** Render initiated a ₦100 Test Mode transfer. Paystack independently confirmed success by the reference ending in `1cf5aa92`, and Render stored one `transfer.success` event.

### Sandbox limits

- Dedicated accounts and outgoing transfers depend on merchant capabilities. Some business categories require separate BVN and linked-bank validation to provision a dedicated account. [Customer validation](https://paystack.com/docs/v2/payments/channels/dedicated-virtual-accounts/validate-customer)
- The payout used the merchant's existing test transfer balance. Payment evidence covers NGN Test Bank only. Live settlement is unverified. [Test and live behavior](https://paystack.com/docs/api/authentication/)
- OTP expiry appeared as `abandoned`. Bank failure, reversal, and optional FR-11 Wallet-to-salary returns are unverified.

### Module 8 handoff

FR-32 has a verified Demo Bank provider path. Module 8 builds the PaySplit admin screen and request tracking. Match receipts using the verified customer assignment, destination account, reference, currency, and exact amount. [FR-32 boundary](../adr/003-sandbox-provider-boundaries.md#admin-pay-in-fr-32)

## 1.3 Didit identity verification

### Setup

- **Nigeria workflow.** The published sandbox workflow offers BVN and NIN lookup followed by passive liveness. [Nigeria lookup](https://docs.didit.me/core-technology/id-verification/non-doc-lookup#nigeria-nga)
- **International workflow.** A separate workflow uses document capture and liveness. Use the built-in Argentina passport specimen to repeat the sandbox check. [Sandbox documents](https://docs.didit.me/integration/sandbox-testing#the-sample-documents)

### What passed

- Render read back approved lookup and liveness for both distinct Nigerian captures. The test operator confirmed the method used in each session.
- The international document and liveness check passed.
- Incomplete, declined, and expired test results stayed ineligible.

### Module 3 handoff

Didit uses a combined registry label for both Nigerian outcomes. Before relying on that result for financial eligibility, onboarding needs reliable evidence linking the selected identifier type to the provider decision. Payment eligibility requires a separate market check. [Didit decision API](https://docs.didit.me/sessions-api/retrieve-session) · [Module 3 plan](../delivery/FULL_STACK_EXECUTION_PLAN.md#module-3--profile-kyc-and-financial-eligibility)

## 1.4 Supabase Auth and Brevo

### Setup

- **Supabase Site URL.** Set `https://www.splitpay.cv/` under **Authentication → URL Configuration** and allow the customer and admin callbacks documented in the [hosted account access configuration](MODULE_02_ACCOUNT_ACCESS.md#4-hosted-account-access-configuration). [Supabase redirect settings](https://supabase.com/docs/guides/auth/redirect-urls)
- **Custom SMTP.** Use `smtp-relay.brevo.com` on port `465` with the Brevo SMTP login, SMTP key, and verified sender. [Brevo SMTP setup](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP)
- **Email templates.** Signup and recovery use email links. The six-digit flow is deferred.

### What passed

- Brevo delivered signup confirmation and password recovery. The sandbox user confirmed the account, signed in from Vercel, reset the password through Supabase, and signed in with the new password.
- Reusing either link was rejected. Sign-out revoked the previous session.
- A fresh recovery link redirected to Vercel with HTTP 303. The test recovery session was revoked.
- Brevo confirmed delivery of a separate notification sent from Render over HTTPS.

### Module 2 handoff

Module 2 builds registration, sign-in, and recovery screens and server-managed sessions around this provider setup. [Module 2 plan](../delivery/FULL_STACK_EXECUTION_PLAN.md#module-2--workspace-database-and-account-access)

## 1.5 Scheduled recovery, error reporting, and cleanup

- **Cron.** Supabase Cron and `pg_net` called Render's protected `POST /internal/cron` using the token stored in Vault as `paysplit_module1_cron_token`. The cold-start run woke Render and completed one job. Replaying it completed zero additional jobs. The one-off schedules were removed.
- **Sentry.** The owner confirmed redacted event `918e9775d6a04b1f91f6db26340b8cec` in the API project and `e7a6b9c9897241ab8ba0d2dc3339f435` in the web project. [Sentry plan limits](https://sentry.io/pricing/)
- **Cleanup.** The synthetic payment, email, hosting, job, Auth, Didit, and Sentry controls were removed. The retired Auth and Didit routes returned HTTP 404. Database readback, cron, and both callback routes remained available.
- **Release checks.** All 20 API tests, API type checking, and the production Next.js build passed. [API tests](../../apps/api/src/app.test.ts)

The full verification timeline is preserved in Git at `5ba08aa`.

## 1.6 Assessment domain

On December 11, 2026, the owner selected `splitpay.cv` as the assessment domain after `.vercel.app` access timed out across several networks and succeeded through a VPN. The earlier hosted checkpoints used `https://web-seven-pink-t02m901gir.vercel.app`. The new canonical web origin is `https://www.splitpay.cv`.

### Required configuration

- Attach `splitpay.cv` and `www.splitpay.cv` to the existing Vercel web project and configure the DNS records shown by that project's domain settings. Serve production at `www.splitpay.cv` with the apex redirecting to it. Confirm the domain has a valid HTTPS certificate.
- Set `PAY_SPLIT_WEB_ORIGIN=https://www.splitpay.cv` in the Vercel production environment and the Render API environment. Apply the environment changes through their normal deployment controls. The web app uses this origin for secure cookies and same-origin checks. The API uses it to construct Auth and Didit return URLs. [Web origin](../../apps/web/lib/server/web-origin.ts) · [Auth configuration](../../apps/api/src/modules/auth/auth.config.ts) · [KYC configuration](../../apps/api/src/modules/onboarding/onboarding.config.ts)
- Set the Supabase Site URL and exact customer and admin callback URLs using the [account access setup](MODULE_02_ACCOUNT_ACCESS.md#4-hosted-account-access-configuration). New Didit sessions should return to `https://www.splitpay.cv/onboarding/return`. [Onboarding setup](MODULE_03_ONBOARDING.md#3-hosted-setup) · [Admin setup](MODULE_08_ADMIN_DASHBOARD_AND_SANDBOX_PAYINS.md#assessment-setup)

### Verification status

The Render Blueprint now sets `PAY_SPLIT_WEB_ORIGIN=https://www.splitpay.cv`. The ignored assessment `.env` uses the same origin, and the local hosted-QA helpers have been updated to request the new domain. The environment template documents the hosted value alongside the localhost development value. Repository checks confirmed these values and the absence of the old hostname in the updated configuration and helpers.

The API derives customer and admin Auth callbacks, new Didit session returns, and Brevo notification links from `PAY_SPLIT_WEB_ORIGIN`. The web app uses it for its canonical origin and form-origin checks. [Notification mailer](../../apps/api/src/infrastructure/email/brevo.ts) · [Admin callback configuration](../../apps/api/src/server.ts)

An HTTPS check on December 11, 2026 observed `https://splitpay.cv` redirecting to `https://www.splitpay.cv`, which returned HTTP 200. Configuration follows the final `www` hostname to match browser origins. Hosted environment values, provider callback configuration, and authenticated journeys remain unverified. The owner needs to attach the domain and its displayed DNS records in Vercel, set the production web and Render API origin environments to `https://www.splitpay.cv`, and configure the Supabase Site URL and both exact Auth callbacks using the [hosted setup](MODULE_02_ACCOUNT_ACCESS.md#4-hosted-account-access-configuration). Deploy the environment updates before exercising the flows below.

- [ ] Open the landing page, customer sign-in, and admin sign-in without a VPN on the networks that previously timed out.
- [ ] Verify customer signup, confirmation, sign-in, recovery, and sign-out on `splitpay.cv` using a controlled sandbox identity.
- [ ] Verify admin MFA sign-in and recovery through `https://www.splitpay.cv/admin/auth/callback`.
- [ ] Start a new sandbox KYC session and verify the return to `https://www.splitpay.cv/onboarding/return` and server-verified outcome.
- [ ] Confirm the authenticated customer and admin pages can reach the existing API and record the results for submission. [Module 10 checks](../delivery/FULL_STACK_EXECUTION_PLAN.md#module-10--deployed-verification-and-submission)
