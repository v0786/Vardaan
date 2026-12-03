# Phase 03 — Database implementation

## Build prompt
Act as a senior software architect, developer and QA engineer for Vardaan. Read docs/CONTEXT.md first, then all docs/ and relevant code. Use the installed Codex Unified skill if available; otherwise follow this prompt directly. Inspect git status and current branch. Do not overwrite unrelated changes. Use a phase branch or owner-approved main workflow; commit only completed work. Never commit secrets, provision paid resources or activate live payments without explicit authorization. Use synthetic fixtures. Run applicable lint, typecheck, tests and build; report actual outputs, skipped checks and blockers. Update docs/IMPLEMENTATION_STATUS.md and decision register. Stop at phase boundary and report files, commit, tests, risks and next phase.

## Scope
After phase 02 identity decisions, use an isolated Supabase development project with explicit owner approval. Implement versioned migrations, constraints, grants, RLS or approved server-only access model, tenant membership and seed fixtures. Never use production or real customer data. Test tenant isolation, restore and migrations.

## Completion gate
Actual migration and isolation test results, database advisor review and documented rollback; stop if credentials or approval missing.

## Dependencies
Previous phase completion evidence and relevant owner approvals.
