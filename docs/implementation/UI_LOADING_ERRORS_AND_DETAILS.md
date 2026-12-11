# Shared loading, error states, and detail dialogs

## 1. Scope

Use PaySplit's animated mark for loading, show actionable error and missing-page states, and present Wallet, Beneficiary, and split-rule details in the existing customer dialog. This work covers PRD FR-10, FR-13, FR-16, FR-17, and the loading and error requirements in §10 and §11.3. [PRD](<../../Copy of PaySplit PRD.docx>) · [Module 4 design references](../design/MODULE_04_DESTINATIONS_AND_RULES.md)

## 2. Implementation

Reuse the shared dialog and the existing blurred backdrop on the existing detail URLs. Detail pages continue to read through the Next.js server-only DAL and Express. The dialog displays the authorized results of those reads.

### 2.1 Loading feedback

The shared loader uses the existing blue PaySplit mark. Page and inline variants announce their context to assistive technology. Reduced-motion preference keeps the mark static. Admin and inbox routes, customer data panels, detail links, and pending form operations use this component. [Loader](../../apps/web/components/ui/brand-loader.tsx) · [Animation](../../apps/web/components/ui/brand-loader.module.css)

### 2.2 Missing pages and failed reads

The root missing-page handler displays the branded 404. Wallet, Beneficiary, and rule lookups check the result before streaming their list backgrounds so a missing detail can return HTTP 404. An empty collection retains its existing message. Unexpected route errors use the shared error view. Recoverable data-read failures use the same design with a retry that re-reads the current route. Error copy is safe to show to customers and excludes backend details. [Shared error state](../../apps/web/components/ui/screen-state.tsx) · [Root 404](../../apps/web/app/not-found.tsx) · [Admin error boundary](../../apps/web/app/admin/error.tsx)

### 2.3 Customer details and rule confirmation

Wallet, Beneficiary, and split-rule details open in a borderless dialog over their parent list. The native dialog traps focus, focuses the title on opening, and closes to the parent list with Escape or its close control. Rule activation, changes, and resumption reuse the same dialog and existing server-side review checks. Cancelling resumption returns to the rule details. [Customer dialog](../../apps/web/features/customer/customer-dialog.tsx) · [Rule controls](../../apps/web/features/split-rules/split-rule-controls.tsx) · [Rule confirmation](../../apps/web/features/split-rules/split-rule-confirmation.tsx)

### 2.4 Navigation feedback

Authenticated customer and admin links use a shared navigation indicator and ignore another activation of the same destination while its transition is pending. Other links remain available. The indicator uses Next.js link status and appears without moving page controls. Salary Account has a route fallback. The Transactions list streams under a loading boundary once the customer session is checked. Transaction detail and cursor requests resolve before that boundary so they can return the appropriate not-found response or redirect. [Navigation links](../../apps/web/components/ui/navigation-link.tsx) · [Navigation indicator](../../apps/web/components/ui/navigation-progress.tsx) · [Transactions](../../apps/web/app/\(customer\)/transactions/page.tsx)

Dashboard shows a loading preview when opened through an in-app link. A direct Dashboard request renders the chart in the initial HTML for touch interaction with JavaScript disabled. Transaction search and filter submissions disable the controls while the new results load. Both still work as GET submissions with JavaScript disabled. [Transaction filters](../../apps/web/features/transactions/transaction-filters.tsx)

The navigation badge, Dashboard preview, and full-page spinner fade in and out over 150 milliseconds. The full-page spinner stays in the root layout so it can finish fading when a streamed route fallback disappears. The fallback still carries the route-specific status announcement. Reduced-motion preferences skip the fades. [Transition styles](../../apps/web/components/ui/navigation-progress.module.css)

The public landing page checks the customer session in its Server Component. The landing header renders one **Continue to Dashboard** action for a signed-in customer and the existing **Login** and **Get Started** actions for a visitor. The Dashboard link uses the same pending indicator as the customer navigation. [Landing page](../../apps/web/app/page.tsx) · [Landing header](../../apps/web/features/landing/landing-page.tsx)

## 3. Local verification

- The production web build, lint, and OpenAPI contract checks passed.
- All 69 API and contract unit tests passed with local sockets enabled. The first run hit the managed sandbox's socket restrictions and a full generated build cache. Clearing that cache and rerunning resolved the failures.
- The browser fixture uses the dedicated `paysplit_test` database. Applying the four existing admin and customer-settings migrations resolved missing test tables.
- A browser smoke test delayed the inbox and admin users API responses, verified the animated mark, and confirmed reduced-motion behavior. It also injected recoverable inbox and admin failures and verified that Try again reloaded data once available.
- The first browser run with the migrated fixture passed 12 of 13 tests. The inbox accessibility scan in the salary-account journey began during navigation and looked for an element from the dashboard after it had been replaced. The test now waits for the inbox heading before scanning. The scan then identified date headings marked as presentational children of a list. Grouping notifications in a separate list under each date heading preserves native list semantics. [Browser tests](../../apps/web/test)
- A page-level fallback for the dashboard delayed the chart HTML in the JavaScript-disabled touch test. The dashboard now sends the chart with the initial page response. [Touch coverage](../../apps/web/test/salary-account.spec.ts)
- All 13 browser scenarios passed across the full and focused runs. The final funded-customer journey verified inbox accessibility, notification read status, and the dashboard touch chart with JavaScript disabled.
- The installed Node 24 executable did not start against this machine’s macOS runtime. Local verification used Node 22.23.2.
- The navigation regression test holds the destination request open and verifies immediate feedback, ignored repeat activation by keyboard and through a second link to the same destination, and disabled transaction search while loading. It also verifies that the Dashboard preview replaces the previous main content during navigation. [Navigation browser test](../../apps/web/test/navigation.spec.ts)
- The first Dashboard route fallback made the chart depend on JavaScript to reveal streamed HTML. The Dashboard preview keeps client navigation responsive, and the funded-customer test passed with the chart visible and usable in a JavaScript-disabled mobile browser.
- The navigation follow-up passed the production build, lint, and OpenAPI contract checks. The full Chromium run passed 13 of 14 tests. The sign-in test exceeded its five-second Welcome redirect assertion and passed on an isolated rerun. Local verification used Node 22.23.2.
- The fade follow-up passed lint, the production build, and the focused Chromium navigation test. With destination responses held open, the test observed both opacity transitions on the navigation badge and Dashboard preview. It also verified that reduced-motion preferences disable both transitions.

Run the web build and browser checks from the repository root with the dedicated test database configured.

```sh
pnpm --filter @paysplit/web build
node scripts/with-env.mjs .env.paysplit-test pnpm test:browser
```
