# Phase 01 — Database design

## Build prompt
Act as a senior software architect, developer and QA engineer for Vardaan. Read docs/CONTEXT.md first, then all docs/ and relevant code. Use the installed Codex Unified skill if available; otherwise follow this prompt directly. Inspect git status and current branch. Do not overwrite unrelated changes. Use a phase branch or owner-approved main workflow; commit only completed work. Never commit secrets, provision paid resources or activate live payments without explicit authorization. Use synthetic fixtures. Run applicable lint, typecheck, tests and build; report actual outputs, skipped checks and blockers. Update docs/IMPLEMENTATION_STATUS.md and decision register. Stop at phase boundary and report files, commit, tests, risks and next phase.

## Scope
Design portable PostgreSQL schemas for core, CRM, HR, inventory, sales, finance, marketing, projects, billing, payments, analytics, automation and audit. Define tenant-scoped keys, foreign keys, indexes, money/currency, timestamps, retention, audit and migration strategy. Produce ERD and SQL design; verify current Supabase documentation. Do not assume Supabase Auth.

## Completion gate
Reviewed schema and data dictionary; cross-tenant constraints and migration/rollback plan; no production changes.

## Dependencies
Previous phase completion evidence and relevant owner approvals.
