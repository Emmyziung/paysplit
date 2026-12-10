# Module 4 — Wallets, Beneficiaries, and split rules

**Complete.** [Approved plan and acceptance criteria](../delivery/MODULE_04_DESTINATIONS_AND_RULES.md) · [ADR 005](../adr/005-destination-rules-and-confirmation.md)

## 1. Scope

- Build the Wallet, Beneficiary, and split rule checkpoints in that order.
- An email-verified customer can configure drafts. Rule activation requires the current Module 3 activation capability. See the [onboarding domain](../../apps/api/src/modules/onboarding/onboarding.domain.ts).
- The module owns destination configuration, reviewed rule instructions, and their history. Salary receipts, ledger entries, split execution, and payouts follow in Modules 5–7.

## 2. Checkpoints

- Wallets have owner-scoped listing, editing, and archival. Both save paths are wired to the Wallet detail or a preselected rule builder. Linked-rule archival is transactional.
- Beneficiaries resolve a Test Mode account before save and store encrypted recipient details. Bank replacement needs a separate review and current-password confirmation. The prior recipient revision survives and an active linked rule is paused.
- Rules use exact allocation amounts, a single current rule per destination, filters and deterministic priority, and a transactionally consumed review for activation, resumption, and amendments. An amendment does not replace the saved active instruction until confirmation.

## 3. Verification

- Contract generation, lint, and workspace builds passed. The 45 unit and contract tests cover the minor-unit and budget boundaries and the existing API surfaces.
- The migration applied to the existing local test database, a fresh PostgreSQL 17 cluster, and the Supabase assessment database. The assessment migration used a temporary loopback connection with verified TLS to Supabase after Prisma’s direct connection failed. The restricted role cannot delete configuration rows or change prior recipient, rule, or audit records.
- The PostgreSQL checkpoint passed 20 tests. A separate API check verified list order across priority, creation time, and a stable-ID tie. Module 4 cases covered ownership, stale tabs, expired and replayed reviews, concurrent draft creation and activation, wrong passwords, eligibility revocation, provider lookup binding, bank replacement, archival, and rollback after an audit write failure.
- Paystack Test Mode returned HTTP 200 for bank listing and the published synthetic Zenith recipient lookup. The adapter matched the returned account number and bank ID. This checkpoint used read-only requests. [Paystack test recipient instructions](https://paystack.com/docs/v2/disbursements/get-started)
- All six browser checks passed. The local Wallet journey passed both save paths, target removal, activity, and keyboard archival at 320 px. The local Beneficiary browser journey passed account masking, wrong-password rejection, cancellation and confirmation of an active amendment, pause and resumption, and bank replacement.
- On December 8, 2026, the hosted Wallet flow saved and activated a rule for the approved Nigerian sandbox account. The hosted Beneficiary flow resolved a synthetic account through Paystack and verified both save paths. **Save Beneficiary** opened the detail page with the masked account number. **Save and create rule** opened the builder and the external rule activated after a current-password check. The US sandbox account could save a draft, received HTTP 403 on activation review, and was denied access to the Nigerian customer’s Beneficiary detail. Both QA sessions were explicitly revoked.
- Paystack returned HTTP 429 for Zenith code `057` and reported a Test Mode limit of three live-bank resolves per day. Paystack directed sandbox callers to Test Bank code `001`, which resolved the same synthetic account with HTTP 200 and bank ID 24. The adapter lists that bank, verifies the returned lookup details, and respects the provider retry window. [Paystack rate limits](https://paystack.com/docs/v2/api/rate-limits)
- Empty Wallet and Beneficiary activity comes from their configuration-only state. Before Wallets can receive funds, the ledger module must supply authoritative balances and pending activity to the archival check.
- The assessment database contains the encrypted test recipient and its active rule. The test window produced zero Paystack events. No ledger, receipt, hold, or payout storage was introduced in Module 4.
- GitHub Actions passed the full implementation checkpoint at `bef7296`. [PaySplit checks](https://github.com/Emmyziung/paysplit/actions/runs/48158929854)

## 4. Hosted setup

- Add the API-only `PAY_SPLIT_RECIPIENT_ENCRYPTION_KEY` to the Render service environment. Use an independent 32-byte base64url secret and retain it for subsequent deploys. The browser never receives the key.
- Apply the additive migration to the Supabase assessment database before using the new routes. Use the existing headers and deployment settings for the BFF and Didit callback.
- The bank selection uses Paystack Test Bank (code `001`). The normal NGN bank-list response omitted that test code, so the app exposes the verified sandbox bank explicitly. Select it with the published synthetic account number `1000000001`. [Paystack synthetic account](https://paystack.com/docs/v2/disbursements/get-started)

## 5. Local development

The local development database is migrated. The ignored development configuration has its own recipient encryption key and uses the existing Paystack test credentials. Start the API and web app in separate terminals. [Development setup](MODULE_02_ACCOUNT_ACCESS.md)

```sh
node scripts/with-env.mjs .env.paysplit-dev pnpm api
node scripts/with-env.mjs .env.paysplit-dev pnpm web
```

## 6. Customer review updates

Create Wallet, Add Beneficiary, and Create Split Rule use a centered dialog over the corresponding list. The dialog traps focus, supports Escape, and scrolls on short screens. Wallets use one horizontal row, and Wallet and Split Rule details show a mobile Back link. Beneficiary detail uses the provider-verified name and masked bank details. [Design references](../design/MODULE_04_DESTINATIONS_AND_RULES.md)

**Review & activate** creates a draft and immediately requests the existing activation review. The backend still checks the saved version, eligibility, and the allocation budget. **Confirm activation** sends the review reference and the current password when required. **Cancel** returns to the rules list and leaves the draft. If review creation fails after save, the form links to the saved draft so a retry can continue there.

Data panels and individual forms use the PaySplit mark to indicate work in progress. Motion stops when the browser requests reduced motion.

The Chromium checks confirmed the modal flow, keyboard access to the Wallet overview at 320 px, direct activation review, wrong-password rejection, and cancellation back to the saved draft. All 20 PostgreSQL cases passed.

The shared signed-in dialog now uses the faded Figma header artwork. Chromium verified the artwork, heading focus, and close link at 390 px and 1440 px. The sign-in page uses its existing styling. Both destination and split-rule browser scenarios passed. [Design and asset](../design/MODULE_04_DESTINATIONS_AND_RULES.md)
