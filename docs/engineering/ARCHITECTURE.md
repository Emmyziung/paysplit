# PaySplit architecture

Build two applications. Next.js renders customer and admin pages. The dedicated API owns permissions, financial state, and money movement. Prisma connects the API to PostgreSQL on Supabase.

```text
Browser ── same origin ──> Next.js BFF ── authenticated ──> PaySplit API
Provider ── verified webhook ────────────────────────────> PaySplit API
Scheduler ── authenticated job trigger ──────────────────> PaySplit API
                                                            │
                                               use cases and domain
                                                   │            │
                                            Prisma / DB    provider adapters
```

See the [backend plan](BACKEND_PLAN.md) and [frontend plan](FRONTEND_PLAN.md) for design and stack choices.

## Web and BFF

```text
Read      Server Component → server-only DAL → API
Write     Form → validated Server Action → server-only DAL → API
Callback  Browser → authenticated or verified Route Handler
```

- Keep the API origin, credentials, sessions, and DTO mapping on the server.
- Use Client Components for interactions such as forms, copying, and approved camera flows. Pass only the data that they render.
- Use Route Handlers for auth redirects, authorized downloads, or narrow status endpoints. Validate each entry point and reject arbitrary upstream URL and header forwarding.
- Render protected pages dynamically. Disable shared fetch caching and set `Cache-Control: private, no-store` on sensitive responses, including downloads and session-cookie responses.
- Use shared caching only for public content. Request-level deduplication can stay within one authenticated request.
- Add loading and error boundaries. Refresh after committed writes and bound polling for pending outcomes. Clear session-scoped state at sign-out and test account switching.

See [Next.js data security](https://nextjs.org/docs/app/guides/data-security) and [authentication](https://nextjs.org/docs/app/guides/authentication).

## Backend ownership

HTTP, webhooks, and jobs enter the same application use cases. Domain logic stays independent of Express, Prisma, Next.js, and provider SDKs.

| Module | Owns |
| --- | --- |
| Identity and eligibility | Profiles, provider identity links, KYC, roles, permissions, and limits |
| Salary accounts | Provisioning, expected dates, verified receipts, and pay-cycle links |
| Destinations and rules | Wallets, Beneficiaries, activation, and versions |
| Execution and ledger | Source claims, rule snapshots, allocation order, reservations, and postings |
| Payouts and reconciliation | References, verification, settlement, reversals, and exceptions |
| Reporting and notifications | Ledger-backed views, exports, and deduplicated in-app and email delivery |
| Admin | Masked support views and sandbox pay-ins that enter the normal receipt flow |

Use module interfaces for cross-module writes and explicit projections for reads. Adapters handle database and provider access. See the [backend plan](BACKEND_PLAN.md#7-main-modules).

## Persistence and asynchronous processing

**Database rules**

- Keep durable records of identities, accounts, receipts, cycles, rules, executions, holds, transfers, journals, inbox/outbox work, notifications, and audit events.
- Preserve references through archival. Enforce required ownership links and uniqueness for rules, source claims, provider references, and posting operations.
- Scope provider references by account and environment where applicable. Index history by owner, date, and stable ID.
- Store UTC instants and a business time zone for local calendars. Separate migration and runtime permissions. Restrict journal inserts to the financial posting boundary.

**Receipt and job rules**

```text
Verify webhook → write inbox → acknowledge
  → verify account, amount, currency, availability, and salary qualification
  → commit receipt, balanced posting, and downstream intent together
```

- Quarantine ambiguous credits or reconciliation mismatches.
- Store jobs durably with bounded batches, reclaimable leases, retry backoff, and exception review.
- Run reminders, recovery, and reconciliation on scheduled ticks. An expected salary date grants no spendable funds.
- Call providers outside ledger write transactions. Persist intents and stable references so work can recover after restart.
- Advance financial state from verified provider evidence or an authoritative status lookup.

See [PostgreSQL concurrency control](https://www.postgresql.org/docs/current/mvcc.html) and the [financial invariants](../controls/FINANCIAL_INVARIANTS.md).

## Environment and exposure

- Separate local, test, and deployed sandbox credentials, callbacks, and data.
- Prefer private API transport where available. Protect public API calls with service identity, webhooks with provider authentication, and jobs with a dedicated credential.
- Expose minimal health responses. CORS and a hidden hostname are insufficient access controls. Job durability comes from PostgreSQL.
- Verify TLS, callback deadlines, pool and quota limits, cold starts, job catch-up, and restart behavior on the deployed hosts.

See the [provider decision record](../adr/003-sandbox-provider-boundaries.md).
