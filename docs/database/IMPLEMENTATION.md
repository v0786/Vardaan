# Phase 03 database implementation

The isolated Supabase Free project is `vardaan-dev` in Mumbai, project reference `oejgvjgvbwneadgrypll`. Owner approval was recorded on 2026-12-03. Both checked-in migration versions match the hosted migration history.

## Runtime contract

Use private, server-only PostgreSQL connections. The runtime group role is `vardaan_runtime`. Its execution context is set only by trusted application code after session verification and within the same transaction as all scoped queries. Use parameterized `set_config` calls with `is_local=true` for `vardaan.identity_id` and `vardaan.organization_id`. Identity IDs are internal UUIDs, never accepted from browser input. An authenticated database login should be permitted to assume the runtime group role only, with no access to the helper role.

The runtime role can read the active organization, its active contacts, its caller membership and branch assignments, and eligible branches. Owners can create and update branches. Direct mutations to identity, organization and membership and direct access to payment tables are denied. The non-login helper role owns the narrow membership lookups and has no table write or RLS bypass privileges. Phase 04 adds the trusted onboarding and invitation command boundaries.

## Verification

- Hosted PostgreSQL 17.12 applied both migrations on an empty project. Readback confirmed 57 tables with forced RLS. The hosted synthetic authorization transaction passed and left zero fixture organizations.
- Native PostgreSQL 17.12 passed both authorization and commit/rollback context reset checks before and after a logical dump and restore. A separately committed synthetic sentinel survived restoration. Run `scripts/verify-database-restore.sh` with PostgreSQL server and client binaries on PATH. It starts a private Unix socket and creates disposable source and restore databases.
- Embedded PostgreSQL 17.5 also passed the broad Phase 01 constraint checks and Phase 03 authorization suite.
- Hosted security and performance advisors returned INFO findings only in this review. The security advisor reported 51 default-deny tables without policies. These tables intentionally have no runtime access until their modules are implemented. The performance advisor reported six composite FK indexes and 68 unused-index observations on the newly created database. The six FKs have selective existing prefixes. Revisit them when enabling writes in the owning modules and measure the index choices with representative workload data.

## Rollback

Local migrations run transactionally in the restore rehearsal. For a hosted failure, inspect migration history and the actual schema before retrying. If a migration was successfully applied, use a reviewed forward fix and keep its recorded migration version. Rehearse recovery on an isolated database with `pg_dump` and `pg_restore`, verify roles and tenant policies alongside data, and validate application compatibility before switching connections. The Phase 01 destructive rollback is for disposable design databases and does not remove Phase 03 role objects. No production, active payments, or customer data were used.
