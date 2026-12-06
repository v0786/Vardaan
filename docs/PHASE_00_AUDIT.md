# Phase 00 — Repository audit

Baseline reviewed at `06d2857`. Vardaan targets India-first local retailers. The pilot should validate whether a shop can set up a branch, record a sale, and understand its sales and stock from the dashboard.

## Decision register

| Status | Decision | Source or review point |
| --- | --- | --- |
| Confirmed | Supabase-hosted PostgreSQL is the interim database. Keep the schema portable where practical. | [Product context](CONTEXT.md) |
| Confirmed | Cashfree is the selected payment provider. Keep Vardaan subscription fees separate from merchant sales and settlements. | [Product context](CONTEXT.md), [payments plan](PAYMENTS.md) |
| Open | Frontend, backend, identity provider, access model and hosting. React/Vite is the prototype. Architecture and deployment suggestions are inputs to Phase 02. | [Technology selection](prompts/PHASE_02.md) |
| Open | Pilot cohort, plans and prices, legal entity, trademark clearance, and merchant eligibility and settlement terms. | [Roadmap](ROADMAP.md), [subscription policy draft](SUBSCRIPTIONS.md) |
| Scope to reconcile | The PRD defers HR beyond MVP, while Phase 05 groups CRM and HR before inventory and POS. Retain the published phase order and resolve the pilot release scope before building HR. | [PRD](PRD.md), [build phases](BUILD_PHASES.md) |

## Prototype inventory

- React 19.1.1 and Vite 6.4.1 render a catalog of 13 modules. CRM, HR, Inventory and Projects accept name-only demo entries held in memory until reload.
- Domain tests cover catalog uniqueness, integer money arithmetic, a sample permission predicate and a sample payment predicate. The predicates are standalone examples. The UI has no authenticated routes, database, backend, payment calls or production authorization.
- npm lockfile added for repeatable installs. The repository has no CI workflow, lint script, typecheck script or browser test suite.
- A clean npm install, all four unit tests and the production bundle were verified locally. Browser interactions and deployed behavior remain unverified.

## Pilot acceptance matrix

| Area | Evidence required | Current coverage |
| --- | --- | --- |
| Identity and branch access | Sign up, create an organization and branch, invite staff, and deny cross-tenant and unassigned-branch reads and writes. | Example permission unit test |
| Catalogue, stock, sales and invoices | Commit a sale and stock movement atomically. Repeated requests produce one sale and one invoice. Returns create compensating entries. | Integer amount unit test |
| Customers, expenses and dashboard | Results match fixture sales and expenses for the selected branch and period. Margin reflects missing cost data. | Planned feature descriptions |
| SaaS subscription | Sandbox checkout grants access after verified payment. Invalid, duplicate and delayed events preserve the correct state. | Example payment unit test |
| Mobile and keyboard flows | Pilot onboarding, sale and reporting flows work at mobile and desktop widths and with keyboard navigation. | Responsive stylesheet |

## Prioritized backlog

1. Phase 01. Define tenant and branch keys, references and query indexes. Document transaction boundaries, integer amounts and currency, immutable financial records, distinct billing and merchant payment models, retention, and migration and rollback strategy.
2. Phase 02. Choose identity, server access boundaries, frontend and hosting after owner review. Clarify the HR release scope and which pilot features need subscription gating.
3. Phases 03–04. Verify real tenant isolation and restore on an approved development environment. Implement signup, branch onboarding, role enforcement and repeatable CI.
4. Phases 05–08. Build operational workflows and reconcile dashboard results against fixtures. Validate SaaS billing in the Cashfree sandbox before enabling paid access.
5. Phases 09–13. Follow the separate merchant, growth, automation, enterprise and launch gates in the phase plan.
