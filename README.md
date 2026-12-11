# PaySplit

PaySplit is a full-stack salary-splitting assessment project. Account access runs through a Next.js web app and an Express API backed by Supabase Auth, PostgreSQL, and Prisma.

## Assessment deployment

The owner-selected assessment domain is [splitpay.cv](https://www.splitpay.cv). Customer access uses [Sign in](https://www.splitpay.cv/sign-in), and administrator access uses [Admin sign in](https://www.splitpay.cv/admin/sign-in).

Hosted configuration and access on this domain still need verification. Follow the [hosting record](docs/implementation/MODULE_01_SANDBOX.md#16-assessment-domain) and [account access configuration](docs/implementation/MODULE_02_ACCOUNT_ACCESS.md#4-hosted-account-access-configuration) before submitting this URL.

## Start PaySplit locally

Once you've completed [first-time setup](#first-time-setup), use these steps each time you want to run PaySplit.

1. Make sure your local PostgreSQL server is running. On the existing PaySplit Mac setup, check it with `/Library/PostgreSQL/17/bin/pg_isready -h 127.0.0.1 -p 55432`. If it reports no response, see [Restart the local database](#restart-the-local-database).
2. From the repository root in two terminals, use Node.js 24. With nvm, run `nvm use 24` if needed. If Node 24 fails to launch on your Mac, use the [local Node 22 fallback](#local-node-22-fallback) in each terminal.
3. Start the API in the first terminal.

   ```sh
   node scripts/with-env.mjs .env.paysplit-dev pnpm api
   ```

4. Start the web app in the second terminal.

   ```sh
   node scripts/with-env.mjs .env.paysplit-dev pnpm web
   ```

5. Open [PaySplit](http://localhost:3000). You can check the API at [its health endpoint](http://127.0.0.1:4000/healthz). Press Ctrl+C in each terminal when you're done.

### First-time setup

1. Install and activate Node.js 24 LTS. With nvm, run `nvm install 24` and `nvm use 24`. Run `corepack enable` so the workspace scripts can call the pnpm version pinned in [package.json](package.json). If Node 24 fails to launch, follow the [local Node 22 fallback](#local-node-22-fallback).
2. Set up PostgreSQL 17 and the local development and shadow databases. Use [.env.example](.env.example) to create the ignored `.env.paysplit-dev` if it doesn't already exist. Follow the [local database setup](docs/implementation/MODULE_02_ACCOUNT_ACCESS.md#local-database-setup) for roles and connection settings.
3. From the repository root, install dependencies, generate the Prisma client through the API build, and apply the local migrations.

   ```sh
   pnpm install --frozen-lockfile
   pnpm --filter @paysplit/api build
   node scripts/with-env.mjs .env.paysplit-dev pnpm db:dev
   ```

4. To try signup, sign-in, or password reset, add your sandbox Auth project's `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` to `.env.paysplit-dev`. Allow `http://localhost:3000/auth/callback` in Supabase and use the documented [email templates](docs/implementation/MODULE_02_ACCOUNT_ACCESS.md#hosted-account-access-configuration).

Repeat the install when dependencies change. Rerun the migration and API build when new database migrations are pulled.

### Local Node 22 fallback

If Node 24 aborts on this Mac with a `dyld` error, run `nvm use 22.23.2` in each PaySplit terminal. Run `corepack enable` once with that version active, then use the regular startup commands above. PaySplit's local build has passed on Node 22.23.2. The project targets Node 24, so pnpm may show an engine warning with the fallback. [Verification record](docs/implementation/MODULE_02_ACCOUNT_ACCESS.md#checkpoints)

### Restart the local database

For the existing PaySplit Mac cluster, run this only when PostgreSQL is stopped.

```sh
/Library/PostgreSQL/17/bin/pg_ctl \
  -D ~/.local/state/paysplit-postgresql/data \
  -l ~/.local/state/paysplit-postgresql/server.log \
  -o "-h 127.0.0.1 -p 55432 -k $HOME/.local/state/paysplit-postgresql/socket" start
```

## Run the sandbox checks locally

Run `pnpm test` for the workspace tests. For database integration and browser tests, follow the [local test setup](docs/implementation/MODULE_02_ACCOUNT_ACCESS.md#local-database-setup).

See the [Module 1 implementation record](docs/implementation/MODULE_01_SANDBOX.md) for setup decisions, check commands, and real sandbox results. The [documentation index](docs/README.md) links the architecture and assessment plan. The assessment source documents and Silica reference are local materials.

See the [salary intake corrections](docs/delivery/MODULE_05_SALARY_ACCOUNT_AND_LEDGER.md#2-salary-identification-and-cycle-corrections) and the [execution plan](docs/delivery/FULL_STACK_EXECUTION_PLAN.md#module-6--automatic-splits-and-run-now) for the upcoming split and notification work.
