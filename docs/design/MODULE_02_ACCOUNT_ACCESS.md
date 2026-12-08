# Module 2 design references

Retrieved on 2026-12-08 from the owner’s PaySplit Figma copy using the official Figma MCP. The reference screenshots and source links are saved locally under `.references/`. The app uses the downloaded PaySplit artwork in `apps/web/public/brand/`.

| Frame | Node | Frontend mapping |
| --- | --- | --- |
| Welcome back | `6016:25416` | `/sign-in` and the password visibility and recovery affordances |
| Create an account | `6016:25789` | `/sign-up` with required name, email and password fields |
| Please check your email | `6016:26064` | `/verify-email` for link confirmation and resend |
| Welcome to PaySplit | `6026:26835` | `/welcome` with links to `/dashboard` and `/onboarding` |

The blueprint uses 540 px authentication cards, an 803 px welcome card, 20 px card corners, Inter typography, and one-column reflow at narrow widths. Recovery uses the same card and field styles. The primary button color and field outlines were darkened for readable contrast. The confirmation screen follows the verified email-link flow, and sign-in follows the 30-minute idle and 12-hour absolute session limits. [Customer account access ADR](../adr/004-customer-account-access.md)

The deployed sign-in card measured 540 px on desktop, loaded its Figma artwork, and reflowed at 320 px. Both rendered screenshots are saved with the private references.
