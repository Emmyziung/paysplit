# ADR 003 · Sandbox integrations and provider boundaries

**Status:** Proposed for foundation approval · **Date:** 2026-12-06

## Context

The assessment requires free, real provider integrations using test funds and synthetic identity data. Access and capabilities vary by account, market, and host.

## Decision

- Give each provider a narrow adapter. Normalize outcomes and expose capabilities per market.
- Enable only tested environments and supported markets. Reject live-payment configuration.
- Authenticate callbacks and save them before acknowledgement.
- Use authorized sandbox accounts and keep redacted evidence for each demonstrated flow.

See the [architecture](../engineering/ARCHITECTURE.md) and [security](../controls/SECURITY.md).

### Provider selection · 2026-12-07

Use **Paystack Test Mode** for payment verification and **Didit Sandbox** for KYC verification. Supabase Auth handles signup, sign-in, and recovery. See the [Module 1 record](../implementation/MODULE_01_SANDBOX.md) for signup status, provider selection history, and test evidence.

### Sandbox evidence

- **Auth** — Prove signup, verification, login, recovery, MFA/step-up, server-side sessions, and delivery to approved recipients. Check built-in email quotas. [Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
- **KYC** — Test Nigerian BVN and NIN workflows with liveness, plus supported international workflows. Check interrupted attempts and verify the result server-side. [Didit Sandbox](https://help.didit.me/getting-started/sandbox-and-testing)
- **Payments** — Provision a dedicated Paystack test account per eligible user. Confirm a simulated deposit and a payout, including reconciliation and retry safety. Verify limits and conditional Wallet returns. [Paystack test payments](https://paystack.com/docs/v2/developer-tools/integration/test-payments) · [Paystack transfers](https://paystack.com/docs/v2/disbursements/get-started)
- **Email** — Test Brevo’s free sender route without a custom domain. Verify signup and reset delivery to an inbox outside the Supabase project team. [Brevo sender policy](https://help.brevo.com/hc/en-us/articles/14925263522578-Comply-with-Gmail-Yahoo-and-Microsoft-s-requirements-for-email-senders)
- **Hosting and jobs** — Verify TLS, callbacks, database transactions, independent triggers, restart recovery, and free limits. [Vercel limits](https://vercel.com/docs/limits) · [Render free limits](https://render.com/docs/free) · [Supabase Cron](https://supabase.com/docs/guides/cron)

### Admin pay-in (FR-32)

FR-32 requires the admin to initiate a simulated pay-in through the provider for the selected user and amount. The deposit must exercise the provider event flow used to confirm incoming salary. The sandbox supplies the test funds. Match the confirmed deposit to the admin request before processing the split.

A manual Demo Bank deposit can prove receipt and reconciliation. Verify whether a supported Demo Bank handoff or another supported Paystack flow lets the admin initiate that same simulation from the PaySplit admin flow. The implementation method remains open until tested. [Paystack test payments](https://paystack.com/docs/v2/developer-tools/integration/test-payments#dedicated-virtual-accounts)

## Alternatives and consequences

- SDK calls in the split engine would couple financial policy to vendor statuses.
- Fixtures are useful for failure tests. The deployed assessment still requires a real provider.
- Multiple adapters upfront add integration work. Narrow ports can support several markets behind one verified provider and allow another adapter when needed.

Verify provider and host capabilities before committing to the proposed choices.

### Assessment approval freshness

Start independent Didit readback at 23 hours. Suspend new financial actions at 24 hours from the last bound approval or immediately on a signed change awaiting verification. A routine outage before the cutoff leaves the last approval usable until its expiry. A missed revocation can remain undetected during that interval. Submitted transfers still require reconciliation. [Implementation and recovery](../implementation/FINANCIAL_RELIABILITY.md)
