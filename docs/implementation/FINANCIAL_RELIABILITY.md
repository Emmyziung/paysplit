# Financial reliability repairs

## 1. Payout reconciliation

The [worker](../../apps/api/src/modules/payouts/payout-worker.ts) discards stale lookups under its lease and checks recorded success and reversal signals before releasing a hold. A verified conflict after release blocks further spending through the existing financial gates. Worker retries preserve the block.

For an affected sandbox customer, the owner checks the original Paystack reference against the payout recipient, amount, settlement and reversal entries, and any spending since release. Inspect existing payout conflict audit entries as well as the current issue. Record the evidence and obtain owner approval for any correction before clearing a block. Keep unresolved cases blocked.

The restricted local PostgreSQL suite passed all 13 split-execution cases, including callback ordering before and during lookup, conflict retention through an outage, and twelve concurrent recoveries or deposit deliveries.

## 2. Salary receipt recovery

[Deposit verification](../../apps/api/src/modules/salary/salary-deposits.service.ts) keeps transient failures on the same pending inbox row. After eleven unsuccessful checks the worker retries every six hours. Definitive rejection and mismatches enter exception review. For an old exhausted reference, verify the original assignment and evidence before the owner requeues that single row for provider readback.

All 15 salary adapter and deposit checks passed, including recovery by cron without a replacement callback.

## 3. Mandate continuity

[Split authorization](../../apps/api/src/modules/split-execution/split-progress.ts) accepts intervening revisions only when every revision preserves the active instruction and recipient. The original snapshot supplies the historical name and payment details. All 19 execution and rule integration checks passed, including rename and pause/resume during a pending payout.

## 4. Overlapping salary reviews

The existing [review form](../../apps/web/features/salary-account/salary-forms.tsx) confirms a matching, already-credited receipt independently of payroll preferences. The backend checks its original review evidence and current payer and amount. The new response reason uses the existing classification command. All 27 deposit and execution checks passed with one automatic cycle and a separately reviewable receipt.

## 5. Split continuation

A verified payout settles even if eligibility is being refreshed. The [split evaluator](../../apps/api/src/modules/split-execution/split-progress.ts) leaves the next rule queued during that check. The payout transaction sets a nullable `resumeAt` on the original instruction. The [existing payout worker](../../apps/api/src/modules/payouts/payout-worker.ts) rechecks the marker under the customer lock before advancing. Approval resumes once. A definitive loss of authorization skips the remaining instruction. Provider polling and reversal processing use their own due time.

A failed continuation rolls back its postings and keeps its marker. The worker reports the failure, backs off that marker if it is still current, and processes other due work. If the backoff write also fails, the original marker remains eligible for retry. Recovery does not replay previously finalized skips.

## 6. Didit approval freshness

The [eligibility calculation](../../apps/api/src/modules/onboarding/onboarding.domain.ts) and salary-account provisioning require a current bound approval. The existing scheduled job starts readback at 23 hours. A routine outage preserves the previous approval until 24 hours. A signed change or mismatched decision blocks new financial actions while the API verifies the original session. Missing review times require readback. Previously submitted transfers continue through reconciliation.

The [onboarding integration checks](../../apps/api/src/modules/onboarding/onboarding.integration.test.ts) exercise the cutoff, a lost callback, an outage, and a newer change arriving during a readback. The [execution tests](../../apps/api/src/modules/split-execution/split-execution.integration.test.ts) cover approval, revocation, concurrent recovery and a reversal due during a continuation failure.

## 7. Release and recovery

On an approved assessment release, apply the three additive migrations before starting the repaired API. They grant narrow reads for payout events and mandate revisions and add the nullable continuation time with a partial due index. Release the API with the matching salary review contract and web client, then update the existing Supabase job with [the Module 7 cron script](../../scripts/module7-assessment-cron.sql). Check that the job invokes the repaired worker for a due verification and a due continuation. Existing history needs no backfill.

If a rollback becomes necessary, pause dispatch and retain the schema and markers. Resume with a compatible worker before allowing new sends. Review known conflicts, historical exception rows and any missed late reversal individually against provider evidence. A signed reversal can still wake a settled payout beyond its routine one-day check. A permanently missed later reversal requires owner review.

## 8. Final local verification

The complete repair branch passed these checks using the documented Node 22.23.2 fallback and PostgreSQL 17.

- `pnpm lint` and `pnpm contracts:check` passed. All 14 contract tests and 49 API unit tests passed under `pnpm test`.
- All 14 migrations applied to an empty database. `pnpm db:test` passed all 58 integration cases on both the newly created database and the upgraded local test database using the restricted runtime role. PostgreSQL also parsed and planned the updated cron selection query.
- `pnpm build` completed the contracts, API, and production web builds. All nine Playwright customer journeys passed against the final production web build and local fixture API, including payout holds, settlement and reversal across screens.
- One intermediate integration run on this Mac exceeded the existing five-second timeout while browser and unit checks ran concurrently. The two final database runs passed sequentially with the original timeout.
- These checks used controlled provider responses and local test data. The hosted release used the real sandbox integrations below.

## 9. Hosted assessment release

On 10 December 2026, GitHub `main` fast-forwarded to `5080ef5` after the three additive migrations applied to Supabase. Migration history showed 14 successful migrations. A connection using the restricted runtime role verified the event reads, mandate revision reads, and continuation update grant. The direct Prisma connection stopped before applying any changes. The migration succeeded through the temporary TLS-verified loopback bridge documented in the [Module 5 implementation record](MODULE_05_SALARY_ACCOUNT_AND_LEDGER.md).

Render, Vercel, and the main-branch workflow reported success for the release. Hosted sign-in and API health returned HTTP 200. The protected salary and cron endpoints returned HTTP 401 without credentials. [Main-branch CI](https://github.com/Emmyziung/paysplit/actions/runs/48649427866)

The existing Vault-backed Supabase cron job stayed on its one-minute schedule. At 22:21 WAT it returned HTTP 200, read back the synthetic account's genuine Didit sandbox approval, and cleared a no-op continuation on an already settled fixture. The original payout still had one submission and two ledger entries.

A genuine Paystack Demo Bank deposit of ₦1,000 posted at 22:22 WAT. Replaying Run Now confirmation returned the same execution. The scheduled payout run at 22:23 WAT kept the hold while verification was pending. The signed success event was already recorded. The next scheduled check settled it against the original Paystack reference, ending in `53035c35`. PostgreSQL showed one claim, one transfer submission, one signed success event, balanced pairs for the salary receipt, payout and Wallet allocation, and zero open holds.

Paystack verified the ₦100 transfer in Test Mode. Vercel's Beneficiary history and transaction dialog showed that reference as confirmed. The split allocated ₦300 to the Wallet, and the split detail showed ₦600 left in salary. The dashboard's monthly totals matched the API. The initial browser check needed a reference-specific selector because the fixture had two confirmed transfers. The readback reused the settled transaction.

Preflight found two older deposit exceptions marked `unknown_assignment` and no payout conflicts. The release did not requeue those exceptions. Outage and late reversal scenarios remain covered by local fault-injection tests.
