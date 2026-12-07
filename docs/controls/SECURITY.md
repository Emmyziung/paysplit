# PaySplit security and privacy

Use **OWASP ASVS 5.0.0 Level 2** as the verification baseline. Strengthen controls for admin access, beneficiary changes, payout authorization, and reconciliation.

Record evidence for applicable checks. Explain exclusions and gaps before claiming conformance. Use OWASP Top 10 and API Security Top 10 to guide risk review. See [ASVS](https://asvs.owasp.org/), [OWASP Top 10:2025](https://top10.owasp.org/2025/), and [API Security Top 10:2023](https://api-security.owasp.org/editions/2023/en/0x00-header/).

## Threat model and verification

Protect credentials, sessions, identity and biometric data, recipient details, money, ledger records, provider keys, admin capabilities, and audit evidence.

| Risk | Control | Proof |
| --- | --- | --- |
| Account takeover | Verified auth, MFA, throttling, single-use recovery, and revocation | Reset reuse and revoked sessions fail |
| Cross-user or admin access | Server-derived actor, scoped queries, permissions, field allowlists | Customer A cannot access B’s records or exports. Customer sessions cannot use admin routes. |
| Redirected payment | Verified destination version and fresh confirmation | Changing payee or amount invalidates confirmation |
| Fake or duplicate events | Provider authentication, schema checks, dedupe, and reconciliation | Invalid events have zero effect. Valid repeats post once. |
| Data leakage | DTOs, private caching, authorized downloads, and redacted logs | Separate sessions see only their data. Logs and downloads pass checks. |
| Resource abuse or misuse | Bounds, fixed provider URLs, rate limits, and auditable admin actions | Requests and retries stay within bounds. Admin pay-ins trace to an actor and provider result. |

## Authentication, sessions and authorization

### Identity and recovery

- Use managed auth with email verification and password recovery. Verify provider assertions on the server using the configured issuer, audience, keys, and expiry, or use provider-backed introspection.
- Support password managers, paste, and an explicit length policy. Avoid arbitrary composition rules and silent truncation.
- Rate-limit signup, sign-in, verification and resend, reset, MFA, and exports. Use generic recovery responses and short-lived, single-use recovery tokens.
- Allowlist callback URLs and require fresh authentication for sensitive credential changes. See [ASVS V6](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x15-V6-Authentication.md).

### Sessions

- Put opaque, high-entropy session credentials in host-only cookies. Use `HttpOnly`, `Secure` on hosted environments, and an explicit `SameSite` policy. Keep provider tokens on the server.
- Rotate the session on login and elevated authentication. Revoke it on logout, recovery, disablement, and sensitive security changes as applicable.
- Verify revocation in both the BFF and API. Apply idle and absolute limits.

| Proposed sandbox limits | Idle | Absolute |
| --- | --- | --- |
| Customer session | 30 minutes | 12 hours |
| Admin session | 15 minutes | 8 hours |
| Sensitive-action confirmation | — | Up to 5 minutes |

Confirm these policy values with the owner and provider.

### MFA, permissions, and money actions

- Require admin MFA. Target interactive MFA under `v5.0.0-6.3.3`. A customer exception needs explicit approval, compensating controls, and a recorded ASVS gap. Email verification and KYC are separate checks.
- Require fresh step-up for Run Now, external-rule activation or resumption, beneficiary bank changes, supported Wallet moves, and admin test pay-ins. Bind confirmation to the reviewed operation and consume it through the command.
- Provision admins through a trusted operator path. Use separate session scope and explicit permissions, such as `admin:inspect` and `admin:payin:test`. Record privileged reads and actions. Restrict admins from direct ledger edits.
- Authenticate both the BFF service and user context. Derive the role and owner from verified state. Disregard browser-supplied authorization claims.
- Check function, object, and field permissions on the backend. Email-verified users may configure permitted records. Activation, provisioning, and spending require applicable KYC and payment permissions.
- Recheck eligibility, mandate, limits, and funds at the transition and before an external payout is sent. For automatic splits, use the approved rule and destination version.
- A changed payout destination needs revalidation and fresh approval for future instructions. Preserve and reconcile instructions already committed to the provider.

Verify session checks and rotation (`v5.0.0-7.2.1`, `v5.0.0-7.2.4`), reauthentication (`v5.0.0-7.5.1`), and access controls (`v5.0.0-8.1.1`, `v5.0.0-8.1.2`, `v5.0.0-8.2.1`, `v5.0.0-8.2.2`). See [ASVS V7](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x16-V7-Session-Management.md), [ASVS V8](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x17-V8-Authorization.md), and [OWASP transaction authorization](https://cheatsheetseries.owasp.org/cheatsheets/Transaction_Authorization_Cheat_Sheet.html).

## Browser and integration controls

### Browser and KYC

- Use TLS, HSTS on stable hosted origins, restrictive CSP and `frame-ancestors`, `nosniff`, an appropriate referrer policy, and narrow camera permissions.
- Check origin on cookie-authenticated writes. Use framework CSRF protection or explicit tokens as needed. Keep credentialed CORS restrictive.
- Check authorization at each Server Action, Route Handler, and backend operation. Use Proxy or layout checks for navigation.
- Prefer hosted KYC with short-lived capture access and allowlisted origins. A browser return prompts a status refresh. Approval requires authoritative evidence bound to the user and attempt. Older events cannot revive an invalidated attempt.

### Webhooks and external calls

```text
Verify signature or provider authentication → check schema and freshness
  → deduplicate and persist → acknowledge → verify outcome before advancing
```

- Keep raw bytes for signature verification when required. Enforce signed timestamp freshness where supported. Limit accepted event types and request sizes.
- Re-query the provider when a result is ambiguous. Use separate machine identities and narrow permissions for jobs and callbacks. Keep generic debug and replay routes out of the deployed assessment.
- Use fixed provider hosts and environment-specific credentials. Bound retries, requests, and exports. Never let a provider payload choose a URL or change ownership.

See the [OWASP Webhook Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Webhook_Security_Cheat_Sheet.html).

## Data protection and audit

- Use synthetic identities and recipients, provider test identifiers, and controlled demo inboxes.
- Prefer keeping only KYC references, method, and normalized outcomes. Transmit required IDs transiently unless retention is approved.
- Keep raw BVN/NIN, biometrics, tokens, bank details, and raw provider payloads out of telemetry and exports. Protect required payout details with provider tokens or encryption. Mask standard views. An authorized owner can copy or share their salary account details under FR-07.
- Recheck download authorization. Use expiring single-use links for separately approved sharing. Minimize statement data and prevent spreadsheet formula interpretation in CSV.
- Protect data in transit and at rest, restrict decryption, and rotate keys. Document retention, deletion, provider access, backups, and exports before using real data.
- Separate operational logs and audit records. Record actor, role, action, target reference, time, outcome, request ID, and a safe change summary for security and financial events.
- Audit auth, denials, KYC, rule and beneficiary changes, money actions, exports, reconciliation, and admin activity. Protect audit records from modification and unauthorized access.

Maintain a log inventory and verify redaction and security-event coverage (`v5.0.0-16.1.1`, `v5.0.0-16.2.5`, `v5.0.0-16.3.1`, `v5.0.0-16.3.2`). See [ASVS V16](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x25-V16-Security-Logging-and-Error-Handling.md).

## Production regulatory review

Before live processing, obtain jurisdiction-specific and partner review:

- Confirm the payment operating model, custody, licensing or sponsorship, safeguarding, and reconciliation.
- Assign responsibility for KYC, AML/CFT/CPF, sanctions, limits, disclosures, complaints, and incident reporting. See the [CBN payments provider guidance](https://www.cbn.gov.ng/PaymentsSystem/PSPs.html).
- Map controller and processor roles, lawful basis, notices, retention, data subject rights, international transfers, and breach response.
- Confirm applicable DPIA, registration, and filings before handling real identity or biometric data. See the [Nigeria Data Protection Act](https://ndpc.gov.ng/wp-content/uploads/2024/03/Nigeria_Data_Protection_Act_2023.pdf) and [NDPC implementation directive](https://ndpc.gov.ng/wp-content/uploads/2025/03/NDP-ACT-GAID-2025-MARCH-20TH.pdf).
- Review PCI DSS scope with the payment partner if card data or a card environment enters scope. The salary-account design collects no card data. See [PCI SSC guidance](https://www.pcisecuritystandards.org/standards/pci-dss/).

Sandbox access establishes test integration behavior. Any production permission requires separate approval.
