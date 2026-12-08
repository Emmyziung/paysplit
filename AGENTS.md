# PaySplit engineering instructions

**Status:** Engineering foundation proposed for review. The project owner must approve this foundation before implementation planning or application implementation begins.

PaySplit is the Talent Nation Full Stack Engineer assessment.

- Build a responsive customer web app, a restricted admin surface, and a dedicated backend.
- Use free tools, simulated funds, and real auth, KYC/liveness, payment, and email integrations in their test environments.
- Use the mobile designs as reference for the responsive web app. Native mobile development is outside scope.

## Assessment scope for every plan

- Derive each module’s deliverables from the PRD, the full-stack role brief, and the shared assessment scope. Include only the work needed to build, secure, deploy, or verify those requirements.
- Choose the simplest correct implementation and prove it works end to end. Prioritize must-haves within the assessment timebox. Add bonuses, extra features, or infrastructure only with explicit owner approval.
- Apply the engineering and OWASP guidance to the required flows. If a supporting plan proposes work beyond the assessment, keep that work out of the module until the owner approves it.
- Ask about scope gaps or conflicts and continue work on confirmed requirements.

## Progress and status answers

- Answer the immediate question first and connect it to the active goal. When asked what remains, list only unfinished items within the current module.
- When the owner points out that a listed item has already passed, give a clear verdict. Correct the list if the evidence is sufficient. If a check is still open, state the exact missing proof and the action needed to close it.
- Separate sandbox capability checks from product implementation in later modules. Keep status updates concise and skip recaps the owner already has.

## Implementation records

- When a module starts, create a Markdown implementation record for it under `docs/implementation/` and link it from the documentation index. Update the record alongside the work so the project owner can follow each change as it lands.
- Record each implementation change and why it was made. Explain how the backend, frontend, and integrations fit together. Include setup steps, decisions, test results, failures and fixes, and open work as applicable.
- Use short sections with links to the relevant code, tests, requirements, and references. Add focused code snippets or commands where they help the owner understand or reproduce the work. Redact credentials and personal data.
- Follow the layout of `silica/school-saas-backend-plan.md` for implementation records. Use numbered headings, descriptive subheadings, short paragraphs, and bullets. Avoid pipe-delimited Markdown tables.

## Git commits and pushes

- Commit frequently at meaningful checkpoints. Keep each commit focused on one coherent change and include the tests or documentation that belong with it. Run the relevant checks before committing and use a specific commit message.
- Push verified checkpoints regularly to the configured PaySplit remote on the working branch. Check staged files for credentials and private reference materials before each commit and report any push blocker.

## Required reading

Before working on a feature, read its acceptance criteria and applicable assessment constraints. Record conflicts for review. See the [PRD v1.2](<Copy of PaySplit PRD.docx>), [full-stack role brief](<Copy of PaySplit_Role_FullStack.docx>), and [assessment scope](<Copy of PaySplit_Project_Scope.docx>).

Use the [documentation index](docs/README.md) to find the relevant guides and plans.

| For work involving | Read before acting |
| --- | --- |
| Any code, API contract or UI | [Engineering standards](docs/engineering/ENGINEERING_STANDARDS.md) and [development workflow](docs/delivery/DEVELOPMENT_WORKFLOW.md) |
| Module design, technology choices or a backend/frontend handoff | [Backend design plan](docs/engineering/BACKEND_PLAN.md) and [frontend design plan](docs/engineering/FRONTEND_PLAN.md) |
| Service boundaries, frontend data access, persistence or jobs | [Architecture](docs/engineering/ARCHITECTURE.md) and the [ADRs](docs/adr/README.md) |
| Sessions, user/admin data, integrations, eligibility or exports | [Security](docs/controls/SECURITY.md) |
| Amounts, balances, rules, execution, pay-ins, payouts or reconciliation | [Financial invariants](docs/controls/FINANCIAL_INVARIANTS.md), [security](docs/controls/SECURITY.md) and [ADR 002](docs/adr/002-ledger-and-execution.md) |
| Any behavior change or release-readiness review | [Testing strategy](docs/delivery/TESTING_STRATEGY.md) |

Defer all Figma access and MCP calls until the relevant frontend development phase begins. At that point, follow the [Figma integration guidelines](docs/engineering/ENGINEERING_STANDARDS.md#figma-integration).

## Non-negotiable boundaries

### Access and data

- Route PaySplit browser traffic through Next.js. Read from Server Components through the server-only DAL. Authenticate and validate Server Action and Route Handler entry points.
- Keep final business and authorization decisions in the backend. Follow the security guide for provider-hosted identity capture.
- Keep secrets, raw identity or biometric data, and backend or provider records out of client payloads and logs. Keep personalized, admin, KYC, and financial data out of shared caches.

### Money and sandbox

- Use real provider test flows and synthetic data. Reject live credentials, real payments, external account debits, and manufactured confirmations.
- Use exact arithmetic, atomic writes, and idempotency. Enforce eligibility. Derive balances from immutable ledger entries. Reconcile uncertain payouts before retrying.

### Review

- Verify the relevant PRD and policy checks. Update the contract, tests, and docs with the change.
- Report failed or unrun checks and unsupported capabilities. Review security, money, scope, or trust-boundary changes through an ADR.
- When blocked, state the exact action needed from the project owner, if any. Name the relevant file or settings page and explain what that action unlocks. Continue independent work when authorized.
