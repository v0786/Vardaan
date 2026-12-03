# Phase 00 discovery and repository audit

Audited clean main at `06d28578cc0fc175427885baa4d7b3673e875093`. Reviewed the tracked documentation, application entry point, module catalogue, domain helpers, styles, dependencies and test suite. The product baseline is owner/staff onboarding, catalogue, inventory, sales, expenses, CRM, business insights and sandbox SaaS billing. The remaining module descriptions inform design without expanding the MVP.

The React 19/Vite 6 starter lists 13 modules and lets users add temporary name-only records in four. It has no persistent data path, identity enforcement, payment integration or CI workflow. There is no dependency lockfile. The proposed stack in older plans is subordinate to the confirmed interim PostgreSQL decision in [Context](CONTEXT.md). Use [Build phases](BUILD_PHASES.md) for execution order.

| Area | Acceptance evidence now | Outstanding acceptance |
|---|---|---|
| Demo baseline | Four passing Node tests for catalogue uniqueness, integer totals, an example tenant predicate and verified payment matching. Vite production build passed after installing declared packages locally. | Add CI and reproducible installation during implementation. Lint and typecheck scripts are absent. |
| Tenant and staff | Prototype predicate only | Composite ownership constraints, deny-by-default access, branch authorization and isolated integration tests. |
| Shop operations | In-memory form only | Atomic sale, stock and ledger posting, durable invoices and reversible corrections. |
| Metrics | Product descriptions | Validate source data, missing cost versus zero, currency and business-day boundaries. |
| Billing and payments | Disabled demo, helper test | Verified and deduplicated sandbox events, entitlement lifecycle and independent merchant reconciliation. |
| Readiness | Planning documents | Restore rehearsal, monitored staging and explicit production approvals. |

## Prioritized backlog

1. Design portable SQL and review tenant integrity, data dictionary and rollback.
2. Obtain approval for the application stack and identity/access boundary.
3. Implement and verify migrations and tenant isolation in approved isolated development infrastructure.
4. Deliver the shop workflow from onboarding through first sale and dashboard with synthetic fixtures.
5. Add sandbox SaaS billing and verify entitlements. Keep merchant settlement behind its distinct approval gate.
6. Extend marketing, projects, HR, automation, AI and enterprise in roadmap order after their dependencies.

Open decisions are recorded in the [decision register](DECISION_REGISTER.md). No infrastructure was provisioned.
