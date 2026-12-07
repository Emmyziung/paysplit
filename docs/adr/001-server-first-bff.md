# ADR 001 · Server-first BFF and dedicated backend

**Status:** Proposed for foundation approval · **Date:** 2026-12-06

## Context

The full-stack directive requires Next.js App Router, a BFF, and a dedicated backend. Customer, admin, and background money flows share the same financial rules.

## Decision

```text
Browser → Next.js → server-only data access → dedicated API
Webhooks and jobs ────────────────────────────→ dedicated API
```

- Serve browser-facing routes from Next.js.
- Keep one modular backend and one database transaction model.
- Route HTTP, jobs, and authenticated callbacks into the same application use cases.
- Verify service and user identity at the API. Prefer private connectivity and document sandbox ingress where it is public.

See the [architecture guide](../engineering/ARCHITECTURE.md) and [Next.js data security](https://nextjs.org/docs/app/guides/data-security).

## Alternatives and consequences

| Alternative | Trade-off |
| --- | --- |
| Browser calls the API | One fewer hop. Breaks the required BFF boundary. |
| Next.js handles financial writes | Fewer deployables. Creates parallel write paths. |
| Services per domain | Separate deploys. Adds coordination and consistency costs. |

The chosen boundary adds a network hop and service authentication. It gives the frontend a server-rendered path and money operations a single policy.
