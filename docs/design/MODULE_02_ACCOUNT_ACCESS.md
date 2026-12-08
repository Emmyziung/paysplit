# Module 2 design references

## 1. Source and route mapping

The PaySplit Figma copy was retrieved on 2026-12-08 with the official Figma MCP. The editable `.fig`, reference screenshots, and browser comparisons are saved in the ignored [local reference directory](.references/). Original artwork used by the app lives in [landing assets](../../apps/web/public/landing/), [account assets](../../apps/web/public/brand/), and [customer assets](../../apps/web/public/customer/). [PaySplit in Figma](https://www.figma.com/design/GiALlWNgyRYVlFl7jQZKp7/PaySplit--Copy-?node-id=1-8)

- `/` uses landing frame `6239:53804` at 1440 × 903. The laptop, screen, platform, app-store badges, and navigation icons come from Figma. Login and Get Started open the existing auth routes. The other labels and store badges are display-only until their destinations exist.
- `/sign-in`, `/sign-up`, `/verify-email`, and `/welcome` use modal frames `6016:25416`, `6016:25789`, `6016:26064`, and `6026:26835` over the landing page at 1440 × 903. Their Figma cards are 540 × 565, 540 × 525, 540 × 376, and 803 × 638 respectively.
- `/dashboard` uses frame `6510:11399` at 1440 × 1551 for the navigation, greeting banner, and onboarding callout. `/onboarding` uses frame `6096:31261` at 1440 × 951 for the shared navigation, illustrated step list, and detail panel.

## 2. Approved adaptations

- Sign-in retains the 30-minute idle limit and 12-hour absolute limit. The design’s 30-day checkbox is omitted. Sign-up keeps the required password and confirmation fields and positions the taller form higher. Email verification uses the real link confirmation and resend controls in place of the design’s code boxes. [Customer account access ADR](../adr/004-customer-account-access.md)
- No matching desktop frames were found for forgot password or reset password. Both reuse the Figma auth shell with their existing link and password controls.
- Dashboard and onboarding render the current Module 2 content and actions in the Figma layouts. The chart, sample balances, wallet actions, KYC fields, and other later-module features are outside this visual update.
- The app uses dark text on the landing CTA and darker auth buttons, links, and form borders for contrast. The modal backdrop uses the Figma tint with CSS blur for the glass effect.

## 3. Browser comparisons

The landing page was captured at 1440 × 903 with all eight original artwork files loaded. At that size, 95.2% of pixels were within eight levels per RGB channel of the Figma PNG and 27.0% matched exactly. [Landing comparison](.references/landing-side-by-side-1440.png)

- The modal comparisons crop the browser captures to the card at the original viewport. Sign-in measured 540 × 569, sign-up 540 × 759, verification 540 × 410, and welcome 803 × 638. [Sign-in](.references/sign-in-side-by-side.png), [sign-up](.references/sign-up-side-by-side.png), [verification](.references/verify-email-side-by-side.png), [welcome](.references/welcome-side-by-side.png)
- Dashboard and onboarding were captured at their full Figma viewport sizes. Their references were rendered locally from the saved `.fig` with fallback fonts after the Figma MCP export limit. [Dashboard](.references/dashboard-side-by-side.png), [onboarding](.references/onboarding-side-by-side.png)
- The browser-only recovery captures show the existing request and password reset controls. [Forgot password](.references/forgot-password-browser.png), [reset password](.references/reset-password-browser.png)

The production web build, repository lint, and four local Chromium checks passed. The browser suite used the isolated Auth fixture and verified registration, link confirmation, protected access, sign-out, password reset, used-link rejection, session revocation, and foreign-origin rejection. All nine customer-facing pages reflowed without horizontal overflow at 320 px and passed the automated axe checks. [Browser tests](../../apps/web/test/customer-access.spec.ts)
