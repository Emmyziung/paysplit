# Stable loading layouts

## 1. Design rule

Let full-page lists take the viewport space left by their surrounding headers, controls, and navigation. Those elements keep their natural sizes. Let real rows grow the document and keep loading rows within the available list region. An embedded card or popover reserves the height of its normal content. Use the same surfaces, colors, headings, and known icons while data loads. Shimmer only the unknown values.

Keep spinners for operations users start, such as signing in, saving a form, looking up a recipient, and generating a download. Use static placeholders when reduced motion is enabled.

## 2. Implementation

- Notifications fills the space remaining after its header, filter tabs, and mobile navigation. Pagination takes its natural height when present. Longer lists can extend past that space. [Inbox view](../../apps/web/features/notifications/inbox-view.tsx)
- The header profile menu reserves enough height for the account number, account name, and bank name. Restricted and unavailable messages are centered in that space. The existing private details endpoint and permission checks still determine which values are shown. [Profile menu](../../apps/web/features/customer/profile-menu.tsx)
- The full-page Beneficiaries, Transactions, Split Rules, and admin lists use an available-space layout. Embedded wallets, deposits, and Dashboard cards reserve their own display area. [List viewport styles](../../apps/web/components/ui/list-viewport.module.css) · [Admin table](../../apps/web/features/admin/admin-views.tsx)
- The Wallet collection can shrink to the panel width. Only the carousel itself scrolls horizontally, so extra cards stay within the page at desktop and mobile widths. [Wallet styles](../../apps/web/features/destinations/wallet-view.module.css)

## 3. Verification

- Web lint, TypeScript, and the production build passed.
- A focused browser check confirmed that Notifications fills the available height at mobile and desktop sizes while loading, populated, or empty. A longer list scrolled with the mobile navigation still visible.
- A 390 px-wide browser check verified equal profile popover heights while loading, restricted, and verified. The text placeholders stayed static with reduced motion enabled.
