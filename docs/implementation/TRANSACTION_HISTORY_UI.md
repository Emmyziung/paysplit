# Transaction history controls and primary buttons

## 1. Scope

Use the owner-supplied desktop Transactions frame 6049:27749 for the history header and statement action. The visible controls are Search, All, Wallet, and Beneficiary. PRD FR-22 also calls for type, status, and date filters. The owner requested removal of those controls from this screen. The existing validated query parameters still support direct links.

## 2. Implementation

### 2.1 Transaction history

The search field sits to the left of the category tabs. Enter and the embedded magnifying glass submit the same GET search. The clear icon removes only the search term and returns focus to the field. The selected category and a destination link's scope travel with search requests. The route validates those requests before reading the transaction feed through the server-only data access layer. [Transaction route](../../apps/web/app/%28customer%29/transactions/page.tsx) · [Search control](../../apps/web/features/transactions/transaction-filters.tsx)

### 2.2 Primary actions

The statement action uses regular-weight text, an export icon, and the shared light-blue fill. CSV is the default in the export dialog, which also supports PDF. Report downloads, View Profile, Retry, and admin actions use the same existing blue token. [Transaction styles](../../apps/web/features/transactions/transactions.module.css) · [Shared button](../../apps/web/components/ui/button.tsx)

The follow-up reduced the statement button height to 42 CSS pixels and removed the spinning pointer from links and transaction search. Existing page and component loading indicators still signal pending work. [Transaction styles](../../apps/web/features/transactions/transactions.module.css) · [Navigation indicator](../../apps/web/components/ui/navigation-progress.module.css)

## 3. Verification

The browser checks cover category filtering, keyboard and icon submission, search clearing and focus, statement downloads, and the export button styling. [Funded-customer journey](../../apps/web/test/salary-account.spec.ts) · [Navigation feedback](../../apps/web/test/navigation.spec.ts)

- Lint, TypeScript, and the OpenAPI contract check passed. The production web build passed with Webpack on the locally available Node 22.23.2.
- The first Chromium attempt hit the workspace disk limit. The development server could not write some chunks and returned an internal error on Transactions. The production build provided a fresh browser target.
- Four Chromium checks passed against the production build. The funded-customer check verified desktop placement, search clearing, the statement download, and reflow at 320 CSS pixels.
