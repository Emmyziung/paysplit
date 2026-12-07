# Module 1 — Sandbox and hosting

**Status:** Sandbox code in progress. Supabase Auth connectivity passed. Hosted provider checks remain open.

Module 1 proves the free sandbox integrations before the product flows depend on them. Use provider fixtures, controlled test inboxes, and simulated money. The [execution plan](../delivery/FULL_STACK_EXECUTION_PLAN.md#module-1--prove-the-sandbox-and-hosting) defines the completion gate.

## 1.1 — Hosting and database

- [ ] Deploy the minimal Next.js web page and Express API. Verify the HTTPS call from Vercel to Render.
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
- **Paystack verified:** test-key authentication and creation of one synthetic customer passed. Listing dedicated accounts and creating one with `test-bank` both returned HTTP 403, `Dedicated NUBAN is not available for your business`. This account cannot yet prove salary account provisioning, receipt, or FR-32. The beneficiary-payout check is separate.

### Local implementation checkpoint · 2026-12-07

- [Express routes](../../apps/api/src/app.ts) separate the public health check, authenticated operator and scheduled jobs, and provider callbacks. The database records each received provider event key once and keeps unfinished cron probes across process restarts.
- [Next.js hosting check](../../apps/web/app/page.tsx) reads the database check through the server-only API helper. The [auth probe](../../apps/api/src/auth-probe.ts) uses Supabase email codes and gives the browser only an opaque, short-lived cookie via the [web action](../../apps/web/app/sandbox-auth/actions.ts). Password reset and logout invalidate stored probe sessions.
- [Provider checks](../../apps/api/src/providers.ts) use Paystack Test Mode, an explicit Didit sandbox scenario, and Brevo’s HTTPS API. The payout probe claims a reference before submission and uses it to check an uncertain result. Sentry checks send fixed messages with no request data.
- **Verified locally:** production builds for both apps and four API tests. The tests prove service-token separation, webhook signature requirements, persistence-call deduplication, and rejection of stale signatures and live keys. They use fixtures. Provider and hosted deployment evidence is tracked separately above.
- **Open:** verified remote database TLS needs the Supabase CA. The current laptop reached the pooler, but the default trust stores rejected its certificate.

Run these from the project root after the database setup. The operator token is read from the ignored `.env`.

```sh
pnpm probe POST /internal/operator/hosting
pnpm probe POST /internal/operator/jobs '{"reference":"module-1-restart"}'
pnpm probe POST /internal/cron
pnpm probe GET /internal/operator/jobs/module-1-restart
```
