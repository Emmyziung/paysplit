# PaySplit Frontend Design Plan

**Status:** Proposed design for review. Next.js App Router, the server-first BFF, and shadcn/ui for reusable components are confirmed.

## 1. Project Goal

Build the responsive customer app and admin dashboard. Show what PaySplit has confirmed, what is pending, and what the user can do next. The [backend plan](BACKEND_PLAN.md) defines the business rules and API contract.

## 2. Core Frontend Stack

- **Next.js 16 App Router + React 19 + strict TypeScript** on the shared Node runtime.
- **Tailwind CSS 4** with CSS variables for Figma tokens.
- **shadcn/ui** for reusable components such as buttons, inputs, cards, tables, and dialogs. Style them with PaySplit’s Figma tokens.
- **Server Actions + Zod** for forms. Use `useActionState` where pending and validation feedback need it.
- **Server-only `fetch`** typed from the PaySplit OpenAPI document.
- **Vitest** for view helpers. **Playwright + axe** for browser and accessibility checks.
- **Vercel** is the proposed web host. **Sentry** tracks redacted application errors.

See [Next.js support](https://nextjs.org/support-policy), [Tailwind tokens](https://tailwindcss.com/docs/theme), [shadcn/ui](https://ui.shadcn.com/docs), and [Playwright accessibility testing](https://playwright.dev/docs/accessibility-testing).

## 3. Frontend Structure

```text
apps/web/
  app/              public, customer and admin routes
  features/         screens, forms and actions by feature
  components/ui/    shadcn/ui and shared PaySplit controls
  lib/server/       session helpers and backend data access
```

Keep customer and admin layouts distinct. Use the approved Figma frames to finalize routes and navigation during frontend work.

Use built-in HTML elements such as `<form>`, `<label>`, and `<nav>` for their browser behavior and accessibility semantics. A styled shadcn/ui `Button` can still render a real `<button>`.

## 4. Server-First Rule

> The browser talks to Next.js. The Next.js server talks to the PaySplit API.

```text
Read     Server Component → server-only data access → API
Write    Form → Server Action → server-only data access → API
Download Browser → authorized Route Handler → API
```

An illustrative Wallet page:

```tsx
export default async function WalletPage({ params }: WalletPageProps) {
  const { id } = await params;
  const wallet = await walletQueries.detail(id);
  return <WalletDetail wallet={wallet} />;
}
```

`walletQueries.detail` runs on the server and returns only the fields the screen needs. Use Client Components for actions like copying an account number, opening a dialog, or launching provider-hosted KYC. See [Next.js data security](https://nextjs.org/docs/app/guides/data-security).

## 5. Sessions, Forms and Rendering

- Store the proposed opaque session in a host-only `HttpOnly` cookie. Use `Secure` in the hosted environment. Keep provider tokens and service credentials server-side.
- Check sessions and validate input at every protected action or handler. Check request origin for cookie-authenticated writes. Let the API make authorization decisions.
- Use Route Handlers for auth callbacks, authorized downloads, and narrowly scoped status endpoints.
- Render protected views dynamically and keep sensitive responses out of shared caches. Suitable public pages can be static.
- Keep filters and pagination in the URL. Keep temporary form and dialog state local. Clear session-scoped state at logout or account switch.
- Refresh after a committed write. Use bounded refresh or polling for pending provider outcomes. Use the latest backend result for KYC and balances.

A confirmation form sends the reviewed reference back to the server:

```tsx
<form action={confirmSplit}>
  <input type="hidden" name="reviewId" value={review.id} />
  <Button type="submit">Confirm split</Button>
</form>
```

The action validates the session and input. The API rechecks permissions, funds, and the reviewed intent. Send a stable idempotency key on retry.

## 6. Main Screens

| Surface | What it shows |
| --- | --- |
| Sign-in and onboarding | Email verification, recovery, country selection, and provider KYC with status and next action |
| Dashboard and salary | Account details, expected salary date, confirmed receipts, balances, holds, and remainder |
| Wallets and Beneficiaries | Management and history, informational Wallet targets, masked recipient details, and linked rules |
| Rules and split history | Drafts, activation, priority, Run Now review, skipped rules, and actual results |
| Transactions and settings | Search, filters, receipts, statements, data exports, and notification preferences |
| Admin | Scoped inspection, test pay-in review, and provider-confirmed results |

Show Wallet return only when enabled. A return from hosted KYC can refresh the view. Approval comes from the backend.

## 7. Figma and Accessibility

- Start Figma work when development reaches that frontend surface. Retrieve the relevant frames and assets with the official MCP, then save the references locally.
- Use approved tokens and check the screen at relevant desktop and mobile widths.
- Give each screen a usable loading, empty, and error state. Label pending, failed, and reversed results clearly.
- Verify keyboard navigation, focus, labels, status announcements, and responsive reflow.
- Keep exact amount strings. Show the currency and let the user review the amount, destination, and applicable fees before confirming.

See the [Figma integration guidelines](ENGINEERING_STANDARDS.md#figma-integration) and [accessibility standards](ENGINEERING_STANDARDS.md#accessible-ui-and-financial-content).

## 8. Build with the Backend

```text
Agree on API inputs and screen states
  → test the backend behavior
  → connect the Figma screen
  → verify the flow end to end
```

For example, connect the salary view when the backend can confirm a deposit and return its ledger balance. Add split details when actual allocation statuses are available.

Test unverified access, account switching, private downloads, delayed payouts, and admin pay-ins in the browser. Follow the [full-stack execution plan](../delivery/FULL_STACK_EXECUTION_PLAN.md) and [testing strategy](../delivery/TESTING_STRATEGY.md).

*Code examples illustrate the boundaries. Module plans define final names and interfaces.*
