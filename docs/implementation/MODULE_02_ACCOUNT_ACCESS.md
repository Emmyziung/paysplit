# Module 2 — Workspace, database, and account access

**Complete.** FR-01 and the account-access portion of FR-02 are implemented and verified through Next.js, Express, and Supabase Auth. [Execution plan](../delivery/FULL_STACK_EXECUTION_PLAN.md#module-2--workspace-database-and-account-access)

## 1. Decisions

- Use Silica’s separation of routes, controllers, services, and repositories as the structural reference. Keep Supabase Auth and Prisma access behind their own adapters.
- Use the owner-approved password rules and customer session policy. [ADR 004](../adr/004-customer-account-access.md)
- Run the relevant tests with each checkpoint and record their results here.

## 2. Checkpoints

- **Workspace contract.** OpenAPI 3.1 and generated BFF types match their Zod source. All 10 contract tests passed. [Contract](../../packages/contracts/openapi.json)
- **Local and assessment database.** Both migrations applied to `paysplit_dev` and `paysplit_test`. Prisma replayed the migrations on `paysplit_shadow` and reported no drift. Supabase applied the account-access migration and Prisma reported the assessment schema up to date. The restricted runtime role passed readback and privilege checks. [Schema](../../apps/api/prisma/schema.prisma)
- **API auth and sessions.** API build, 22 API tests, and 6 local PostgreSQL integration tests passed. The integration suite uses a controlled Auth adapter and covers account switching and revocation. [Auth integration tests](../../apps/api/src/modules/auth/auth.integration.test.ts)
- **Figma and browser verification.** The current pages use the saved Figma references and original assets. Chromium checks passed for the account journey, used-link feedback, two-browser revocation, cross-origin form rejection, keyboard navigation, axe checks, and reflow at 320 px with the isolated Auth fixture. [Design mapping](../design/MODULE_02_ACCOUNT_ACCESS.md), [browser tests](../../apps/web/test/customer-access.spec.ts)
- **Deployed registration, recovery, and revocation.** Brevo delivered genuine signup and reset emails to the PaySplit callback. The deployed browser confirmed signup, signed in, opened protected onboarding, and rejected confirmation-link reuse. Password reset revoked both active browser sessions. The old password failed, the new password worked, and the recovery link and signed-out session token were both rejected on reuse.
- **Deployed recovery-link expiration.** On 2026-12-08, the Vercel deployment of `28a5441` rejected a genuine unused reset link. The token was 8,321 seconds old at the initial check, beyond the configured 900-second lifetime. The form returned HTTP 200 with an invalid-link result, cleared the proof cookie, and offered a fresh link. Read-only verification on the assessment database confirmed the password, credential version, recovery state, and session count stayed the same.

The workspace passed frozen installation, lint, type checking, and production builds on Node 22.23.2 on this Mac. GitHub Actions passed on Node 24 with its own PostgreSQL test service for `d908be8`. [CI checks](../../.github/workflows/checks.yml)

## 3. Local database setup

Use the installed PostgreSQL 17 binaries. This Mac runs a loopback-only PaySplit cluster on port `55432`, with its data under `~/.local/state/paysplit-postgresql`. The database owner is `paysplit_local_migrator`. `paysplit_sandbox_runtime` has application table permissions in the development and test databases. The shadow database is available to the migrator.

For a fresh installation, create those two login roles with separate local passwords. Create `paysplit_dev`, `paysplit_test`, and `paysplit_shadow` with the migrator as owner. Grant the runtime role access to the development and test databases. After migrations, grant that role `SELECT` and `UPDATE` on `sandbox."Check"` and `INSERT` on `sandbox."ProviderEvent"` if using the original sandbox hosting, job, or callback checks locally.

Keep development URLs in `.env.paysplit-dev` and test URLs in `.env.paysplit-test`. Set `PAY_SPLIT_DATABASE_TARGET` to `development` or `test` and set `DATABASE_URL` and `MIGRATION_DATABASE_URL` consistently. The development file also needs `SHADOW_DATABASE_URL` for `paysplit_shadow`, a local `BFF_TOKEN`, and the local `PAY_SPLIT_API_URL` and `PAY_SPLIT_WEB_ORIGIN`. The test browser fixture uses local PostgreSQL and an isolated Auth adapter. Use separate local Auth credentials when exercising real email in development. [Environment template](../../.env.example)

```sh
node scripts/with-env.mjs .env.paysplit-dev pnpm db:dev
node scripts/with-env.mjs .env.paysplit-test pnpm db:test
node scripts/with-env.mjs .env.paysplit-test pnpm test:browser
```

For the hosted assessment migration, use `PAY_SPLIT_DATABASE_TARGET=assessment node scripts/with-env.mjs .env pnpm db:assessment`. On this Mac Prisma reported `P1011` on the direct pooler connection while `psql` verified the certificate. Prisma deploy and status succeeded over a temporary loopback bridge whose remote connection verified the Supabase CA and pooler hostname. The bridge was closed after the check. [Prisma macOS TLS issue](https://github.com/prisma/orm/issues/29600)

## 4. Hosted account access configuration

The owner-selected canonical web origin is `https://www.splitpay.cv`. The [hosting record](MODULE_01_SANDBOX.md#16-assessment-domain) tracks the domain configuration and verification still needed.

1. In **Vercel → web → Settings → Domains**, attach `splitpay.cv` and `www.splitpay.cv`, serve production at `www.splitpay.cv`, and configure the DNS records displayed by Vercel. Confirm HTTPS is valid before testing account access.
2. In **Vercel → web → Settings → Environment Variables**, set the production `PAY_SPLIT_WEB_ORIGIN` to `https://www.splitpay.cv` and redeploy to apply it. The web app uses this value for its canonical origin and same-origin checks.
3. In **Render → paysplit-sandbox-api → Environment**, set `PAY_SPLIT_WEB_ORIGIN` to `https://www.splitpay.cv` and deploy the environment change. The API also uses the existing Supabase URL, publishable key, and BFF service token.
4. In **Supabase → Authentication → URL Configuration**, set **Site URL** to `https://www.splitpay.cv/` and add `https://www.splitpay.cv/auth/callback` and `https://www.splitpay.cv/admin/auth/callback` to **Redirect URLs**. A separate local Auth project can allow `http://localhost:3000/auth/callback` when needed. [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
5. In **Authentication → Email Templates**, set the signup and reset links as shown below. In **Authentication → Sign In / Providers → Email**, set **Email OTP expiration** to `900` seconds. Keep email confirmation enabled. [Supabase templates](https://supabase.com/docs/guides/auth/auth-email-templates) · [Link expiration](https://supabase.com/docs/guides/auth/auth-email-passwordless)

```html
<!-- Confirm sign up -->
<p><a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=email">Confirm your PaySplit email</a></p>
```

```html
<!-- Reset password -->
<p><a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=recovery">Reset your PaySplit password</a></p>
```

The callback stages the link in a short-lived cookie and redirects to the form. An explicit form submission verifies the link with Supabase. The deployed checkpoint requires opening real signup and recovery emails for a controlled sandbox account and verifying that old sessions and used links fail.

## 5. Signup review updates

- The signup password checklist shares the server’s character checks. It marks each requirement as it is met and shows unmet requirements after blur or a submit attempt.
- The inbox screen resends to the email remembered in a signed, HTTP-only cookie. The API allows one confirmation request per address per minute, shared with signup, and ten resend attempts per IP per 15 minutes.
- The confirmation screen offers a single Verify email action. The same browser remembers the confirmed link and redirects repeat visits to Sign in or Dashboard. A different browser still rejects a consumed proof. A separate recovery form can request a fresh confirmation email when the signup context is unavailable.
- Chromium passed signup, rate-limited resend, confirmation and replay, recovery, and the password checklist. Chromium and a local WebKit touch check both passed reveal and hide at 375 × 667 and 414 × 896. The local WebKit driver needed a temporary adjustment for this Mac’s frozen build. The original page-load error on a physical iPhone 7 remains unverified.
