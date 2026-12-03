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
