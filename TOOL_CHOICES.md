# PaySplit tool choices

**Live assessment** · [Customer app](https://www.splitpay.cv) · [Admin sign-in](https://www.splitpay.cv/admin/sign-in)

## Application and data

| Tool | Why I chose it |
| --- | --- |
| TypeScript and Node.js | One language across the web app, API, and tests makes request and response types easier to share. Node.js supports the provider SDKs and server-side document generation. |
| Next.js, React, and Tailwind CSS | Next.js puts the web app and its server-only API access in one deployment. React supports interactive forms and feedback. Tailwind and CSS Modules cover shared primitives and screen-specific responsive layouts. |
| Express | A small, explicit API layer keeps authorization, webhook verification, and financial workflows separate from rendering. |
| PostgreSQL and Prisma | PostgreSQL supplies transactions, constraints, and row locks for ledger operations. Prisma manages schema changes and routine queries. Targeted SQL handles ledger aggregation and concurrency-sensitive operations. |
| Zod and OpenAPI | Zod validates input at runtime. OpenAPI documents the API contract and supports generated client types, so provider or application data crosses explicit boundaries. |
| PDFKit | PDFs are generated on the server from the same transaction records used by history and statements. The library supports tagged documents. |

## Providers and hosting

| Tool | Why I chose it |
| --- | --- |
| Supabase Auth, PostgreSQL, Cron, and Vault | Managed Auth handles email confirmation and recovery. Hosted PostgreSQL keeps the assessment on the same database engine as local development. Cron triggers reconciliation and delivery, while Vault supplies the scheduler credential. |
| Didit sandbox | Provider-hosted identity capture lets me exercise identity verification and liveness without collecting raw identity documents or biometric data in PaySplit. |
| Paystack Test Mode, Test Bank, and Demo Bank | These provide realistic Nigerian salary-account, webhook, and Beneficiary payout flows with simulated funds. The API verifies provider results before posting money into the ledger. |
| Brevo | Transactional email covers customer notifications. Its batch idempotency keys let the scheduled worker retry with the same delivery key within a bounded window. |
| Vercel and Render free hosting | Vercel hosts the Next.js web app. Render runs Express as a separate service with its own credentials and provider callbacks. |

## Design and verification

| Tool | Why I chose it |
| --- | --- |
| Figma | The supplied desktop and mobile frames guide the responsive web layouts and customer flows. |
| pnpm and Biome | pnpm manages the web, API, and contract packages with a single lockfile. Biome gives the workspace one fast lint check. |
| Vitest, Supertest, and PostgreSQL 17 | Unit and API tests cover validation and authorization. Real PostgreSQL tests exercise migrations, ledger constraints, and concurrency behavior. |
| Playwright and axe-core | Chromium tests cover the application through the browser. axe-core catches selected accessibility issues alongside keyboard and responsive checks. |
| GitHub Actions | CI runs the build and checks with a fresh PostgreSQL service, so reviewers can reproduce the verification against a known revision. |
| Pino and Sentry | Structured logs and redacted error reporting help trace sandbox failures while limiting the data sent to monitoring. |

The assessment deploys the customer web app, restricted admin flows, and standalone API. General withdrawals and Wallet returns remain scope gaps in the sandbox build. [Setup and run instructions](README.md)
