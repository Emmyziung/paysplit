# PaySplit

PaySplit is a full-stack salary-splitting assessment project. Account access runs through a Next.js web app and an Express API backed by Supabase Auth, PostgreSQL, and Prisma.

Use the [Module 2 implementation record](docs/implementation/MODULE_02_ACCOUNT_ACCESS.md) to set up local development and test databases, configure email callbacks, and reproduce the account-access checks.

## Run the sandbox checks locally

1. Use Node.js 24 LTS and the pnpm version in [package.json](package.json).
2. Use [.env.example](.env.example) to create the ignored local environment files described in the [Module 2 development record](docs/implementation/MODULE_02_ACCOUNT_ACCESS.md#local-database-setup).
3. Install, build, and test the workspace.

   ```sh
   pnpm install --frozen-lockfile
   pnpm build
   pnpm test
   ```

4. Apply the local migration, then start the API and web app in separate terminals with the development environment.

   ```sh
   node scripts/with-env.mjs .env.paysplit-dev pnpm db:dev
   node scripts/with-env.mjs .env.paysplit-dev pnpm api
   node scripts/with-env.mjs .env.paysplit-dev pnpm web
   ```

5. Open `http://localhost:3000`. The API listens on `http://127.0.0.1:4000` by default.

See the [Module 1 implementation record](docs/implementation/MODULE_01_SANDBOX.md) for setup decisions, check commands, and real sandbox results. The [documentation index](docs/README.md) links the architecture and assessment plan. The assessment source documents and Silica reference are local materials.
