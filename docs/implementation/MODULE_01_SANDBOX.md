# Module 1 — Sandbox and hosting

**Complete · December 8, 2026.** PaySplit verified its sandbox providers and removed the temporary test controls. The deployed web app still verifies connectivity through Render to Supabase. Module 2 is the account-access implementation. [Execution plan](../delivery/FULL_STACK_EXECUTION_PLAN.md#module-2--workspace-database-and-account-access)

## 1.1 — Hosting and database

| Service | Current setup |
| --- | --- |
| Vercel | The [PaySplit sandbox](https://web-seven-pink-t02m901gir.vercel.app) serves the Next.js app from `apps/web`. The server uses `PAY_SPLIT_API_URL` and `BFF_TOKEN` to call Render. |
| Render | The [Express API](https://paysplit-sandbox-api.onrender.com/healthz) uses a restricted `DATABASE_URL`, the same `BFF_TOKEN` as Vercel, and a separate `CRON_TOKEN`. See the [Render Blueprint](../../render.yaml). |
| Supabase | Prisma uses the `sandbox` schema. The migration connection is separate from the runtime connection. The runtime verifies PostgreSQL TLS using the bundled Supabase CA. [Schema](../../apps/api/prisma/schema.prisma) · [Database configuration](../../apps/api/src/database-config.ts) |

**Verified** — Vercel displayed **Database round trip verified** after a Render redeploy. The database marker survived, and unauthenticated reads of the hosting route were denied. [Web hosting check](../../apps/web/app/page.tsx) · [API routes](../../apps/api/src/app.ts)

The repo targets Node 24 and pins pnpm in `package.json`. Node 22.23.2 was used for local verification on this Mac. See the README to run the API, web app, and tests locally. [Local setup](../../README.md#run-the-sandbox-checks-locally)

## 1.2 — Paystack payments

**Setup** — Use a registered merchant's **Test Mode** account with dedicated accounts and transfers enabled. Test deposits go through Paystack Demo Bank into a Test Bank dedicated virtual account. Render receives payment callbacks at `/webhooks/paystack`. This sandbox configuration verifies the legacy callback signature using `PAYSTACK_TEST_SECRET_KEY`. [Dedicated test accounts](https://paystack.com/docs/v2/developer-tools/integration/test-payments#dedicated-virtual-accounts) · [Signature verification](../../apps/api/src/security.ts)

| Check | Verified result |
| --- | --- |
| Dedicated account | Provisioned an active NGN Test Bank account for a synthetic customer and verified its assignment through Paystack. |
| Test deposit and webhook | Paystack confirmed a ₦1,000 Demo Bank deposit as a successful Test Mode transaction. Render recorded the genuine `charge.success` once. Replaying the callback kept the event count at one. |
| Receipt and missed webhook | Render verified the ₦1,000 receipt against the customer-side account assignment and transaction. A separate run with an empty event inbox recovered the receipt from Paystack. A repeat stayed at one receipt, and a wrong amount added no receipt. |
| Payout | Render initiated a ₦100 Test Mode transfer. Paystack independently confirmed success by its reference ending in `1cf5aa92`, and Render stored one `transfer.success` event. |

**Product handoff** — FR-32 has a verified Demo Bank provider path. The PaySplit admin screen and request tracking belong to Module 8. Use the verified customer assignment, destination account, reference, currency, and exact amount for receipt matching. [FR-32 boundary](../adr/003-sandbox-provider-boundaries.md#admin-pay-in-fr-32)

**Sandbox limits** — Dedicated accounts and outgoing transfers depend on merchant capabilities. Some Paystack business categories require separate BVN and linked-bank validation for provisioning. The payout used the merchant's existing test transfer balance. Test funds establish no live settlement behavior. OTP expiry was observed as `abandoned`. Bank failure, reversal, and optional FR-11 Wallet-to-salary returns are unverified. Payment evidence covers NGN Test Bank. [Customer validation](https://paystack.com/docs/v2/payments/channels/dedicated-virtual-accounts/validate-customer) · [Test and live behavior](https://paystack.com/docs/api/authentication/)

## 1.3 — Didit identity verification

**Setup** — The published Nigeria sandbox workflow offers BVN and NIN lookup followed by passive liveness. A separate international workflow uses document capture and liveness. The built-in Argentina passport specimen is suitable for repeating the international sandbox check. [Nigeria lookup](https://docs.didit.me/core-technology/id-verification/non-doc-lookup#nigeria-nga) · [Sandbox documents](https://docs.didit.me/integration/sandbox-testing#the-sample-documents)

**Verified** — Render read back approved lookup and liveness for the two distinct Nigerian captures. The test operator confirmed the method used in each session. The international document and liveness check also passed. Incomplete, declined, and expired test results stayed ineligible.

**Module 3 handoff** — Didit uses a combined registry label for both Nigerian outcomes. The onboarding implementation still needs reliable evidence linking the selected identifier type to the provider decision before it can use the result for financial eligibility. Payment eligibility is a separate market check. [Didit decision API](https://docs.didit.me/sessions-api/retrieve-session) · [Module 3 plan](../delivery/FULL_STACK_EXECUTION_PLAN.md#module-3--profile-kyc-and-financial-eligibility)

## 1.4 — Supabase Auth and Brevo

| Setting | Current configuration |
| --- | --- |
| Supabase Site URL | `https://web-seven-pink-t02m901gir.vercel.app` in **Authentication → URL Configuration**. |
| Supabase custom SMTP | `smtp-relay.brevo.com` on port `465`, using the Brevo SMTP login, SMTP key, and verified sender. |
| Email templates | Signup and recovery use email links. The alternative six-digit flow is deferred. |

[Supabase redirect settings](https://supabase.com/docs/guides/auth/redirect-urls) · [Brevo SMTP setup](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP)

**Verified** — Brevo delivered signup confirmation and password recovery. The sandbox account confirmed, signed in from Vercel, reset its password through Supabase, and signed in with the new password. Reusing either link was rejected, and sign-out revoked the previous session. A fresh recovery link redirected to Vercel with HTTP 303, and the test recovery session was revoked. Brevo also confirmed delivery of a separate notification sent from Render over HTTPS.

Module 2 builds the product registration, sign-in, and recovery screens and server-managed sessions around this provider setup. [Module 2 plan](../delivery/FULL_STACK_EXECUTION_PLAN.md#module-2--workspace-database-and-account-access)

## 1.5 — Scheduled recovery and errors

- **Cron** — Supabase Cron and `pg_net` called Render's protected `POST /internal/cron` using the token stored in Vault as `paysplit_module1_cron_token`. The cold-start run completed one job after waking Render. Replaying it completed zero additional jobs. The one-off schedules were removed.
- **Sentry** — The owner confirmed redacted event `918e9775d6a04b1f91f6db26340b8cec` in the API project and `e7a6b9c9897241ab8ba0d2dc3339f435` in the web project. [Sentry plan limits](https://sentry.io/pricing/)
- **Cleanup** — The synthetic payment, email, hosting, job, Auth, Didit, and Sentry controls were removed. The deployed checks confirmed that the retired Auth and Didit routes returned HTTP 404 while database readback, cron, and both callback routes remained available.
- **Release checks** — All 20 API tests, API type checking, and the production Next.js build passed. [API tests](../../apps/api/src/app.test.ts)

The full verification timeline is preserved in Git at `5ba08aa`.
