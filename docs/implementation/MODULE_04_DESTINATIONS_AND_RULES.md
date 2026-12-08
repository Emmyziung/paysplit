# Module 4 — Wallets, Beneficiaries, and split rules

**In progress.** [Approved plan and acceptance criteria](../delivery/MODULE_04_DESTINATIONS_AND_RULES.md) · [ADR 005](../adr/005-destination-rules-and-confirmation.md)

## 1. Scope

- Build the Wallet, Beneficiary, and split rule checkpoints in that order.
- An email-verified customer can configure drafts. Rule activation requires the current Module 3 activation capability. See the [onboarding domain](../../apps/api/src/modules/onboarding/onboarding.domain.ts).
- The module owns destination configuration, reviewed rule instructions, and their history. Salary receipts, ledger entries, split execution, and payouts follow in Modules 5–7.

## 2. Checkpoints

- Wallets have owner-scoped listing, editing, and archival. Both save paths are wired to the Wallet detail or a preselected rule builder. Linked-rule archival is transactional.
- Beneficiaries resolve a Test Mode account before save and store encrypted recipient details. Bank replacement needs a separate review and current-password confirmation. The prior recipient revision survives and an active linked rule is paused.
- Rules use exact allocation amounts, a single current rule per destination, filters and deterministic priority, and a transactionally consumed review for activation, resumption, and amendments. An amendment does not replace the saved active instruction until confirmation.

## 3. Verification

- Contract generation, lint, and workspace builds passed. The 44 unit and contract tests cover the minor-unit and budget boundaries and the existing API surfaces.
- The migration applied to the existing local test database, a fresh PostgreSQL 17 cluster, and the Supabase assessment database. The assessment migration used a temporary loopback connection with verified TLS to Supabase after Prisma’s direct connection failed. The restricted role cannot delete configuration rows or change prior recipient, rule, or audit records.
- The PostgreSQL checkpoint passed 20 tests. Module 4 cases covered ownership, stale tabs, expired and replayed reviews, concurrent draft creation and activation, wrong passwords, eligibility revocation, provider lookup binding, bank replacement, archival, and rollback after an audit write failure.
- Paystack Test Mode returned HTTP 200 for bank listing and the published synthetic Zenith recipient lookup. The adapter matched the returned account number and bank ID. This checkpoint used read-only requests. [Paystack test recipient instructions](https://paystack.com/docs/v2/disbursements/get-started)
- All six browser checks passed. The local Wallet journey passed both save paths, target removal, activity, and keyboard archival at 320 px. The local Beneficiary browser journey passed account masking, wrong-password rejection, cancellation and confirmation of an active amendment, pause and resumption, and bank replacement.
- The hosted Wallet flow saved and activated a rule for the approved Nigerian sandbox account. The US sandbox account could save a draft and received HTTP 403 on activation review. The hosted Beneficiary lookup reached Paystack and received HTTP 429 on account resolution. The local test key also received 429 with `x-ratelimit-remaining: 100` and no reset header. The adapter now pauses upstream requests per endpoint for the provider's retry window. It uses a 60-second fallback when Paystack supplies no window and returns retry guidance to the customer. A complete hosted Beneficiary save and external activation are still open. [Paystack rate limits](https://paystack.com/docs/v2/api/rate-limits) Empty Wallet and Beneficiary activity in Module 4 comes from their configuration-only state. Before Wallets can receive funds, the ledger module must supply authoritative balances and pending activity to the archival check.

## 4. Hosted setup

- Add the API-only `PAY_SPLIT_RECIPIENT_ENCRYPTION_KEY` to the Render service environment. Use an independent 32-byte base64url secret and retain it for subsequent deploys. The browser never receives the key.
- Apply the additive migration to the Supabase assessment database before using the new routes. Use the existing headers and deployment settings for the BFF and Didit callback.
- The initial bank selection contains Zenith Bank because its synthetic account lookup was verified. Additional banks require verified sandbox coverage before enabling them.
