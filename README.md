# PaySplit

PaySplit is a salary-splitting sandbox. A verified customer can receive a simulated salary, allocate it to internal Wallets and external Beneficiaries, and review the resulting transactions, receipts, statements, and notifications. Authorized administrators can initiate and trace sandbox pay-ins.

**Live assessment** · [Customer app](https://www.splitpay.cv) · [Admin sign-in](https://www.splitpay.cv/admin/sign-in) · [Demo video folder](https://drive.google.com/drive/folders/1Bxm6hiqda0cMfGieBj8zhlAhmli2DUDM?usp=sharing)

The web app runs on Vercel and the API runs on Render. Both use free hosting for the assessment. [Tool choices](TOOL_CHOICES.md) · [Codebase guide](docs/implementation/README.md) · [OpenAPI contract](packages/contracts/openapi.json)

## Approach

- **Web and API.** The browser talks to Next.js. A server-only data access layer forwards authenticated requests to Express, where role, ownership, and eligibility are enforced. Customer and administrator sessions are separate.
- **Money.** PostgreSQL stores amounts as integer minor units. Confirmed events produce immutable ledger entries. Idempotency and atomic writes protect against duplicate callbacks and split claims. Payouts use holds until the provider confirms the outcome. Transaction history shows the provider payment time, while statements reconcile by ledger posting time.
- **Integrations.** Supabase Auth handles email verification and recovery. Didit handles identity verification and liveness in a hosted flow. Paystack Test Mode handles simulated funds. Brevo delivers transactional email. The scheduled worker reconciles pending provider events and delivers queued notices.

## Local setup

Install Node.js 24, pnpm 10.34.5, and PostgreSQL 17. Start PostgreSQL before running migrations.

1. In a PostgreSQL administrator session, create the local login roles and databases. Set local passwords with the interactive prompts.

   ```sql
   CREATE ROLE paysplit_local_migrator LOGIN;
   CREATE ROLE paysplit_sandbox_runtime LOGIN;
   \password paysplit_local_migrator
   \password paysplit_sandbox_runtime
   CREATE DATABASE paysplit_dev OWNER paysplit_local_migrator;
   GRANT CONNECT ON DATABASE paysplit_dev TO paysplit_sandbox_runtime;
   ```

2. Copy the [environment template](.env.example) to `.env.paysplit-dev`. Fill in the local database connections using your port and URL-encoded passwords. Set `BFF_TOKEN` to a random value of at least 32 characters. The API and web app use the same env file for local development.

   ```dotenv
   PAY_SPLIT_DATABASE_TARGET=development
   MIGRATION_DATABASE_URL=postgresql://paysplit_local_migrator:<password>@127.0.0.1:5432/paysplit_dev
   DATABASE_URL=postgresql://paysplit_sandbox_runtime:<password>@127.0.0.1:5432/paysplit_dev
   PAY_SPLIT_API_URL=http://127.0.0.1:4000
   PAY_SPLIT_WEB_ORIGIN=http://localhost:3000
   ```

3. Install dependencies, generate the Prisma client, and apply the migrations.

   ```sh
   pnpm install --frozen-lockfile
   pnpm --filter @paysplit/api build
   node scripts/with-env.mjs .env.paysplit-dev pnpm --filter @paysplit/api db:deploy
   ```

4. For local signup and sign-in, add `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from a sandbox Auth project. Allow `http://localhost:3000/auth/callback` in its redirect settings. Set the confirmation link to `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email` and the recovery link to `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery`. Use sandbox credentials from your own Didit, Paystack, and Brevo accounts for the corresponding integrations.

## Run

Start each command from the repo root in a separate terminal. Open [the local web app](http://localhost:3000) or check [API health](http://127.0.0.1:4000/healthz).

```sh
node scripts/with-env.mjs .env.paysplit-dev pnpm api
node scripts/with-env.mjs .env.paysplit-dev pnpm web
```

## Tests

Run `pnpm lint`, `pnpm test`, and `pnpm contracts:check` from the repo root. For integration and browser tests, create a separate `paysplit_test` database owned by the local migrator. Set `PAY_SPLIT_DATABASE_TARGET=test` and both database URLs to that database in `.env.paysplit-test`, using the same separate migrator and runtime roles. Install Playwright Chromium before running the browser tests.

```sh
node scripts/with-env.mjs .env.paysplit-test pnpm db:test
pnpm --filter @paysplit/web build
pnpm --filter @paysplit/web exec playwright install chromium
node scripts/with-env.mjs .env.paysplit-test pnpm test:browser
```

## Assessment scope

The deployment uses simulated funds. Automatic salary splits, Wallet allocations, Beneficiary payouts, and the admin pay-in flow were exercised in the sandbox.
