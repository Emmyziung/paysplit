# PaySplit documentation

[AGENTS.md](../AGENTS.md) is the entry point for project instructions. The [PRD](<../Copy of PaySplit PRD.docx>), [project scope](<../Copy of PaySplit_Project_Scope.docx>) and [full-stack role brief](<../Copy of PaySplit_Role_FullStack.docx>) contain the assessment requirements.

The owner-selected assessment domain is [splitpay.cv](https://www.splitpay.cv). Domain configuration and hosted verification are tracked in the [hosting record](implementation/MODULE_01_SANDBOX.md#16-assessment-domain).

| Folder | Responsibility | Documents |
| --- | --- | --- |
| `engineering/` | System boundaries, proposed technology choices, app design, coding conventions, accessibility and Figma integration | [Architecture](engineering/ARCHITECTURE.md), [Backend design plan](engineering/BACKEND_PLAN.md), [Frontend design plan](engineering/FRONTEND_PLAN.md), [Engineering standards](engineering/ENGINEERING_STANDARDS.md) |
| `controls/` | Security, privacy, authorization and financial integrity requirements | [Security](controls/SECURITY.md), [Financial invariants](controls/FINANCIAL_INVARIANTS.md) |
| `delivery/` | Build sequence, module checklists, verification and assessment deliverables | [Full-stack execution plan](delivery/FULL_STACK_EXECUTION_PLAN.md), [Development workflow](delivery/DEVELOPMENT_WORKFLOW.md), [Testing strategy](delivery/TESTING_STRATEGY.md), [Module 4 plan](delivery/MODULE_04_DESTINATIONS_AND_RULES.md), [Module 5 plan](delivery/MODULE_05_SALARY_ACCOUNT_AND_LEDGER.md), [Module 8 plan](delivery/MODULE_08_ADMIN_DASHBOARD_AND_SANDBOX_PAYINS.md), [Module 9 plan](delivery/MODULE_09_REPORTING_NOTIFICATIONS_AND_SETTINGS.md) |
| `implementation/` | Changes, decisions, and verification as each module is built | [Module 1 sandbox and hosting record](implementation/MODULE_01_SANDBOX.md), [Module 2 workspace, database, and account access](implementation/MODULE_02_ACCOUNT_ACCESS.md), [Module 3 profile, KYC, and eligibility](implementation/MODULE_03_ONBOARDING.md), [Module 4 destinations and rules](implementation/MODULE_04_DESTINATIONS_AND_RULES.md), [Module 5 salary account and ledger](implementation/MODULE_05_SALARY_ACCOUNT_AND_LEDGER.md), [Module 6 split execution](implementation/MODULE_06_SPLIT_EXECUTION.md), [Module 6 dashboard and transactions](implementation/MODULE_06_DASHBOARD_AND_TRANSACTIONS.md), [Module 7 Beneficiary payouts](implementation/MODULE_07_BENEFICIARY_PAYOUTS.md), [Module 8 admin and sandbox pay-ins](implementation/MODULE_08_ADMIN_DASHBOARD_AND_SANDBOX_PAYINS.md), [Module 9 reporting, notifications, and settings](implementation/MODULE_09_REPORTING_NOTIFICATIONS_AND_SETTINGS.md) |
| `design/` | Design references and implementation decisions | [Module 2 account access](design/MODULE_02_ACCOUNT_ACCESS.md), [Module 4 destinations and rules](design/MODULE_04_DESTINATIONS_AND_RULES.md), [Module 5 salary account](design/MODULE_05_SALARY_ACCOUNT_AND_LEDGER.md), [Module 8 admin](design/MODULE_08_ADMIN_DASHBOARD_AND_SANDBOX_PAYINS.md) |
| `adr/` | Significant decisions, their rationale and decisions awaiting review | [Architecture decision register](adr/README.md) |

- Use the design plans for technology and boundaries. Use the execution plan for build order, module tasks, and completion checks.
- Keep module plans with delivery docs as each module is prepared.
- Store Figma references in `docs/design/` when the relevant frontend work begins. See the [Figma integration guidelines](engineering/ENGINEERING_STANDARDS.md#figma-integration).
