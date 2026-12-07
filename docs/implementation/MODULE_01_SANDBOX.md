# Module 1 — Sandbox and hosting

**Status** — The deployed Vercel → Render → Supabase path passed. Supabase Cron completed a test job on a warm Render instance. Cold-start, the hosted operator credential, and the remaining provider checks are open.

Module 1 proves the free sandbox integrations before the product flows depend on them. Use provider fixtures, controlled test inboxes, and simulated money. The [execution plan](../delivery/FULL_STACK_EXECUTION_PLAN.md#module-1--prove-the-sandbox-and-hosting) defines the completion gate.

## 1.1 — Hosting and database

- [x] Deploy the minimal Next.js web page and Express API. Verify the HTTPS call from Vercel to Render.
- [ ] Commit and read back a Prisma test record in Supabase PostgreSQL. Verify it survives a redeploy and that restricted routes require the intended credentials.

## 1.2 — Paystack payments

- [ ] Provision and retrieve dedicated Paystack test accounts for synthetic customers. Check the eligibility and provider fields that apply to the BVN and NIN paths.
- [ ] Confirm an incoming Demo Bank deposit. Verify a supported way for the admin to initiate the simulation for FR-32. Match the provider confirmation to the request, account, amount, currency, and reference. Verify callback deduplication and recovery from a missed delivery.
- [ ] Verify a successful test payout from Render. Record which failure outcomes Test Mode can simulate and label any local fixtures separately. Reconcile uncertain payouts by their original reference. Record funding requirements, payment coverage, and FR-11 Wallet return support.

## 1.3 — Didit identity verification

- [ ] Create Didit Sandbox sessions with synthetic data. Exercise BVN and NIN separately with liveness and verify the outcome server-side. Prove an international sandbox workflow and record supported fields, challenges, and payment capability separately.
- [ ] Verify that incomplete, rejected, and stale results leave the test attempt ineligible. Label fixture-based checks separately from provider evidence.

## 1.4 — Supabase Auth and Brevo

- [ ] Verify signup confirmation, sign-in, and password reset from the deployed URL through Brevo's free sender option. Use an inbox outside the Supabase project team.
- [ ] Confirm the server-side session boundary, invalid or reused links, and revoked-session denial. Verify a transactional email from Render over HTTPS.

## 1.5 — Scheduled recovery and errors

- [ ] Prove Supabase Cron can trigger Render after it goes idle. Verify catch-up after an interrupted run and a single durable outcome if a trigger repeats.
- [ ] Confirm a synthetic, redacted error reaches Sentry from both deployed apps. Record the free-plan limits and remove one-off schedules and test controls after the checks.

## Implementation and evidence

### Workspace inspection · 2026-12-07

- The PaySplit root has the assessment briefs and engineering docs. The Silica folder is a separate reference project.
- No PaySplit Git repo, deployment config, or provider credentials were present in the workspace or environment when implementation began. Account-specific provisioning and delivery outcomes remain unverified.
- The machine has Node.js 20 and 22 installed. The project design specifies Node.js 24 for the sandbox apps.

### Provider signup and verification · 2026-12-07

- **Signups complete, as reported by the owner.** Supabase, Vercel, Render, Paystack, Didit, Brevo, and Sentry. Connecting the project and recording test results remain part of this module.
- **Provider changes.** Paystack replaces Kora for payment testing after Kora support confirmed its business registration requirement. Didit replaces Prembly for KYC testing after Prembly’s signup rejected the owner’s free email address.
- **Paystack test deposits and payouts are documented.** Paystack lists dedicated test accounts and uses its Demo Bank UI to create incoming deposits. Its separate Transfers API simulates outgoing payouts. [Test deposits](https://paystack.com/docs/v2/developer-tools/integration/test-payments#dedicated-virtual-accounts) · [Test transfers](https://paystack.com/docs/v2/disbursements/transfers/single-transfers)
- **FR-32 remains open.** The earlier review assumed a direct credit API was required. The PRD requires admin initiation through the provider and confirmation through the incoming salary event flow. Verify the Paystack flow with an authenticated sandbox test, including a Demo Bank handoff if supported. [FR-32 decision notes](../adr/003-sandbox-provider-boundaries.md#admin-pay-in-fr-32)

### Local setup and hosting scaffold · 2026-12-07

- Set up a PaySplit Git repository and connected the owner's GitHub remote. The local environment, Silica, and private assessment files are ignored.
- Verified the Supabase project's Auth health endpoint returned HTTP 200 using the configured project URL and publishable key. The database URL parses as a session-pooler URL. The Prisma read/write check is separate.
- Added a minimal Express API and a Next.js page that calls it server-to-server. The module has separate local credentials for the web app, cron, and operator. The setup also includes an isolated PostgreSQL schema for test results and session digests.
- The Node 24 download passed checksum verification, but its binary cannot run on this Mac's macOS 11. Local verification uses the installed Node 22. Render and Vercel use the project’s Node 24 setting.
- The first dependency install exhausted disk space. The owner freed space and installation resumed using the already downloaded packages.
- **Paystack account provisioning** — Test-key authentication and creation of one synthetic customer passed. Listing dedicated accounts and creating one with `test-bank` both returned HTTP 403. Paystack reported that Dedicated NUBAN is unavailable for this business. Salary-account provisioning, receipt, and FR-32 remain open.
- **Paystack payout** — Registering the documented test recipient returned HTTP 201. Initiating a sandbox transfer returned HTTP 400 because third-party payouts are disabled for the Starter Business account. A provider decision is open for both collection and payouts.

### Local implementation checkpoint · 2026-12-07

- [Express routes](../../apps/api/src/app.ts) separate the public health check, authenticated operator and scheduled jobs, and provider callbacks. The database records each received provider event key once and keeps unfinished cron probes across process restarts.
- [Next.js hosting check](../../apps/web/app/page.tsx) reads the database check through the server-only API helper. The [auth probe](../../apps/api/src/auth-probe.ts) uses Supabase email codes and gives the browser only an opaque, short-lived cookie via the [web action](../../apps/web/app/sandbox-auth/actions.ts). Password reset and logout invalidate stored probe sessions.
- [Provider checks](../../apps/api/src/providers.ts) use Paystack Test Mode, an explicit Didit sandbox scenario, and Brevo’s HTTPS API. The payout probe claims a reference before submission and uses it to check an uncertain result. Sentry checks send fixed messages with no request data.
- **Automated checks** — Both production builds passed. The tests cover service-token separation, persisted webhook keys, stale signatures, live-key rejection, certificate configuration, and revoked or expired sessions.
- **Database TLS** — The default trust stores rejected the Supabase certificate. With the [provider's public CA](../../apps/api/prisma/supabase-ca.crt), the PostgreSQL driver verified the session pooler's certificate and opened a connection. Its SHA-256 fingerprint is `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`. [Supabase SSL settings](https://supabase.com/docs/guides/platform/ssl-enforcement)
- **Prisma migration** — Applied `20261207000100_sandbox_checks` to the hosted `sandbox` schema. Prisma’s native TLS path rejected the CA on macOS 11. For this run, Prisma connected through a temporary loopback bridge that verified the CA and hostname before forwarding over TLS to Supabase. The bridge closed after the migration. Created a restricted runtime role and verified that it can use the check tables and is denied schema creation and migration metadata.
- **End-to-end smoke check** — Local Next.js called local Express, which read and wrote hosted Supabase using the restricted role. A hosting marker and pending cron job survived restarting Express. Two subsequent triggers completed the job once. Anonymous requests were denied. The browser response omitted the BFF token.
- **Supabase Cron** — Enabled `pg_cron` and `pg_net`. A self-removing Supabase Cron job wrote its check to PostgreSQL, and Supabase recorded the run as `succeeded`. The separate cold-start HTTP test still needs a Render deployment.
- **Didit decision fixtures** — The [provider check](../../apps/api/src/providers.ts) now requires the configured workflow ID and the latest successful identity and liveness results. It rejects expired sessions and keeps pending or declined attempts ineligible. The [API tests](../../apps/api/src/app.test.ts) cover the positive path and five negative cases. All 12 local tests passed. The hosted checks still need the Didit Sandbox key and workflows. [Didit decision API](https://docs.didit.me/sessions-api/retrieve-session)
- **Scheduled HTTPS** — Supabase Cron queued an HTTPS request through `pg_net` and received HTTP 200 from the PaySplit Auth health endpoint. The result was persisted, and the one-off schedule and temporary credential were removed. The Render scheduler token is in Supabase Vault, and the PaySplit database runtime role cannot read it. The cold-start test against Render is a separate check.
- **Auth verification failure** — Submitted an invalid synthetic code for each of signup confirmation and password recovery. Hosted Supabase Auth rejected both with HTTP 403. PaySplit returned 401 without setting a cookie or creating a session. The API now reports a provider outage as 503. Successful code delivery and reuse checks still need Brevo and a test inbox.

Run these from the project root after the database setup. The operator token is read from the ignored `.env`.

```sh
pnpm probe POST /internal/operator/hosting
pnpm probe POST /internal/operator/jobs '{"reference":"module-1-restart"}'
pnpm probe POST /internal/cron
pnpm probe GET /internal/operator/jobs/module-1-restart
```

### Hosted verification setup

| Service | Setup |
| --- | --- |
| Render | Use **New → Blueprint** to import `Emmyziung/paysplit` and select `main`. The [Blueprint](../../render.yaml) defines one free Node service in Frankfurt near the Supabase project. Paste the current `DATABASE_URL`, `BFF_TOKEN`, `CRON_TOKEN`, and `OPERATOR_TOKEN` from the local `.env` into Render's setup form. |
| Vercel | Use **Add New → Project → Import** for the same GitHub repository. Choose Next.js with root directory `apps/web`. Set `PAY_SPLIT_API_URL` to the HTTPS Render URL and copy the same `BFF_TOKEN`. |
| Supabase | Keep the migration account local. Configure Render with a separate runtime account. Set Auth’s Site URL to the Vercel URL. Use the Brevo SMTP sender and include `{{ .Token }}` for the signup and recovery checks. Link to `{{ .SiteURL }}/sandbox-auth` so the test operator can enter the one-time code without putting it in the URL. |
| Cron | Use the Vault entry `paysplit_module1_cron_token` for the protected Render endpoint. This entry already holds the same `CRON_TOKEN` required by the Render setup. Record the HTTP response and persisted job status after Render has gone idle. |

Enter values in each service's environment settings. Keep API credentials on Render. The browser-facing app uses its BFF credential and only web-specific settings.

The Render Blueprint passed a local configuration check. Both apps built from a fresh copy of the Git checkout using the frozen lockfile and an empty credential environment. These build checks ran on Node 22 on this Mac. The hosted Node 24 build is a separate check.

Render's first Node 24 build stopped with `Invalid URL` while loading the Prisma migration configuration. The [generation config](../../apps/api/prisma.generate.config.ts) now lets the API build without reading database settings. The API validates the URL at startup, and Prisma still validates it when connecting for migrations. In Render's **Environment** tab, paste only the value of the restricted `DATABASE_URL` from the local `.env`, starting with `postgresql://` or `postgres://`. Leave off the variable name and surrounding quotes. The API built locally with the same kind of malformed setting. Startup and the migration command both rejected that value without printing it. All 16 local tests passed.

### First Render deployment · 2026-12-07

- The owner deployed the [Render API](https://paysplit-sandbox-api.onrender.com/healthz). The health check returned 200. The protected hosting route denied an unauthenticated call and accepted the BFF token, then read the existing test marker in Supabase.
- The hosted operator credential returned 401 and needs to match the local `OPERATOR_TOKEN`. The scheduled route accepted the cron token and refused the BFF token. Added the process start time to the authenticated hosting and scheduler responses so we can verify whether the scheduled request starts a cold instance.

### Deployed web and scheduled job · 2026-12-07

- The deployed page returned HTTP 200 and displayed **Database round trip verified**. Its response omitted the BFF token. The API release with the process timestamp read the hosting marker created before the deployment. [Vercel sandbox](https://web-seven-pink-t02m901gir.vercel.app)
- Render still returned 401 for the local operator credential. To test cron independently, queued one synthetic job directly in the sandbox database.
- At 4:39 p.m. Lagos time, a one-off Supabase Cron schedule used the Vault token and `pg_net` to call Render. The endpoint returned HTTP 200 and completed one job. The schedule removed itself. A repeated trigger completed zero jobs and preserved the first completion time.
- Render reported the same process start time before and after the callback. Repeat the test with the API and web preview idle for the whole window. [Render's free instance idle rules](https://render.com/docs/free#spinning-down-on-idle)

Next, set Render's `OPERATOR_TOKEN` to the value in the local `.env` and select **Save and deploy**. After the deploy is live, verify the operator credential and run the idle test again.
