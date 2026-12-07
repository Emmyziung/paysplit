# PaySplit

PaySplit is a full-stack salary-splitting assessment project. The current build exercises the sandbox services through a Next.js web app and an Express API backed by PostgreSQL and Prisma.

## Run the sandbox checks locally

1. Use Node.js 24 LTS and the pnpm version in [package.json](package.json).
2. Copy [.env.example](.env.example) to `.env` and fill in the sandbox settings you are verifying.
3. Install, build, and test the workspace.

   ```sh
   pnpm install --frozen-lockfile
   pnpm build
   pnpm test
   ```

4. For Supabase, the API uses the bundled public Supabase CA certificate. Set `DATABASE_CA_FILE` to an absolute CA path if Supabase issues a replacement. Apply the migration from the migration connection, then start the API and web app in separate terminals.

   ```sh
   pnpm --filter @paysplit/api db:deploy
   pnpm api
   pnpm web
   ```

5. Open `http://localhost:3000`. The API listens on `http://127.0.0.1:4000` by default.

See the [Module 1 implementation record](docs/implementation/MODULE_01_SANDBOX.md) for setup decisions, check commands, and real sandbox results. The [documentation index](docs/README.md) links the architecture and assessment plan. The assessment source documents and Silica reference are local materials.
