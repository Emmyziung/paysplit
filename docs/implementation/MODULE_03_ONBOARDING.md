# Module 3 — Profile, KYC, and financial eligibility

**In progress.** Implement FR-02 through FR-06. [Execution plan](../delivery/FULL_STACK_EXECUTION_PLAN.md#module-3--profile-kyc-and-financial-eligibility)

## 1. Scope and decisions

- The assessment markets are Nigeria, Argentina, and the United States. Enable KYC for configured sandbox workflows. Argentina and the United States have no verified payment rails for this assessment.
- The user selects BVN or NIN once in Didit. PaySplit requires a server-verified Nigerian lookup match and liveness. The exact identifier type is recorded only when the decision proves it. Argentina and the United States use country-specific document capture and liveness.
- Use local fixtures for the onboarding suite and the real provider on the hosted sandbox for acceptance. [Module 1 evidence](MODULE_01_SANDBOX.md#13--didit-identity-verification)

## 2. Implementation checkpoints

- Profile and verification records use the existing customer and restricted PostgreSQL runtime role. Existing customers start with no country, phone, or verification attempt.
- The server-side onboarding contract exposes profile and verification status, the next action, and derived capabilities. A country change supersedes the old attempt. Didit callbacks enqueue a readback, and duplicate or late notifications cannot approve an outdated attempt.
- The profile screen and dashboard reuse the saved Figma layout and artwork. The official Figma connection reached the Starter quota, so the existing local reference covers the UI. [Profile basics frame](https://www.figma.com/design/GiALlWNgyRYVlFl7jQZKp7/PaySplit--Copy-?node-id=6096-31261)

## 3. Hosted setup

- Set the five grouped Didit settings from `.env.example` on the Render API. The Nigeria workflow offers both lookups. The Argentina and US workflows each restrict document capture to the corresponding passport and include passive liveness.
- Register `https://paysplit-sandbox-api.onrender.com/webhooks/didit` in the Didit sandbox as a v3 destination for `status.updated` and `data.updated`. The destination signing secret belongs in the API environment.
- Supabase Cron job `paysplit-kyc-reconcile` is active in the assessment project. It checks for due readbacks once a minute and only calls Render when work is due. Render processes a bounded batch through the existing authenticated cron endpoint using the token in Supabase Vault.

## 4. Acceptance evidence

- Applied the onboarding migration to local development, test, and Supabase assessment databases. The assessment migration used a temporary loopback connection that verified the remote TLS certificate after Prisma's direct connection failed. PostgreSQL integration checks passed for invalid fields, cross-customer isolation, duplicate attempts, pending review, invalid and repeated webhooks, revocation, and international payment restrictions.
- The local Chromium onboarding check passed at 320 px. It covered validation, reopening the same hosted attempt, ignoring browser-return status hints, polling the verified result, and keeping unsupported payments disabled.
- Didit returned HTTP 201 for new sandbox sessions in all three configured markets and HTTP 200 for decision readback. These checks confirm session creation and scope. Hosted capture and callback acceptance are still in progress.
