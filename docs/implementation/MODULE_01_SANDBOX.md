# Module 1 — Sandbox and hosting

**Status** — Module 1 complete. Hosting, scheduled recovery, Paystack Test Mode, Didit Sandbox captures, Supabase link-based Auth, Brevo, and Sentry passed the sandbox checks. The temporary controls were removed and both deployments were verified.

Module 1 proves the free sandbox integrations before the product flows depend on them. Use provider fixtures, controlled test inboxes, and simulated money. The [execution plan](../delivery/FULL_STACK_EXECUTION_PLAN.md#module-1--prove-the-sandbox-and-hosting) defines the completion gate.

## 1.1 — Hosting and database

- [x] Deploy the minimal Next.js web page and Express API. Verify the HTTPS call from Vercel to Render.
- [x] Commit and read back a Prisma test record in Supabase PostgreSQL. Verify it survives a redeploy and that restricted routes require the intended credentials.

## 1.2 — Paystack payments

- [x] Provision and retrieve dedicated Paystack test accounts for synthetic customers. Record when Paystack requires separate BVN-based customer validation.
- [x] Prove the FR-32 sandbox provider path through Demo Bank. Verify the dedicated-account deposit and genuine payment webhook. The PaySplit admin screen and request tracking are later-module work.
- [x] Verify the deposit receipt through Render. Demonstrate missed-webhook recovery using a real Paystack test deposit with an empty isolated event inbox, and verify callback deduplication.
- [x] Verify a successful test payout from Render. Record observed failure outcomes, funding requirements, payment coverage, and the conditional FR-11 Wallet return limit. Reconcile the payout by its original reference.

## 1.3 — Didit identity verification

- [x] Exercise BVN and NIN in distinct Didit Sandbox captures. Render verified that Didit approved the lookup and liveness for both sessions. The owner confirmed which option was selected in each session.
- [x] Verify one international sandbox document workflow and liveness through Render. Payments coverage for that country requires its own evidence.
- [x] Verify that incomplete, rejected, and stale results leave the test attempt ineligible. The evidence below distinguishes provider simulation from local decision fixtures.

**Module 3 handoff** — Didit returned a combined registry label on the Nigerian sessions and did not identify the selected method in its decision. The sandbox test operator confirmed the selections, and Render verified both provider outcomes independently. The application still needs reliable provider evidence linking the selected method to the result before it can use that result for financial eligibility.

## 1.4 — Supabase Auth and Brevo

- [x] Verify Brevo signup delivery, Supabase link confirmation, and sign-in at the deployed URL.
- [x] Request password recovery from the deployed URL and verify Brevo delivery, the Supabase password change, and rejection of a reused recovery link.
- [x] Confirm the server-side session boundary and denial of the previous session after sign-out. Verify a transactional email from Render over HTTPS.
- [x] Verify that a fresh recovery link returns the user to deployed PaySplit. Email links were used for this run. The owner deferred the alternative six-digit flow.

## 1.5 — Scheduled recovery and errors

- [x] Prove Supabase Cron can trigger Render after it goes idle. Verify catch-up after an interrupted run and a single durable outcome if a trigger repeats.
- [x] Confirm a synthetic, redacted error reaches Sentry from both deployed apps and record the free-plan limits.
- [x] Remove temporary test controls after the checks. Verify deployed cleanup and retain the durable evidence. The one-off schedules were removed after their verification runs.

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

- [Express routes](../../apps/api/src/app.ts) separate the public health check, authenticated cron, and provider callbacks. The database records each received provider event key once and keeps unfinished cron checks across process restarts.
- The [Next.js hosting check](../../apps/web/app/page.tsx) reads the database check through the server-only API helper. The Auth probe used for the recorded session checks is preserved in Git at `ad0a4aa`.
- The provider checks used Paystack Test Mode, Didit Sandbox and Brevo’s HTTPS API. The payout probe claimed a reference before submission and used it to check an uncertain result. The previous Paystack and Brevo probes are preserved at `dad1d9f`, and the Didit probe at `ad0a4aa`. Sentry checks sent fixed messages without request data.
- **Automated checks** — Both production builds passed. The tests cover service-token separation, persisted webhook keys, stale signatures, live-key rejection, certificate configuration, and revoked or expired sessions.
- **Database TLS** — The default trust stores rejected the Supabase certificate. With the [provider's public CA](../../apps/api/prisma/supabase-ca.crt), the PostgreSQL driver verified the session pooler's certificate and opened a connection. Its SHA-256 fingerprint is `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`. [Supabase SSL settings](https://supabase.com/docs/guides/platform/ssl-enforcement)
- **Prisma migration** — Applied `20261207000100_sandbox_checks` to the hosted `sandbox` schema. Prisma’s native TLS path rejected the CA on macOS 11. For this run, Prisma connected through a temporary loopback bridge that verified the CA and hostname before forwarding over TLS to Supabase. The bridge closed after the migration. Created a restricted runtime role and verified that it can use the check tables and is denied schema creation and migration metadata.
- **End-to-end smoke check** — Local Next.js called local Express, which read and wrote hosted Supabase using the restricted role. A hosting marker and pending cron job survived restarting Express. Two subsequent triggers completed the job once. Anonymous requests were denied. The browser response omitted the BFF token.
- **Supabase Cron** — Enabled `pg_cron` and `pg_net`. A self-removing Supabase Cron job wrote its check to PostgreSQL, and Supabase recorded the run as `succeeded`. The separate cold-start HTTP test still needs a Render deployment.
- **Didit decision fixtures** — The archived provider check at `ad0a4aa` requires the configured workflow ID and the latest successful identity and liveness results. It rejects expired sessions and keeps pending or declined attempts ineligible. The [API tests](../../apps/api/src/app.test.ts) cover the positive path and five negative cases. All 12 local tests passed. The hosted checks still need the Didit Sandbox key and workflows. [Didit decision API](https://docs.didit.me/sessions-api/retrieve-session)
- **Scheduled HTTPS** — Supabase Cron queued an HTTPS request through `pg_net` and received HTTP 200 from the PaySplit Auth health endpoint. The result was persisted, and the one-off schedule and temporary credential were removed. The Render scheduler token is in Supabase Vault, and the PaySplit database runtime role cannot read it. The cold-start test against Render is a separate check.
- **Auth verification failure** — Submitted an invalid synthetic code for each of signup confirmation and password recovery. Hosted Supabase Auth rejected both with HTTP 403. PaySplit returned 401 without setting a cookie or creating a session. The API now reports a provider outage as 503. Successful code delivery and reuse checks still need Brevo and a test inbox.

These commands were used from the project root during the initial recovery test. The temporary operator hosting and job commands are preserved in the checkout at `554208d`.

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

### Provider setup for the deployed checks

#### Didit Sandbox

Use **Sandbox → Developers → API keys**. Save the sandbox key locally as `DIDIT_SANDBOX_API_KEY`. The sandbox key passed the scenario catalog and workflow list checks. [Sandbox setup](https://help.didit.me/getting-started/sandbox-and-testing) · [Workflow API](https://docs.didit.me/management-api/workflows/create)

| Check | Workflow requirements |
| --- | --- |
| Nigeria | Enable `id_lookup` under `OCR` for `NGA`, with a separate `LIVENESS` step. The hosted lookup lets the tester choose BVN or NIN, enter one 11-digit identifier and the required names, then take a selfie. Run each choice in its own test session. [Nigeria lookup fields](https://docs.didit.me/core-technology/id-verification/non-doc-lookup#nigeria-nga) |
| International | Use the Didit sample Argentina passport to prove document capture and the separate liveness step. Argentina is a test fixture. Confirm eligible payment markets independently in the payment sandbox. [Didit sample documents](https://docs.didit.me/integration/sandbox-testing#the-sample-documents) |
| Decision | Read the session decision server-side. The hosted Nigerian lookup returns its evidence in `id_verifications[].id_lookup`. PaySplit requires an approved Nigerian lookup, a match from the registry for the selected identifier, and an approved liveness result. A response that does not clearly identify the registry stays ineligible. Check incomplete, no-match, provider-error, and liveness failure outcomes. [Decision API](https://docs.didit.me/sessions-api/retrieve-session) · [Sandbox scenarios](https://docs.didit.me/integration/sandbox-testing#non-doc-lookup-and-identity-wallets) |

**Verified on 2026-12-07** — Published the two workflows in the owner's Didit Sandbox and read back both ID configurations and their liveness steps. The API rejected the lowercase liveness value from the create example. Its feature reference specifies `PASSIVE`, which passed. Saved the IDs in the ignored `.env`. Both Nigerian test paths use the one Nigeria workflow, and their test sessions are separate. [Liveness configuration](https://docs.didit.me/management-api/workflows/feature-configs#liveness)

| Real sandbox check through local Express | Observed result |
| --- | --- |
| Open BVN, NIN, and international sessions | All three returned 201. On readback, Didit reported `Not Started` and PaySplit returned `approved: false`. |
| Request a declined BVN test result | Didit accepted the sandbox status simulation. PaySplit read `Declined` and returned `approved: false`. |
| Request an expired NIN test result | Didit accepted the sandbox status simulation. PaySplit read `Expired` and returned `approved: false`. |

Complete the separate hosted lookup and liveness steps to verify an approved result for each path. The status simulations used no identity input and sent no webhooks. [Didit simulation and capture](https://docs.didit.me/integration/sandbox-testing#driving-outcomes-scenarios-magic-values-arming-and-the-simulate-endpoint)

**Decision format checkpoint · 2026-12-07** — Updated the provider check, now archived at `ad0a4aa`, for the published hosted lookup workflows. The two Nigerian test paths share a workflow ID, so its decision also has to identify BVN’s NIBSS registry or NIN’s NIMC registry. A different or ambiguous registry, missing lookup match, stale decision, or failed liveness keeps the attempt ineligible. Added tests for both registry paths and the international document path. The API build and all 21 tests passed. [Didit lookup decision fields](https://docs.didit.me/core-technology/id-verification/non-doc-lookup#what-lands-on-the-session)

Through the local API, the real Didit Sandbox accepted sessions for `lookup_no_match`, `lookup_provider_error`, and `decline_liveness_attack`. All three started ineligible. Approved-result coverage uses decision fixtures. Successful hosted BVN, NIN, and international capture runs are still required to confirm the actual approved provider payloads.

#### Brevo and Supabase Auth

1. In Brevo, verify the email address you want to send from under **Settings → Senders, Domains, IPs → Senders**. A verified free address is the assessment setup. Brevo may substitute its own address for transactional delivery. Free includes 300 email sends per day. [Verify a sender](https://help.brevo.com/hc/en-us/articles/208836149-Create-a-new-sender-From-name-and-From-email) · [Sender replacement](https://help.brevo.com/hc/en-us/articles/14925263522578-Comply-with-Gmail-Yahoo-and-Microsoft-s-requirements-for-email-senders) · [Free limits](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan)
2. In **Brevo → Settings → SMTP & API → SMTP**, copy the login and generate an SMTP key. In **Supabase → Authentication → Email → SMTP Settings**, enable custom SMTP and use these settings. Save the SMTP key directly in Supabase. [Brevo SMTP](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP) · [Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

   | Supabase field | Value |
   | --- | --- |
   | Sender email and name | Your verified Brevo sender address and `PaySplit` |
   | Host and port | `smtp-relay.brevo.com` and `587` |
   | Username and password | The Brevo **SMTP login** and **SMTP key** |

3. In Supabase Auth, set **Site URL** to the deployed Vercel base URL, enable **Confirm email**, and use six-digit email codes for the sandbox form. In **Confirm signup** and **Reset password**, use a subject that names the action and the following email body. [Supabase templates](https://supabase.com/docs/guides/auth/auth-email-templates)

   ```html
   <p>Your PaySplit test code is <strong>{{ .Token }}</strong>.</p>
   <p><a href="{{ .SiteURL }}/sandbox-auth">Open the PaySplit test form</a></p>
   ```

4. In **Brevo → Settings → SMTP & API → API Keys & MCP**, generate a separate API key with transactional email send access. In the ignored local `.env`, set `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, and `SANDBOX_TEST_INBOX`. Use an inbox you control that is outside the Supabase project team. The API uses these three values on Render, alongside `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `AUTH_PROBE_TOKEN` for the Auth check. [Brevo API keys](https://help.brevo.com/hc/en-us/articles/40159485019794-Create-and-manage-your-API-keys)

The acceptance check is delivery to that inbox, confirmation and sign-in through Vercel, password reset, denial of a reused code, and one separate test notification from the API.

**Local delivery verified · 2026-12-07** — The operator route produced one email with subject **PaySplit sandbox test**. Express returned HTTP 202 and Brevo returned HTTP 201 with a message ID. Brevo logged that same message as delivered to the configured test inbox. The configured Supabase Auth project reports that email confirmation is required. Custom SMTP, a successful signup and reset through the deployed app, and the notification sent from Render remain open. [Brevo delivery events](https://developers.brevo.com/reference/get-email-event-report)

#### Sentry

1. In your Sentry Developer organization, create a Node.js project named `paysplit-api` and a Next.js project named `paysplit-web`. Open **Settings → Projects → project → Client Keys (DSN)** in each and copy the DSN. The free Developer plan includes one user, unlimited projects, a 5,000-error quota, and 30-day retention. [Find a DSN](https://docs.sentry.io/concepts/key-terms/dsn-explainer/#where-to-find-your-data-source-name-dsn) · [Developer plan](https://sentry.io/pricing/)
2. The verification run stored both DSNs in the ignored `.env` and used `SENTRY_API_DSN` on Render and `SENTRY_WEB_DSN` on Vercel. The Render operator command and the Vercel **Send test web error** action were temporary. The checkout at `ce910e0` contains the probes used for the recorded run.
3. The owner confirmed both event IDs in Sentry **Issues** for environment `sandbox`. The events used fixed messages and omitted request data. See the evidence below for the event IDs and the cleanup check.

### First Render deployment · 2026-12-07

- The owner deployed the [Render API](https://paysplit-sandbox-api.onrender.com/healthz). The health check returned 200. The protected hosting route denied an unauthenticated call and accepted the BFF token, then read the existing test marker in Supabase.
- The hosted operator credential returned 401 and needs to match the local `OPERATOR_TOKEN`. The scheduled route accepted the cron token and refused the BFF token. Added the process start time to the authenticated hosting and scheduler responses so we can verify whether the scheduled request starts a cold instance.

### Deployed web and scheduled job · 2026-12-07

- The deployed page returned HTTP 200 and displayed **Database round trip verified**. Its response omitted the BFF token. The API release with the process timestamp read the hosting marker created before the deployment. [Vercel sandbox](https://web-seven-pink-t02m901gir.vercel.app)
- Render still returned 401 for the local operator credential. To test cron independently, queued one synthetic job directly in the sandbox database.
- At 4:39 p.m. Lagos time, a one-off Supabase Cron schedule used the Vault token and `pg_net` to call Render. The endpoint returned HTTP 200 and completed one job. The schedule removed itself. A repeated trigger completed zero jobs and preserved the first completion time.
- Render reported the same process start time before and after the first callback. That run verified job delivery on a warm instance. [Render's free instance idle rules](https://render.com/docs/free#spinning-down-on-idle)

### Scheduled cold start · 2026-12-07

| Lagos time | Observed result |
| --- | --- |
| 5:07:00 p.m. | Supabase Cron queued the authenticated POST to Render and removed the one-off schedule. |
| 5:08:19 p.m. | Render reported a new API process start, about 79 seconds after enqueue. |
| 5:08:22 p.m. | The API completed one job in Supabase and returned HTTP 200. |
| Replay | The API returned HTTP 200 and zero new completions. The original completion timestamp stayed the same. |

The hosted operator request returned 401 before and after this run. The restricted database role queued the test job so cron could be verified independently. The earlier local restart test covered recovery of an interrupted run.

To copy the exact local operator value on macOS, run this from the PaySplit root.

```sh
sed -n 's/^OPERATOR_TOKEN=//p' .env | tr -d '\r\n' | pbcopy
```

Paste the clipboard into Render → **Environment → OPERATOR_TOKEN** and select **Save and deploy**. Once the service is live, run `pnpm probe POST /internal/operator/hosting` to check for HTTP 200.

### Render configuration verification · 2026-12-07

- Render health returned HTTP 200. The authenticated hosting check reported a process start at 5:48:55 p.m. Lagos time, later than the cron cold-start check. The BFF route returned HTTP 200 and reported the database marker as verified.
- `pnpm probe POST /internal/operator/hosting` targeted Render and returned HTTP 200 with the original Prisma marker timestamp, `2026-12-07T12:07:51.742Z`. Unauthenticated and BFF-authenticated requests to the operator route returned HTTP 401.
- The signed-out [Vercel Auth form](https://web-seven-pink-t02m901gir.vercel.app/sandbox-auth) returned HTTP 200. Render returned HTTP 401 on the Auth session endpoint without a session. A POST using the BFF and Auth probe credentials reached request validation and returned HTTP 400 for an intentionally empty body. That request stopped before calling Supabase.
- The owner reported that the earlier local signup reached Supabase Auth and returned HTTP 500. The local sandbox database role lacks read access to `auth.users`. Before retrying, use Supabase **Logs Explorer → Auth** to identify the matching signup error and **Authentication → Users** to check whether the inbox was registered and confirmed. Signup, recovery, code reuse, session revocation, and the separate Render notification still need end-to-end evidence.
- The Render Didit readback route reported that the lookup was unconfigured for a well-formed synthetic session ID and handle. Add the existing Sandbox API key and workflow IDs to Render before the three hosted capture runs.
- The Render Sentry operator route returned HTTP 404. The route is mounted only when `SENTRY_API_DSN` is configured. Both local DSN entries were blank. The Vercel probe requires a signed-in test account and its Production DSN.
- All 21 API tests passed on local Node 22.23.2.

### Auth diagnosis and Render provider recheck · 2026-12-07

- The Supabase Auth log at `2026-12-07T16:43:58Z` recorded HTTP 500 during confirmation email delivery. DNS could not resolve the configured SMTP host `mtp-relay.brevo.com`. The owner searched **Authentication → Users** and found no user for the test inbox. Set the SMTP host to `smtp-relay.brevo.com` on port `587` in Supabase, then retry through the deployed Vercel form. [Brevo SMTP configuration](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP)
- After the next Render environment update, the hosting operator probe still returned HTTP 200. Render created all three Didit Sandbox sessions with HTTP 201. Each decision readback returned HTTP 200, `Not Started`, and `approved: false`. Hosted capture and approved decisions remain open.
- Both Sentry DSNs are populated in the ignored local environment. The hosted API Sentry probe returned HTTP 202, reported a successful SDK flush, and returned synthetic event ID `918e9775d6a04b1f91f6db26340b8cec`. Confirm the event and its redaction in Sentry Issues. The deployed web probe still needs a verified sign-in.

### Deployed signup after SMTP hostname correction · 2026-12-07

- The owner reported saving the corrected SMTP hostname. At about 7:00 p.m. Lagos time, one signup submission through the deployed Vercel form returned page HTTP 200 with **Signup was rejected**. The page HTTP status describes the rendered form response. The latest provider status and cause are still unknown.
- The Brevo transactional list returned HTTP 200 and showed zero messages to the configured test inbox since that submission. Check the matching Supabase Auth event and test-user status before another attempt.

### Monnify sandbox proof of concept · 2026-12-07

**Keep Paystack in place.** Monnify demonstrated reserved-account provisioning with public sandbox credentials. The admin pay-in, provider event delivery, and automatic external payout remain unproven.

**Assessment fit.** The PRD requires a dedicated salary account (FR-07), validation of beneficiary details where supported (FR-12), automatic and manual split execution (FR-18), safe reconciliation and deduplication (FR-28), and an admin-initiated provider pay-in that exercises normal salary confirmation (FR-32). Wallet-to-salary returns (FR-11) depend on provider support. The Paystack probe in use during the evaluation read back its sandbox salary account, verifies the deposit's account/customer/reference/currency/amount, persists unique provider events, and claims a payout reference before dispatch. The archived probe at `dad1d9f` reconciled by that same reference. It capped receipts at 1,000,000 minor units (₦10,000) and used a fixed ₦100 test payout. The amounts in this isolated Monnify test used naira as specified by Monnify. [Webhook receiver](../../apps/api/src/app.ts) · [FR-32 boundary](../adr/003-sandbox-provider-boundaries.md#admin-pay-in-fr-32)

The requests used Monnify's published public credentials, the sandbox host, a synthetic customer, a documented dummy BVN, and documented dummy bank inputs. Requests ran outside the PaySplit app. Reference suffixes below identify the run without publishing bank numbers or bearer tokens. [Monnify API reference](https://developers.monnify.com/api)

| Requested check | Observed sandbox result |
| --- | --- |
| 1. Authenticate | `POST /api/v1/auth/login` returned HTTP 200, code `0`, `requestSuccessful: true`, a bearer token, and `expiresIn: 1560`. |
| 2. Create a permanent reserved account | `POST /api/v2/bank-transfer/reserved-accounts` with `getAllAvailableBanks: false` and no preferred banks returned HTTP 422 / `99` and asked for preferred bank codes or all available banks. With `getAllAvailableBanks: true`, create and GET by reference both returned HTTP 200 / `0`. The response showed `RESERVED_ACCOUNT`, `GENERAL`, `ACTIVE`, NGN, and two 10-digit accounts at Wema (035) and Sterling (232). The reservation reference ended in `00003`. |
| 3. Programmatically deposit ₦100,000 | Blocked. The official Bank Simulator URL returned HTTP 403 with a Cloudflare block page. The public API reference and the OpenAPI spec bundled with MCP did not expose a documented simulator API for crediting a permanent reserved account. The account transaction history returned HTTP 200 / `0` with `totalElements: 0`. |
| 4. Receive and validate a genuine payment webhook | Blocked. No deposit event was generated. The documented callback configuration is in the merchant dashboard, and the public credential set provided no dashboard access for configuring a receiver. |
| 5. Verify a dummy external account | `GET /api/v2/disbursements/account/validate` returned HTTP 404 / `99`, “Invalid account details supplied,” for the published dummy payout example. The malformed account control and name enquiry on the sandbox-issued collection account returned the same error. A successful external name lookup remains unverified. |
| 6. Check the disbursement wallet balance | `GET /api/v2/disbursements/wallet-balance` returned HTTP 404 / `99`, “Supplied account number does not belong to merchant,” for both the guide's example wallet number and the newly issued collection account number. Omitting `accountNumber` returned HTTP 400 / `99`. The documented customer-wallet list endpoint, filtered to the PoC reference, returned HTTP 400 / `99`, “You're not permitted to access this functionality. Please reach out to support@monnify.com”. Customer wallets are a separate feature from the merchant's disbursement wallet. |
| 7. Execute an external ₦20,000 payout | `POST /api/v2/disbursements/single` with NGN 20,000 and the documented dummy source and destination numbers returned HTTP 404 / `99`, “Supplied account number does not belong to merchant.” |
| 8. Complete a transfer without manual OTP | Blocked before authorization. The rejected payout produced no OTP state. |
| 9. Retrieve final statuses | `GET /api/v2/disbursements/single/summary` on the exact attempted payout reference returned HTTP 404 / `D02`, “Could not find disbursement transaction for given reference.” Collection status lookup for an unknown reference returned HTTP 404 / `99`. The reserved account history was empty. No final `PAID`, `SUCCESS`, or provider-side `FAILED` transaction was observed. |
| 10. Failures and duplicate delivery | The provider rejected the invalid bank input, unmatched wallet, and a repeat of the same reservation reference. The duplicate reservation returned HTTP 422 / `99`, “You cannot reserve an account with the same reference.” Separately, a synthetic event replay in a disposable local SQLite inbox inserted one row on first delivery and zero after reopening the database and replaying it. That result covers the uniqueness rule only. Genuine delivery, retry, and ledger effects remain untested. |

**Documented routes to a retest.** Monnify directs merchants to a browser-based Bank Simulator for sandbox transfers. A merchant-controlled Sandbox account can configure a callback and test that path. Confirm whether Monnify supplies an officially supported programmatic simulator or an acceptable PaySplit-initiated handoff for FR-32. A dynamic checkout account demonstrates a different collection flow. For a sandbox payment event, reconcile it with Monnify's authenticated status endpoint and match the expected reference, reserved account, currency, gross amount and final status before credit. Monnify documents that the `monnify-signature` HMAC-SHA512 header is production-only, plus a sender IP allowlist and duplicate handling. Verify the sandbox delivery and replay separately. [Reserved accounts](https://developers.monnify.com/docs/collections/recurring-payments/reserved-accounts) · [Bank Simulator](https://developers.monnify.com/blog/testing-pay-with-transfer-on-monnify-sandbox) · [Webhooks](https://developers.monnify.com/docs/webhooks) · [Status verification](https://developers.monnify.com/docs/collections/manage-payments/verify-transactions)

The documented payout path requires Monnify-approved third-party disbursements and a merchant-owned source wallet. Request a funded test wallet and a sandbox bank account fixture that passes name enquiry. Monnify says payout OTP is enabled by default in Sandbox and Live and can be disabled on request. It separately documents server-side transaction validation for merchants that enable it. Prove a final successful ₦20,000 payout without manual OTP and a terminal failure or reversal using an approved test fixture before migration. Record whether and when collection settles into the disbursement wallet and which references tie the two together. [Single transfers](https://developers.monnify.com/docs/disbursements/single-transfers) · [Server-side transaction validation](https://developers.monnify.com/docs/disbursements/transaction-validation)

**Official MCP.** Installed `@monnify/mcp-server@1.0.1` in a temporary directory, started it over stdio with the public sandbox credentials, and queried `tools/list`. It advertised 29 tools across collections, verification, utilities, direct debit, and sub-accounts. `monnify_get_reserved_account` read back the active two-bank account; `monnify_verify_bank_account` returned the same dummy-input error as REST. This release advertised no reserved-account deposit simulator, payment webhook receiver, disbursement-wallet balance, outbound disbursement, or payout-OTP control. Its bank-transfer collection tool initiates collection and its card OTP tools authorize card charges. [Official MCP guide](https://developers.monnify.com/docs/integration/mcp-server) · [Official source](https://github.com/Monnify/mcp-server)

### Merchant-owned Monnify sandbox credentials · 2026-12-07

- The owner's Test Mode API key and secret authenticated against the Monnify sandbox. The login returned HTTP 200, code `0`, and a bearer token. The authentication response did not supply a contract code.
- The prior dummy external bank account returned HTTP 404, code `99`, and “Invalid account details supplied” with the owner's credentials too.
- Reserved-account provisioning needs the owner's Test Mode contract code from **Developers → API Keys & Contracts**. Checking the disbursement balance needs the merchant wallet's account number.

### Reserved account on the owner's Monnify sandbox · 2026-12-07

- With the owner's Test Mode contract code, reserved-account creation and readback returned HTTP 200 / `0`. Monnify reported an `ACTIVE` NGN account with one Sterling Bank account number. The account history returned HTTP 200 / `0` with zero transactions.
- The dummy beneficiary still returned HTTP 404 / `99`. The customer-wallet list still denied access. The documented `GET /api/v2/disbursements/single/transactions` returned HTTP 200 / `0` and an empty list. The guide's alternate `/single/list` path returned HTTP 404. Read access to transaction history does not establish payout permission. The source wallet number was absent from the local configuration.
- No sandbox deposit was submitted. The installed tunnel clients could not run on this Mac's version of macOS. Automatic approval review rejected routing the webhook through a public relay without the owner's explicit authorization for that destination.

The owner explicitly approved a temporary Smee relay for the synthetic Monnify webhook. The relay accepted a reachability request with HTTP 200 and delivered it to the isolated receiver, which returned HTTP 400 for the non-payment body as expected. This confirms relay connectivity only. The owner's Test Mode dashboard still needs the temporary transaction completion URL and a ₦100,000 simulator deposit to generate a genuine event.

The owner reported that the dashboard's built-in transfer simulator says it is coming soon and links to the Bank Simulator. Both the owner and the independent HTTPS check received a Cloudflare block from that official simulator (HTTP 403 in the HTTPS check). The sandbox reserved-account history remained empty and no matching webhook reached the local receiver. The dashboard's selected mode could not be confirmed from the Events log. The local receiver and relay listener were stopped, and the owner was asked to remove the temporary URL or restore the previous value until Test Mode is confirmed.

### Monnify dashboard payout and API authorization gate

- The owner simulated a transfer from the Monnify **Transfers** page. The merchant's sandbox transfer-history API and the single-transfer status endpoint both returned HTTP 200 / `0` for an NGN 10,000 disbursement with final status `SUCCESS`. The destination differed from the PoC Sterling reserved account. The reserved-account collection history remained at zero. This proves a dashboard-initiated sandbox payout and API status reconciliation.
- The confirmed transfer exposed its sandbox source wallet. The wallet balance endpoint accepted that source and returned HTTP 200 / `0`, with available and ledger balances both reported as `4999990000`.
- The documented dummy beneficiary and the PoC Sterling account still returned HTTP 404 / `99` from name enquiry. With the verified sandbox wallet, the API accepted an NGN 20,000 transfer to the documented dummy beneficiary with HTTP 200 / `0`. Both the submission and the query by original reference ending in `9848e232` returned `PENDING_AUTHORIZATION`. This confirms API initiation and the manual OTP gate for this account. Final API payout and an OTP-free run remain open.

- The owner supplied authorization for the existing NGN 20,000 sandbox payout. Monnify's authorization endpoint returned HTTP 200 / `0` and `SUCCESS`. A separate lookup by the original reference confirmed the same amount and final status. The sandbox wallet's available balance decreased by exactly NGN 20,000. This verifies a completed API-initiated payout with manual authorization. OTP-free payout and a genuine reserved-account deposit webhook remain open.

### Monnify reserved-account provisioning and attempted pay-in · 2026-12-08

- On the owner's sandbox contract, a separate synthetic NIN-only provisioning request returned HTTP 200 / `0` and an `ACTIVE` reserved account. Independent readback confirmed Wema and Sterling accounts distinct from the prior BVN-only test user's Sterling account. This exercises Monnify account provisioning. Didit remains responsible for PaySplit identity verification and liveness.
- Using the verified sandbox payout wallet, submitted NGN 100,000 through Monnify's transfer API to the existing Sterling reserved account. The transfer reference ending in `e1133802` moved from `PENDING_AUTHORIZATION` to `SUCCESS` after sandbox OTP authorization. The reserved account's collection endpoint repeatedly returned HTTP 200 with zero transactions after the disbursement succeeded. This route has no observed payment receipt and does not prove FR-32.
- The official simulator again returned a Cloudflare HTTP 403. The exact blocking rule is visible to the site operator. Monnify support needs to restore simulator access or provide a supported route that generates a genuine collection event for the permanent sandbox account. We still need to reconcile a confirmed incoming salary and determine when those funds can support an outgoing payout. PaySplit owns each user's allocations and remaining balance.

### Registered Paystack sandbox retest · 2026-12-08

- The authorized Registered Business test key authenticated and retrieved the NGN balance. It created an active Test Bank dedicated virtual account and the test customer endpoint returned that same account. The dedicated-account detail endpoint returned the correct account number but a different embedded customer ID, code, and email. The hosted probe reached Paystack and failed its ownership check. Verify receipt attribution against the test customer's dedicated account and the payment record before changing the guard.
- After verifying that the hosted attempt created no payout for the original reference, the direct test API accepted the NGN 100 transfer. Submission and readback both returned `otp` for the test payout ending in `d1a792cb`. A final payout still needs the business contact's OTP for that transfer. Automatic test payouts still need a verified test-only configuration.
- The hosted Paystack receiver accepted a synthetic test signed with the configured stand-alone value and rejected the legacy signature from the new test key. The owner was asked to remove the stand-alone signing value from Render because this Paystack Test Mode account has no separate signing secret. The official Demo Bank simulator returned HTTP 200. Genuine pay-in and callback delivery remain open.

### Paystack Test Mode salary deposit and webhook · 2026-12-08

- After the Render redeploy, a synthetic callback signed with the current Test Mode key returned HTTP 200. The previously configured stand-alone signing value was rejected with HTTP 401.
- Submitted one NGN 1,000 deposit to the PaySplit synthetic Test Bank account using Paystack's official Demo Bank. Paystack's Verify Transaction API returned `test`, `success`, `NGN`, and `dedicated_nuban`, with matching amount, reference, customer code, and receiver account number. Paystack's Webhook Events API confirmed a genuine `charge.success` delivery to the deployed PaySplit endpoint with HTTP 200. The database held one event for the reference.
- Paystack's API rejected the resend request with HTTP 400. A controlled replay of the exact provider payload, signed with the Test Mode key and sent to Render, returned HTTP 200 and left the database event count at one. Provider-managed resend and missed delivery recovery remain open.
- The hosted receipt check returned HTTP 409 on the verified deposit. The dedicated-account detail response reports a different embedded customer, while the customer readback and verified transaction agree on the actual account linkage. This mismatch requires a PaySplit-side check before the hosted receipt path can pass. The NGN 100 payout ending in `d1a792cb` still returned `otp`.

### Paystack OTP-free test payout · 2026-12-08

- With the account owner's transfer OTP setting temporarily disabled, attempted one NGN 100 sandbox payout from Render. The HTTP request timed out and Paystack initially found no transfer for the reference. Submitted the same test payout reference directly to Paystack to avoid a second transfer.
- Paystack returned HTTP 200 and `success` without requesting OTP. An independent verification returned `domain: test`, the original reference ending in `d14b2d1e`, NGN 100, and final status `success`. Render recorded one genuine `transfer.success` event. The operator was asked to restore the account's original OTP setting immediately after verification.

### Paystack recovery and Render email verification · 2026-12-08

- The Paystack sandbox probes now verify the active Test Bank assignment through the provider's customer lookup and cross-check its account ID and number against the dedicated-account details. An actual sandbox response from the account-detail endpoint reported a different embedded customer, while the customer-side assignment and verified deposit agreed. The receipt also has to match the exact test reference, amount, currency, channel, and receiving account.
- Exercised the updated local HTTP receipt endpoint against the actual ₦1,000 Paystack test deposit with an empty isolated inbox. It recovered a verified receipt without a webhook record. Repeating the request left one receipt, and an incorrect amount returned HTTP 409 without another write. The Render deployment and hosted receipt readback remain open.
- The earlier OTP-gated Paystack test payout ended in `abandoned`. Independent verification returned HTTP 200 and the original test reference. The first OTP-free payout reached `success` through a direct API call.
- The registered integration created active NGN Test Bank accounts with synthetic customer details. Paystack documents separate BVN and linked-bank validation for some business categories. A NIN-only path at Didit does not establish compatibility with those Paystack categories. The verified test payout used the existing test transfer balance. Sandbox collections do not prove settlement into a live disbursement balance. The sandbox can show invalid requests and OTP expiry; this run did not demonstrate a processor failure or reversal. Keep optional FR-11 Wallet-to-salary returns disabled until supported by provider evidence. [Paystack customer validation](https://paystack.com/docs/v2/payments/channels/dedicated-virtual-accounts/validate-customer) · [Test and live behavior](https://paystack.com/docs/api/authentication/)
- Render returned HTTP 202 for the separate PaySplit sandbox notification, and the Brevo event report confirmed delivery of the matching message. The three existing Didit sessions returned HTTP 200 with `Not Started` and `approved: false` on readback.

### Render-initiated Paystack payout · 2026-12-08

- The warmed Render API accepted one NGN 100 Test Mode payout with HTTP 200. Paystack independently confirmed `success`, NGN 100, and the original reference ending in `1cf5aa92`. PaySplit's sandbox database showed the completed payout claim and one matching `transfer.success` webhook. This payout was initiated by Render. The owner was reminded to restore transfer OTP on the borrowed account if still disabled.

### Hosted receipt, Auth diagnostics, and Sentry · 2026-12-08

- Deployed the Paystack receipt fix in `1bbbd90`. Render returned HTTP 200 and verified the original NGN 1,000 deposit. The sandbox database showed zero verified receipts before the call and one afterward. A repeat returned HTTP 200 with one receipt still stored, and a wrong amount returned HTTP 409. The hosted inbox already held the original `charge.success`. The separate empty-inbox recovery run used the same real Paystack transaction.
- The Supabase Auth logs for 19:00 Lagos time on 2026-12-07 show three signup attempts that reached `user_confirmation_requested` and timed out after about 10 seconds with HTTP 504. The Brevo report for the test inbox showed the separate PaySplit notifications and no corresponding confirmation email. After the owner saved SMTP port `2525`, the 09:28 Lagos-time signup on 2026-12-08 was also rejected by the deployed form. A read-only lookup found no user before or after the retry, and Brevo reported no new signup email. The next diagnostic uses Brevo's implicit TLS port `465`. [Brevo SMTP ports](https://help.brevo.com/hc/en-us/articles/10905415650322-Which-SMTP-port-should-I-use-Port-587-465-or-2525)
- The owner confirmed that event `918e9775d6a04b1f91f6db26340b8cec` is visible in Sentry's `paysplit-api` project. The Render SDK limits the event to fixed fields and omits request and user data. The Vercel event still needs verification.

### Signup email after replacing the Brevo SMTP key · 2026-12-08

- On port `465`, Supabase Auth recorded HTTP 500 with Brevo's `535 5.7.8 Authentication failed`. After the owner replaced the SMTP key in Supabase, the 09:45 Lagos-time signup through Vercel returned the prompt to check the test inbox. Brevo confirmed delivery of the matching confirmation email. Email confirmation, sign-in, password reset, code reuse rejection, and session revocation still need verification.

### Hosted sign-in, password recovery, and web Sentry dispatch · 2026-12-08

- Brevo's signup email contained a confirmation link. Supabase showed the intended test account as confirmed. Vercel signed it in with a Secure, HttpOnly, SameSite=Lax cookie. After sign-out, resubmitting the previous cookie showed the account as signed out.
- Requested a password reset through Vercel at 09:54 Lagos time. Brevo confirmed delivery of the recovery email. Supabase verified the link for the test account and accepted the replacement password over HTTPS. Reuse returned HTTP 403 with `otp_expired` and no session. Vercel rejected the former password, accepted the new password, and denied the previous session after sign-out. The password change was completed through Supabase Auth using the delivered link. The PaySplit sandbox code-entry form still requires a code template for a successful end-to-end run. [Supabase password reset](https://supabase.com/docs/guides/auth/passwords)
- Vercel sent the fixed synthetic Sentry event `e7a6b9c9897241ab8ba0d2dc3339f435`. Confirmation in the `paysplit-web` Issues view is pending.

### Didit capture readback and web Sentry confirmation · 2026-12-08

- The owner confirmed receiving the Vercel event in Sentry, completing the two-deployment monitoring check.
- Render read back both submitted Nigerian sessions with provider status `Approved` and PaySplit eligibility `approved: false`. The original captures are available for reconciliation. The local sandbox key returned HTTP 401 on the direct Didit decision request, so the exact eligibility check that failed is still unverified.
- The owner reported that the international passport photo was rejected during capture. Render read back `Not Started` with `approved: false`, so no international liveness outcome reached PaySplit. The published Didit Sandbox flow offers a built-in Argentina passport specimen below the upload component. [Didit sample documents](https://docs.didit.me/integration/sandbox-testing#the-sample-documents)
- On the next readback, Render returned `Approved` and `approved: true` for the international session. The sandbox operator verified the workflow, document decision, liveness decision, and freshness checks.
- Render confirmed an approved lookup and liveness for each Nigerian session. In both decisions Didit names both NIBSS and NIMC in the same source field. The registry-specific check is the only eligibility check that failed. Diagnose whether the decision provides a separate confirmed identifier type before changing the eligibility condition.
- The hosted identifier diagnostics found neither a BVN nor a NIN label in the decision's document type, identifier type, or lookup comparison fields. Both captures are current and approved, while the PaySplit registry gate remains closed. A direct decision read using a valid local sandbox key can inspect other provider fields on the original sessions. Didit also documents separate database-validation service IDs for BVN and NIN. That route was reviewed as an alternative and has no PaySplit sandbox result yet. [Didit Nigeria database validation services](https://help.didit.me/documents-coverage/database-validation-services-africa#nigeria-nga)
- A second redemption of the original signup link returned HTTP 403 with `otp_expired` and issued no session. Both the confirmation link and the recovery link are verified single-use with the current email templates.
- The owner confirmed that the BVN option was selected on the link labeled NIN, and the NIN option was selected on the link labeled BVN. Both captures came from the Nigeria workflow. The two separate hosted captures therefore cover BVN and NIN with liveness. The local link labels record the intended selection. Didit's combined registry label leaves automated identifier attribution unresolved.

### Sentry test control cleanup · 2026-12-08

- Removed the Render synthetic Sentry endpoint and the Vercel synthetic event action in `87f61b1`. After deployment, an authenticated `OPTIONS` request to the removed route returned HTTP 404 while the hosting operator route still advertised POST. Vercel's sandbox Auth page returned HTTP 200 with the account actions present and the Sentry test action absent. The remaining sandbox controls are available for unfinished checks.

### Payment and email test control cleanup · 2026-12-08

- Removed Render's synthetic Paystack account creation, receipt, payout, and Brevo notification commands in `9c57f47`. After deployment, authenticated `OPTIONS` requests to all four returned HTTP 404. Render's health endpoint returned HTTP 200 and the Paystack callback still advertised POST. The existing sandbox evidence and callback records are retained. The prior probes are available in Git at `dad1d9f`.
- Re-read the three Didit decisions on the same deployment. Both Nigerian sessions retained approved lookup and liveness with the registry-specific check failing. The international result remained eligible with approved liveness.

### Hosting and cron test control cleanup · 2026-12-08

- Removed the temporary operator commands for creating the hosting marker and creating or looking up dummy jobs in `4979210`. Render returned HTTP 404 from all three retired commands. Authenticated `OPTIONS` checks verified that the BFF hosting readback, the cron endpoint, and the Didit operator remained available. This check scheduled no work and preserved the existing records.

### Supabase email redirect audit · 2026-12-08

- Inspected the saved signup and recovery email redirect parameters. Both named a local host. The earlier verification proved link redemption and password update through Supabase Auth, plus sign-in from Vercel. The links still need to return to the deployed PaySplit site. Change **Authentication → URL Configuration → Site URL** to the deployed Vercel origin and verify a fresh email. [Supabase redirect settings](https://supabase.com/docs/guides/auth/redirect-urls)

### Final Auth and Didit provider checks · 2026-12-08

- After the owner set the Site URL to the deployed Vercel origin, requested one recovery email through Vercel at 11:37 Lagos time. Brevo confirmed delivery, and Supabase returned HTTP 303 to Vercel with a recovery session. The test session was revoked after verification. The earlier run already confirmed password update, link reuse rejection, and sign-in revocation.
- On `ad0a4aa`, Render independently re-read all three Didit approvals and liveness checks. Neither Nigerian decision included an explicit BVN or NIN type in the subtype or identifier metadata. The owner confirmed the actual browser selections on the two saved sessions, so the provider test records the BVN and NIN captures with their corrected labels. Automated type attribution remains an onboarding integration limitation. No eligibility rule was relaxed during verification.

### Final sandbox cleanup and sign-off · 2026-12-08

- Vercel returned HTTP 404 for the retired sandbox Auth page. Render returned HTTP 404 for both retired Auth endpoints and for Didit session creation and decision readback. Both deployments confirmed the existing database marker. Safe method discovery showed the cron and signed provider callback routes remain available. The cleanup is in `28240d9`.
- The API suite passed all 20 remaining tests, API type checking passed, and the Next.js production build passed. Earlier probe code and regression tests are preserved in Git at `ad0a4aa`. The six-digit Auth option remains deferred by the owner. Didit's shared Nigerian registry label remains a Module 3 integration issue. All three Didit Sandbox captures passed identity and liveness at the provider, with the selected Nigerian identifiers confirmed by the test operator.
