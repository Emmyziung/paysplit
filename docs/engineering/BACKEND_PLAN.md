# PaySplit Backend Design Plan

**Status:** Proposed design for review. Prisma, PostgreSQL hosted on Supabase, Supabase Auth, and a PaySplit-owned API are confirmed.

## 1. Project Goal

Receive confirmed salary, apply the customer's split rules, and explain where the money went. The backend owns the rules, ledger, eligibility checks, and customer and admin data.

Read the [frontend plan](FRONTEND_PLAN.md) alongside this plan. The [full-stack execution plan](../delivery/FULL_STACK_EXECUTION_PLAN.md) defines build order. This plan follows the structure of the [Silica backend plan](../../silica/school-saas-backend-plan.md).

## 2. Core Backend Stack

- **Node.js 24 LTS + strict TypeScript** for both apps.
- **Express 5** for HTTP routing, middleware, and responses.
- **PostgreSQL on Supabase** for PaySplit data. Use **Prisma Client** for database queries and **Prisma Migrate** for schema changes. The proposed version is Prisma ORM 7 with `@prisma/adapter-pg`.
- **Zod 4** for validation. Generate PaySplit's OpenAPI 3.1 document with `zod-openapi` and the frontend types with `openapi-typescript`.
- **pnpm workspaces** with one lockfile. Install and run **PostgreSQL directly on the development machine** for local development and tests.
- **Vitest + Supertest** for tests. **Pino** for structured logs and **Sentry** for redacted errors.

Pin compatible, patched releases when creating the workspace. See [Node.js LTS](https://nodejs.org/en/about/previous-releases), [Express](https://expressjs.com/en/guide/error-handling/), [Prisma PostgreSQL drivers](https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/database-drivers), [zod-openapi](https://github.com/samchungy/zod-openapi), and [openapi-typescript](https://openapi-ts.dev/introduction).

| Service | Job |
| --- | --- |
| Supabase Auth | Passwords, verification, recovery, and MFA |
| Didit Sandbox | Nigerian BVN/NIN, liveness, and supported international identity verification |
| Paystack Test Mode | Dedicated test salary accounts, simulated deposits, and beneficiary payouts |
| Brevo | Auth and transactional email delivery |
| Render + Supabase Cron | Run the API and trigger scheduled work |

Check real sandbox capabilities before relying on the proposed services. PostgreSQL stores pending work. Start with one backend service and a database-backed job queue. See the [provider decision record](../adr/003-sandbox-provider-boundaries.md).

## 3. Repository Structure

```text
apps/
  api/
    prisma/             models and migrations
    src/
      app.ts            compose Express routes and middleware
      server.ts         start the HTTP listener
      modules/          PaySplit features
      infrastructure/   database, provider adapters and jobs
  web/                  Next.js app and BFF
packages/
  contracts/            wire schemas, OpenAPI document and generated types
```

Group routes, services, and repositories by feature. Add files as the feature needs them. Limit workspace package globs to PaySplit.

## 4. Express and Layer Responsibilities

> Express knows how to call the application. The application uses plain TypeScript inputs.

```text
Request → middleware → controller → service → domain / repository
```

- **Middleware** handles request IDs, authentication, request limits, and coarse permissions.
- **Controllers** validate and translate the request, then call one use case.
- **Services** check ownership, permissions, and state. They coordinate writes and adapters.
- **Domain functions** calculate splits and decide which transitions are valid.
- **Repositories** query PostgreSQL through Prisma. **Adapters** handle provider I/O.

A controller passes trusted actor context and validated input into the use case:

```ts
const result = await rules.activate(actor, input);
return res.status(200).json(result);
```

## 5. Customer Ownership and Admin Access

Silica scopes school data by tenant. PaySplit scopes financial records by their **customer owner**.

```ts
return prisma.wallet.findFirst({
  where: { id: walletId, ownerId: actor.userId },
});
```

- Derive the actor from the verified session. Require the owner in customer repository methods, including reads by ID.
- Use separate admin queries with explicit capabilities, masked results, and audit records.
- Authenticate the BFF and user session separately. Callbacks and scheduled jobs have their own credentials.
- Supabase handles identity. The proposed PaySplit session keeps provider tokens on the API server and gives Next.js an opaque cookie credential.
- Check account and KYC state in the backend. Admin MFA and sensitive-action step-up follow the [security controls](../controls/SECURITY.md).

## 6. Validation and API Responses

Parse structure with Zod. The service checks what the request means for that user and resource.

```text
Valid amount format → owned destination → eligible user → sufficient funds
```

- Publish one versioned PaySplit REST contract. Check generated types and API behavior in CI.
- Use explicit commands for activation, Run Now, and admin pay-in. Financial commands bind an idempotency key to the reviewed intent.
- Return an operation reference when work is accepted asynchronously. Use RFC 9457 problem details and a request ID for safe errors.

Keep Prisma types inside the backend. Share only wire schemas and types. See [REST and OpenAPI standards](ENGINEERING_STANDARDS.md#rest-and-openapi).

## 7. Main Modules

| Module | Owns |
| --- | --- |
| Identity and KYC | Profiles, sessions, capabilities, verification attempts and outcomes |
| Salary accounts | Dedicated account provisioning, expected dates, receipts and pay-cycle links |
| Destinations and rules | Wallets, Beneficiaries, recipient references, rule versions and activation |
| Execution and ledger | Receipt claims, rule snapshots, allocations, holds and journal entries |
| Payouts and jobs | Provider inbox, transfer intents, retries, reconciliation and exceptions |
| Reporting and messages | Balances, history, receipts, statements, data exports and notifications |
| Admin and audit | Scoped inspection, test pay-ins, and records of sensitive actions |

## 8. Financial Lifecycle

```text
Confirmed salary → ledger receipt → claim funds → snapshot rules
   → allocate to a Wallet or reserve a payout → reconcile → show result
```

- Verify provider events and record them durably before acknowledging them.
- Automatic splits and **Run Now** share a source-fund claim. Expected salary dates are forecasts.
- Evaluate rules in priority order. A percentage uses the original confirmed salary. An unaffordable rule is skipped. The remainder stays in the salary account.
- Reserve pending payouts and reconcile using the original reference before retrying. Record a reversal as a new linked movement.
- Admin test pay-in starts with the provider and follows the same confirmation path. Cron wakes the backend for recovery, reconciliation, and reminders.

The [financial invariants](../controls/FINANCIAL_INVARIANTS.md) govern all money movements.

## 9. Prisma and Transactions

Keep application tables outside the browser-facing Supabase Data API. Use separate migration and runtime roles, keep ledger writes restricted, and verify the deployed TLS connection and pool limits. See [Supabase database connections](https://supabase.com/docs/guides/database/connecting-to-postgres).

### Local Database Setup

- Start the locally installed PostgreSQL service, as in [Silica's setup](../../silica/README.md#set-up-the-local-database).
- Create separate local development, test, and Prisma shadow databases. Use separate runtime and migration credentials. [Prisma shadow database](https://www.prisma.io/docs/orm/v7/prisma-migrate/understanding-prisma-migrate/shadow-database)
- Keep local connection strings in ignored environment files. Apply Prisma migrations to the intended database and document the setup commands in PaySplit's README.

### Financial Writes

A Wallet allocation posts its journal and outcome together:

```ts
await prisma.$transaction(async (tx) => {
  const posting = await allocations.prepareWalletPosting(tx, command);
  await journal.post(tx, posting);
  await allocations.recordOutcome(tx, posting);
  await outbox.enqueue(tx, posting.event);
}, { isolationLevel: "Serializable" });
```

- Use exact minor-unit amounts and explicit currency. The proposal uses `bigint` in the domain and decimal strings in JSON.
- Enforce ownership links, unique references, balanced journals, and immutable posted records in PostgreSQL.
- Use short Prisma transactions for claims and postings. Retry known transient database conflicts within a bound. Call providers after commit.
- Put checks and grants that Prisma cannot express in reviewed Prisma migration SQL. Keep runtime SQL exceptional, parameterized, and tested.

See [Prisma transactions](https://www.prisma.io/docs/orm/v7/prisma-client/queries/transactions) and [custom migrations](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/unsupported-database-features).

## 10. Audit and Testing

- Keep audit records for KYC, rule changes, admin actions, money movement, and exceptions. Log safe references and outcomes. Preserve historical records when a destination or rule is archived.
- Test the split calculator, state transitions, and owner checks in isolation. Exercise permissions and validation through HTTP.
- Test claims, duplicate webhooks, rollback, ledger balance, and upgrades against real PostgreSQL.
- On the deployed sandbox, prove verified deposits, payouts, and job recovery. See the [testing strategy](../delivery/TESTING_STRATEGY.md).

Review the proposed stack and session handoff before scaffolding. Take salary classification, cycle policy, Run Now eligibility, provider fees, and retention to the relevant module plan. See the [decision register](../adr/README.md).

*Code examples illustrate the boundaries. Module plans define final names and interfaces.*
