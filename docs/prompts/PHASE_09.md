# Phase 09 — Merchant payments

## Build prompt
Act as a senior software architect, developer and QA engineer for Vardaan. Read docs/CONTEXT.md first, then all docs/ and relevant code. Use the installed Codex Unified skill if available; otherwise follow this prompt directly. Inspect git status and current branch. Do not overwrite unrelated changes. Use a phase branch or owner-approved main workflow; commit only completed work. Never commit secrets, provision paid resources or activate live payments without explicit authorization. Use synthetic fixtures. Run applicable lint, typecheck, tests and build; report actual outputs, skipped checks and blockers. Update docs/IMPLEMENTATION_STATUS.md and decision register. Stop at phase boundary and report files, commit, tests, risks and next phase.

## Scope
Only after approved Cashfree merchant/vendor arrangement, implement sandbox merchant onboarding, order checkout, direct or approved split settlement, refund/dispute and reconciliation. Keep vendor mapping immutable per order; no pooled funds or assumed commission.

## Completion gate
Merchant KYC and settlement eligibility documented; sandbox reconciliation passes; live activation gated.

## Dependencies
Previous phase completion evidence and relevant owner approvals.
