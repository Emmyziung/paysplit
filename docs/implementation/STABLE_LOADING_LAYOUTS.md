# Stable loading layouts

## 1. Design rule

Reserve space for the largest normal content the region is designed to show. Use the same responsive layout, surfaces, colors, headings, and known icons while data loads. Shimmer only the unknown values. Empty, restricted, and error messages occupy the same region. The region may grow if real content wraps or needs additional lines.

Keep spinners for operations users start, such as signing in, saving a form, looking up a recipient, and generating a download. Use static placeholders when reduced motion is enabled.

## 2. Implementation

- Notifications reserves the height of a 15-item page at each breakpoint. The heading, filter tabs, and inbox surface stay in place while the list loads or when a filter returns zero results. [Inbox view](../../apps/web/features/notifications/inbox-view.tsx)
- The header profile menu reserves enough height for the account number, account name, and bank name. Restricted and unavailable messages are centered in that space. The existing private details endpoint and permission checks still determine which values are shown. [Profile menu](../../apps/web/features/customer/profile-menu.tsx)
- Customer Dashboard, Destinations, Transactions, Split Rules, and Profile pages preserve the existing layouts for lists, cards, and detail panels. Lists reserve the visible carousel row or their configured page capacity. Admin overview and list pages retain their headings, filters, metrics, and table headers while data loads. [Shared text placeholder](../../apps/web/components/ui/skeleton-text.tsx) · [Admin table](../../apps/web/features/admin/admin-views.tsx)

## 3. Verification

- Web lint, TypeScript, and the production build passed.
- At a 390 px viewport, a focused Chrome check verified equal inbox heights while loading, populated, and empty. It also verified equal profile popover heights while loading, restricted, and verified. The text placeholders stayed static with reduced motion enabled.
