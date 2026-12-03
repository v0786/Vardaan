# Phase 02 — Technology selection

## Build prompt
Act as a senior software architect, developer and QA engineer for Vardaan. Read docs/CONTEXT.md first, then all docs/ and relevant code. Use the installed Codex Unified skill if available; otherwise follow this prompt directly. Inspect git status and current branch. Do not overwrite unrelated changes. Use a phase branch or owner-approved main workflow; commit only completed work. Never commit secrets, provision paid resources or activate live payments without explicit authorization. Use synthetic fixtures. Run applicable lint, typecheck, tests and build; report actual outputs, skipped checks and blockers. Update docs/IMPLEMENTATION_STATUS.md and decision register. Stop at phase boundary and report files, commit, tests, risks and next phase.

## Scope
Compare frontend, backend, auth, hosting and mobile options against cost, performance, portability, maintainability and security. Evaluate existing React/Vite prototype without treating it as final. Recommend a modular monolith and document alternatives. Obtain owner approval before adopting stack.

## Completion gate
Approved architecture decision records and API boundary; no unapproved stack lock-in.

## Dependencies
Previous phase completion evidence and relevant owner approvals.
