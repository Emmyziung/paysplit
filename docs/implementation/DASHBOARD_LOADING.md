# Dashboard loading states

## 1. Scope

Keep the existing desktop and mobile dashboard visible during loading. Replace unknown text and amounts with inline shimmer. Use smaller onboarding text on mobile and remove the dashboard spinner. This supports PRD FR-21.

## 2. Implementation

### 2.1 Independent reads

After the session check, the dashboard starts its server-side reads in parallel. The existing salary-review check still gates the release of dashboard values. Each section can render as soon as its result is available. The Cash Flow chart and split summary share the same response. The two salary cards share one salary overview, and the Wallet cards share one Wallet summary. The header bell and dashboard notices share the request-scoped notification read. [Dashboard route](../../apps/web/app/%28customer%29/dashboard/page.tsx) · [Customer shell](../../apps/web/features/customer/customer-shell.tsx)

### 2.2 Loading UI

The banner, cards, headings, icons, table headers, and chart grid use their existing layout and colors. Only data fields shimmer. Chart bars and allocation proportions appear when the underlying data arrives. Reduced-motion settings make the placeholders static. Mobile onboarding uses a 14 px title and a 12 px description. [Dashboard styles](../../apps/web/app/%28customer%29/dashboard/dashboard.module.css) · [Cash Flow chart](../../apps/web/app/%28customer%29/dashboard/cash-flow.tsx)

### 2.3 JavaScript-free dashboard

Browsers with JavaScript disabled use the complete server-rendered dashboard so the native cash-flow controls continue to work. The current month and activity filters carry into that view.

## 3. Verification

- Focused lint, TypeScript, and the production build passed.
- The local streaming check held Notifications until after the Wallets panel rendered. The dashboard sent its inline placeholders first. Notifications then rendered when the response was released. The complete server-rendered view also returned the resolved values.
