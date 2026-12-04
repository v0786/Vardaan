# Implementation status

v0.1: React/Vite demo navigation, 13 product descriptions, temporary name-only records for CRM/HR/Inventory/Projects, pure domain helpers and tests. No real persistence, authentication, authorization enforcement, database migrations, provider calls, invoices or AI. Domain helpers are examples, not a security boundary. Never enter real data into the demo. Cashfree remains sandbox-first and disabled.

## Phase 00 complete

See the [repository audit and backlog](PHASE_00_AUDIT.md) and [decision register](DECISION_REGISTER.md).

## Phase 01 complete

[Database design](DATABASE.md) includes 57 tables, an ERD, data dictionary, executable SQL, verification fixtures and rollback design. Embedded PostgreSQL 17.5 passed the schema, synthetic tenant and payment integrity checks, default-deny probes and rollback/reapply test. No hosted project was provisioned or changed. Phase 02 approval is recorded below.

## Phase 02 complete

The owner approved the [technology and API boundary](PHASE_02_STACK_PROPOSAL.md) and authorized an isolated Supabase Free development project on 2026-12-03.

## Phase 03 complete

Both versioned migrations are applied in the isolated Supabase Free development project. Hosted tenant-isolation checks and native backup/restore passed. See the [database implementation evidence](database/IMPLEMENTATION.md).

## Phase 04 app foundation

The React workspace shell and same-origin Node API implement signup, verified identity and session handling, organization and first-branch onboarding, branch creation, manual staff invitations, permission gates, active entitlement reads and audit events. The dependency lockfile and CI workflow cover lint, typecheck, tests, build and native database verification.

The local signup-to-workspace integration passed with the real API and PostgreSQL and a synthetic Auth provider. The responsive browser smoke passed with synthetic API responses, and hosted SQL fixtures verified the onboarding migration. Hosted email confirmation and deployment were outside these checks. Staff invitations grant organization membership with branch access denied by default.

## Phase 05 CRM and HR

The workspace supports contacts, leads, lead-to-customer conversion, follow-ups, employee records, attendance, and leave decisions. Owners manage branch assignments from Team. CRM allows owners and assigned managers or staff. HR allows owners and assigned managers. CSV export requires an owner or manager and writes a tenant audit entry. Both modules support branch filtering, text search and cursor pagination.

Native PostgreSQL 17.12 passed isolated authorization fixtures, atomic lead conversion, leave decisions, and logical restore. The API integration passed onboarding, denied access, branch assignment and revocation, conversion replay, follow-ups, export authorization and leave validation. Chromium smoke tests at 390px verified the browser workflows with synthetic API responses.

The Phase 05 CRM, HR and branch assignment migrations are applied and verified in hosted development. The reconciliation evidence is recorded below.

## Phase 06 inventory and POS

Inventory supports catalog and pricing, suppliers, purchase orders and atomic receipts, branch balances, adjustment replay protection and movement history. POS supports carts, manual tender recording, invoices and printable credit notes. The database posts sale, stock, tender, ledger and invoice in one transaction, with server-side prices and idempotency. Returns are full compensating transactions restricted to owners and assigned managers. Invoice numbering is an internal identifier with no statutory compliance claim.

Native PostgreSQL 17.12 passed purchase receipt replay, concurrent exact-once sale replay, stock contention, unique invoice numbers, one full return, accounting and stock reversal, tenant authorization, and backup/restore checks. Mobile Chromium passed the browser smoke with synthetic API responses. The inventory and POS migrations passed both local and hosted database checks.

## Phase 07 finance and insights

The workspace supports audited expense and other-income entries, a signed cash ledger, branch/date filters, ledger CSV, and revenue, COGS, margin, and cash summaries. Owners and assigned managers or accountants have access. Reports use inclusive branch business dates and an explicit currency. Reversals reduce revenue and COGS. Missing item costs keep margin unavailable, and a period without linked customer sales displays that absence. Current POS does not yet capture customer links.

Native PostgreSQL and the API integration reconciled net sales, returns, costs, expenses, income and cash to synthetic postings. They also checked finance authorization, idempotency, currency, date boundaries, unknown costs and audit events. The mobile Chromium smoke passed report navigation, an exact minor-unit expense, unavailable metrics and CSV download with synthetic API responses. The finance and insight migrations passed both local and hosted database checks.

## Phase 08 Cashfree sandbox implementation

The owner billing portal, sandbox API adapter, signed webhook handler and billing migration are implemented and verified with synthetic responses. Native PostgreSQL verified membership and owner scope, mandate versus payment separation, exact amount matching, replay, failed and late charges, cancellation, partial and full refunds, and backup/restore. The browser smoke verified sandbox checkout state and owner controls using synthetic API and SDK responses.

The real Cashfree sandbox gate remains open. The owner requested synthetic testing for now. The code ships with the sandbox switch disabled and no priced sandbox offers. Real provider checks require sandbox credentials and an authorized HTTPS webhook target. Hosted migration coverage is recorded above. No merchant onboarding, production deployment or live payments were performed. [Sandbox setup and verification plan](CASHFREE_SANDBOX.md)


## Development integration follow-up — 2026-12-04

All 11 migrations are applied to Supabase project `vardaan-dev`. Checked-in versions match the hosted history. Hosted SQL verified authorization, onboarding, CRM, HR, inventory, POS, insights, and billing. Readback found 60 application tables, zero organization fixtures, zero sandbox offers, and no `vardaan` schema access for the browser API roles. Advisors reported INFO findings only. The 21 tables with no policies remain private and unavailable to runtime. The six FK index observations and 47 unused-index observations remain tracked for workload review.

The Vite build has a same-origin Node.js API function for Vercel and retains the local API entry point. Local requests verified session and origin checks, request-size limits and the disabled billing webhook. This workspace could not connect to hosted PostgreSQL directly or through the Mumbai pooler. Managed SQL checks ran through the Supabase connector. A deployed UI-to-hosted-PostgreSQL smoke test and real Cashfree tests are pending.
