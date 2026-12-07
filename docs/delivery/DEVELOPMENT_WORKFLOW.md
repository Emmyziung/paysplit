# Development workflow and quality gates

Use [AGENTS.md](../../AGENTS.md) for required reading. Review foundation decisions with the project owner before planning or implementing. Track open decisions in the [ADR register](../adr/README.md).

## Change discipline

```text
Read PRD criteria → review boundaries → build the change → verify → record evidence
```

1. Identify affected requirements, contracts, and security, accessibility, and money controls.
2. Keep API, persistence, domain, and UI changes together where they share a behavior. Review ownership, eligibility, retry, and recovery.
3. For a boundary or policy change, record context, alternatives, decision, impact, and evidence in an ADR. Bring ambiguous requirements to the project owner. Verify provider or compliance facts where the choice depends on them.
4. Test changed behavior and failure cases. For migrations, test fresh apply and upgrades. Record locking, backfill impact, and a safe recovery or forward fix. Preserve ledger history.
5. Update OpenAPI and affected guides in the same change. Record verified results, gaps, and any approved deviation in the handoff.

## Automated and review gates

Define stable checks after foundation approval. Until automated, record manual evidence and any gaps. Distinguish passed checks from unavailable checks.

- **Build** — Pinned runtime, frozen install, formatting, lint, typecheck, and clean builds.
- **Boundaries** — Browser bundles exclude API and server-only imports. Domain code excludes transport and vendor SDKs. PaySplit browser traffic stays within the BFF.
- **Contract and schema** — Validate OpenAPI and generated types. Test clean and upgrade migrations, uniqueness, balanced append-only postings, and safe retries.
- **Access and secrets** — Check for committed secrets. Assess high/critical dependency findings for reachability and disposition. Exercise auth, roles, sessions, abuse, callbacks, and redaction.
- **Web and accessibility** — Verify affected customer/admin flows, keyboard and WCAG checks, and safe financial confirmation.
- **Money** — Require focused review for allocation, double-entry, concurrency, recovery, status, duplicate, and reconciliation changes.

Use the [testing strategy](TESTING_STRATEGY.md) for test cases and evidence. Document applicable ASVS checks and gaps before claiming conformance.

## Definition of done

### A change

- Trace evidence to affected PRD criteria and include negative cases.
- Confirm the backend outcome, its persistence, and the UI result.
- Match behavior, contract, and docs. Record the owner, scope, and impact of approved deviations.
- Resolve correctness and security issues in the affected flow.

### The assessment

- Repository and setup README
- Tested sandbox deployment URL
- 3–5 minute demo
- Tool-choice writeup
- Provider proof, sandbox isolation, restart/catch-up evidence, and disclosed scope gaps

### Live release

Obtain separate provider, accounting, legal, security, and operational review. Confirm retention, data-subject processes, limits, monitoring, reconciliation ownership, escalation, and tested recovery. Use PRD §15 as the product gate.

## Documentation maintenance

- Link cross-cutting rules from feature notes. Use stable FR and invariant IDs.
- Preserve superseded ADRs and rationale. Pin source versions for standards.
- Record verified provider choices and limits. Update stale guidance with the behavior change.
