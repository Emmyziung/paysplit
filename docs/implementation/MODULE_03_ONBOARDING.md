# Module 3 — Profile, KYC, and financial eligibility

**Complete.** Implemented and verified the Module 3 scope of FR-02 through FR-06. [Execution plan](../delivery/FULL_STACK_EXECUTION_PLAN.md#module-3--profile-kyc-and-financial-eligibility)

## 1. Scope and decisions

- The assessment markets are Nigeria, Argentina, and the United States. Enable KYC for configured sandbox workflows. Argentina and the United States have no verified payment rails for this assessment.
- The user selects BVN or NIN once in Didit. PaySplit requires a server-verified Nigerian lookup match and liveness. The exact identifier type is recorded only when the decision proves it. Argentina and the United States use country-specific document capture and liveness.
- Use local fixtures for the onboarding suite and the real provider on the hosted sandbox for acceptance. [Module 1 evidence](MODULE_01_SANDBOX.md#13--didit-identity-verification)

## 2. Implementation checkpoints

- Profile and verification records use the existing customer and restricted PostgreSQL runtime role. Existing customers start with no country, phone, or verification attempt.
- The server-side onboarding contract exposes profile and verification status, the next action, and derived capabilities. A country change supersedes the old attempt. Didit callbacks enqueue a readback, and duplicate or late notifications cannot approve an outdated attempt.
- The profile screen and dashboard reuse the saved Figma layout and artwork. The official Figma connection reached the Starter quota. The local comparison uses the preserved Figma frame at 1440 × 951. The status actions follow the hosted verification flow, and buttons retain the app's accessible contrast. [Profile basics frame](https://www.figma.com/design/GiALlWNgyRYVlFl7jQZKp7/PaySplit--Copy-?node-id=6096-31261), [desktop comparison](../design/.references/module-03-profile-side-by-side.png), [mobile capture](../design/.references/module-03-profile-browser-320.png)

## 3. Hosted setup

- Set the Render API's `PAY_SPLIT_WEB_ORIGIN` to `https://www.splitpay.cv` so new Didit sessions return to `https://www.splitpay.cv/onboarding/return`. The [hosting record](MODULE_01_SANDBOX.md#16-assessment-domain) tracks verification of the new domain and return flow.
- Set the five grouped Didit settings from `.env.example` on the Render API. The Nigeria workflow offers both lookups. The Argentina and US workflows each restrict document capture to the corresponding passport and include passive liveness.
- Register `https://paysplit-sandbox-api.onrender.com/webhooks/didit` in the Didit sandbox as a v3 destination for `status.updated` and `data.updated`. The destination signing secret belongs in the API environment.
- Supabase Cron job `paysplit-kyc-reconcile` is active in the assessment project. It checks for due readbacks once a minute and only calls Render when work is due. Render processes a bounded batch through the existing authenticated cron endpoint using the token in Supabase Vault.

## 4. Acceptance evidence

- Applied the onboarding migration to local development, test, and Supabase assessment databases. The assessment migration used a temporary loopback connection that verified the remote TLS certificate after Prisma's direct connection failed. PostgreSQL integration checks passed for invalid fields, cross-customer isolation, duplicate attempts, pending review, invalid and repeated webhooks, revocation, and international payment restrictions.
- Lint, builds, 34 unit and contract tests, and 10 PostgreSQL integration tests passed. The local Chromium onboarding check passed at 320 px. It covered validation, reopening the same hosted attempt, ignoring browser-return status hints, polling the verified result, and keeping unsupported payments disabled.
- Didit returned HTTP 201 for new sandbox sessions in all three configured markets and HTTP 200 for decision readback.
- Vercel and Render served the onboarding release at `86f7a63`. The deployed US QA user registered, confirmed email, saved a profile, and opened the Didit capture session. The new reader recognized Module 1’s completed BVN, NIN, and Argentina approvals. The historical records confirm provider compatibility; the new hosted attempts establish the Module 3 journey.
- Didit sent genuine signed callbacks for an official sandbox pending-review simulation and then a declined simulation against the US QA session. The scheduled job fetched both decisions without a user refresh. The deployed API returned all restricted capabilities disabled and draft configuration allowed while the session was rejected.
- The new hosted BVN, NIN, and Argentina passport captures all reached approval in Didit and PaySplit. The authenticated onboarding API granted eligibility for salary account provisioning and payouts to the two Nigerian accounts and kept both restricted for the Argentina account.
- The US workflow stored its passport enable flag as a boolean. After the switch to the documented numeric flag, the replacement hosted session reached passport capture and Didit approved the US passport and liveness. PaySplit recorded the matching approval. The authenticated API allowed draft configuration and kept salary account provisioning, rule activation, split execution, payouts, and Wallet returns disabled for the US account. [Didit workflow configuration](https://docs.didit.me/management-api/workflows/create#basic-kyc-workflow)
- All four current attempts had approval timestamps and server-side decision audit entries. The deployed US dashboard and onboarding pages showed approval at 390 px, and the dashboard showed that salary accounts and transfers were unavailable for the US.
- GitHub Actions exposed a clean-install permission gap. The runtime role could not insert webhook receipts because the grants on the older sandbox tables had been provisioned outside Prisma. The additive migration `20261208000300_sandbox_runtime_callbacks` makes those grants repeatable. All 10 integration tests passed after applying every migration to a fresh isolated PostgreSQL 17 database with the restricted role.
- On December 8, 2026, the full GitHub Actions checkpoint at `c4ee63e` passed lint, builds, unit and contract tests, PostgreSQL migrations and integration tests, and the Playwright suite. [GitHub Actions run](https://github.com/Emmyziung/paysplit/actions/runs/48130497604)

## 5. Close onboarding after first approval

- The API checks historical approval before allowing a country change or new identity verification. It uses the existing attempt history and serializes approval with profile changes. The dashboard and onboarding route use the same completion flag.
- An approved customer can edit their phone in Profile & Settings. Provider revocation continues to block restricted operations. [Customer account access decision](../adr/004-customer-account-access.md) · [Onboarding tests](../../apps/api/src/modules/onboarding/onboarding.integration.test.ts)
