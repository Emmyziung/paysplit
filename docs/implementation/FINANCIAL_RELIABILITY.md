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
- These checks used controlled provider responses and local test data. Hosted migration, scheduler, and provider acceptance for the repaired branch are pending release approval.
