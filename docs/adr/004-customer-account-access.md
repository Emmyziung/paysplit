# ADR 004 · Customer account access

**Approved by the project owner on 2026-12-08** for the assessment sandbox.

- New customer passwords require at least eight characters, an uppercase letter, a lowercase letter, a digit, and a special character. Enforce the Supabase password byte limit before submission and support password managers and paste. This is the approved sandbox exception to the default guidance on composition rules.
- PaySplit uses opaque, server-managed customer sessions with a 30-minute idle limit and a 12-hour absolute limit. Logout revokes the current session. Password recovery revokes all customer sessions and requires fresh sign-in.
- Customer MFA is deferred in the assessment sandbox. Record the gap against ASVS `v5.0.0-6.3.3`. Email verification, rate limiting, single-use recovery, and session revocation reduce exposure during this scope. Admin MFA remains required in Module 8.

[Security controls](../controls/SECURITY.md#authentication-sessions-and-authorization)
