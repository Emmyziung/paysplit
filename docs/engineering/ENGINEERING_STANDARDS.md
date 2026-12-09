# Engineering standards

Apply these conventions to both PaySplit apps and their shared contract. The [decision register](../adr/README.md) tracks proposed policies until approved.

## Code and dependencies

**Code**

- Use strict TypeScript. Start with `unknown` at untrusted boundaries and narrow it with validation.
- Avoid `any`, unvalidated casts, and unchecked non-null assertions.
- Use names that distinguish `expectedSalaryDate`, `confirmedSalary`, `availableAmount`, `reservedAmount`, and `successfulAllocation`.
- Keep HTTP and UI handlers thin. Use services for use cases, domain functions for rules, and adapters for external access.
- Share transport schemas, generated types, and pure utilities. Introduce abstractions at real boundaries.

**Validation**

```text
Browser checks for usability → BFF checks input → API validates → service checks policy
```

- Keep a central schema for each interface. Reject undeclared writable fields on sensitive commands.
- Return explicit DTOs. Keep storage and provider objects inside the backend.
- Normalize provider statuses, IDs, and numbers in adapters. Reject inconsistent values before changing state.

**Dependencies and data**

- Pin supported runtime and package-manager versions. Commit the lockfile and use frozen installs in CI.
- Track provider SDKs and sensitive dependencies. Review advisories and pin CI workflow dependencies.
- Keep credentials in environment-specific secret stores. Use safe placeholders in examples.
- Pair schema changes with constraints and migration notes. Parameterize queries and preserve stable timestamps and immutable references.

## REST and OpenAPI

PaySplit owns one versioned OpenAPI 3.1 contract between the BFF and backend. Document operations, schemas, auth, pagination, errors, idempotency, and asynchronous states. Generate or check client types from it. See [OpenAPI](https://spec.openapis.org/oas/v3.1.1.html), [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html), and [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html).

- Use safe reads and resource-oriented paths. Use `POST` for explicit transitions such as confirming a split.
- Bound page size, date ranges, and exports. Use a stable sort with a unique tie-breaker.
- Return `application/problem+json` for API errors. Use stable problem types or machine codes, safe field errors, and a request ID. Include `type`, `title`, and `status`, with safe `detail` or an opaque `instance` where useful.

| Status | Use |
| --- | --- |
| `201` | Resource created synchronously |
| `202` | Async work accepted, with a status resource |
| `204` | Success with no response body |
| `401` / `403` | Invalid or missing authentication / denied capability |
| `404` | Resource unavailable in the caller’s scope |
| `409` | Stale state or conflicting idempotency key |
| `422` | Well-formed input that violates validation policy |
| `429` | Rate limited, with `Retry-After` where applicable |

**Financial requests**

- Require a durable idempotency key. Bind it to the verified actor, operation, and normalized payload. A matching retry returns the original reference. A different payload with the same key conflicts.
- Enforce independent business uniqueness in PostgreSQL.
- Send money as a currency and an exact minor-unit decimal string. Document sign, range, precision, and limits. Keep account numbers as strings.
- Use ISO 8601 timestamps with UTC or an offset. Distinguish local dates from instants. See the [financial invariants](../controls/FINANCIAL_INVARIANTS.md).

## Accessible UI and financial content

Apply WCAG 2.2 AA to customer and admin journeys, provider handoffs, and supported document formats. Preserve native element semantics and use ARIA patterns for custom interaction. See [WCAG 2.2](https://www.w3.org/TR/WCAG22/) and [WAI-ARIA practices](https://www.w3.org/WAI/ARIA/apg/).

| WCAG criteria | Check |
| --- | --- |
| 1.4.1, 1.4.3, 1.4.10, 1.4.11 | Text labels with status colors, contrast, and reflow at 320 CSS px |
| 2.1.1, 2.4.3, 2.4.7, 2.4.11, 2.5.8 | Keyboard use, visible unobscured focus, logical order, and AA target size or documented exception |
| 3.3.1–3.3.4, 3.3.7, 3.3.8 | Labels and field errors, safe input retention, correction before confirmation, password managers, paste, and accessible identity options |
| 4.1.2, 4.1.3 | Accessible names and states, plus status announcements without unexpected focus changes |

- Use consistent forms, currency displays, alerts, and status components. Label expected, confirmed, available, held, successful, and reversed values from backend DTOs.
- Use the shared filled styling for text fields, selects, and text areas. Give focused fields a full blue border and keep the invalid-field indicator visible outside focus.
- Provide loading, empty, validation, provider-delay, and failure states with the next safe action.
- For activation and Run Now, show destinations, rules or amounts, applicable fees, and estimate limits. Allow edit or cancel before explicit confirmation.
- Handle camera denial and provider timeouts. Offer provider-supported recovery or support guidance and keep verification checks in force.
- Provide accessible HTML summaries and receipt details. Use the same authorized data for exports and check PDF accessibility.

## Figma integration

1. Start Figma access when development reaches the relevant frontend surface.
2. Retrieve relevant frames, typography, tokens, screenshots, and assets through the official Figma MCP.
3. Save references to `docs/design/` with the source link, frame or node ID, and retrieval date. Keep implementation assets in the frontend asset directory and link to them.
4. Check saved references before requesting more. Refresh only what the surface needs.
5. Compare the screen with approved frames at the relevant viewport sizes. Preserve WCAG 2.2 AA and record material differences.
