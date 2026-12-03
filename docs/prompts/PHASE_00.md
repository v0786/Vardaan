# Phase 00 — Discovery and repository audit

## Build prompt
Act as a senior software architect, developer and QA engineer for Vardaan. Read docs/CONTEXT.md first, then all docs/ and relevant code. Use the installed Codex Unified skill if available; otherwise follow this prompt directly. Inspect git status and current branch. Do not overwrite unrelated changes. Use a phase branch or owner-approved main workflow; commit only completed work. Never commit secrets, provision paid resources or activate live payments without explicit authorization. Use synthetic fixtures. Run applicable lint, typecheck, tests and build; report actual outputs, skipped checks and blockers. Update docs/IMPLEMENTATION_STATUS.md and decision register. Stop at phase boundary and report files, commit, tests, risks and next phase.

## Scope
Read all existing docs and code. Reconcile conflicting decisions with CONTEXT.md. Inventory current prototype, dependencies, test coverage and risks. Produce decision register, scope, acceptance matrix and backlog. Preserve existing work.

## Completion gate
Audit report, prioritized backlog and explicit unresolved decisions; no infrastructure provisioned.

## Dependencies
Existing repository and documentation.
