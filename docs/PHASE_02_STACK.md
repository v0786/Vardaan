# Phase 02 architecture decision

Status: proposed, pending owner approval.

| Area | Proposal | Tradeoff |
| --- | --- | --- |
| Web | React, TypeScript and Vite | Preserves the prototype's component model and gives the dashboard a static build. A full-stack framework would combine server rendering and API routing but adds migration work for the authenticated pilot. |
| Backend | Node.js TypeScript modular monolith with a versioned HTTP API | Shares tooling with the UI and keeps transactions and provider adapters together. A separate service per module would add deployment and operational overhead. Keep request adapters thin so the backend can move to a long-lived Node host. |
| Identity | Supabase Auth for verified email and sessions | Reduces credential-management work. Map issuer and subject to an internal identity so memberships stay portable. Other OIDC providers remain possible if SSO or pricing needs change. [Supabase JWT documentation](https://supabase.com/docs/guides/auth/jwts) |
| Database | Supabase PostgreSQL, private schema, least-privilege Node runtime role and tenant RLS | Meets the confirmed hosting choice with portable SQL. Direct browser access to tenant tables would require exposing a Data API schema and duplicating more authorization at the database boundary. Use a transaction pooler where justified by function concurrency and test connection behavior. [Supabase connection guidance](https://supabase.com/docs/guides/database/connecting-to-postgres) |
| Hosting | Vercel for the web build and initial HTTP functions | Fits a static dashboard and bursty requests. A managed Node container gives more control over persistent workers at the cost of more operational work. Set budget and alert thresholds before provisioning. Validate regional latency and execution limits before the pilot. [Vercel Node.js runtime](https://vercel.com/docs/functions/runtimes/node-js) |
| Mobile | Responsive web for the pilot, revisit Flutter and React Native in Phase 12 | Flutter adds a separate UI toolchain. React Native shares TypeScript and API contracts. Both need separate device testing and release operations. |

## API boundary

- The browser handles sign-in through the identity provider and calls `/api/v1` with the user access token. The Node API verifies signature, issuer, audience and expiry and maps the subject to an internal identity. It derives access from stored memberships and assigned branches.
- Each user request opens a database transaction with local identity context set by the trusted server. Application policy and database policies check tenant, branch and action. Use a runtime role without ownership or RLS bypass. Test identity context across pooled connections and fail closed when it is missing.
- Domain services share the same database transaction for sale, stock, invoice, ledger and outbox writes. Validate payloads, return stable error codes, and require idempotency for financial mutations.
- Cashfree webhooks use a separate endpoint and verify the raw payload before accepting events. A narrowly scoped worker processes durable jobs with retry and dedupe. Keep payment credentials and privileged roles server-side. Select job hosting before the first workflow requiring durable background processing.
- Phase 03 begins with synthetic fixtures in an explicitly approved development environment. Phase 04 adds browser onboarding and representative user journeys. Where transaction-scoped access cannot be verified, hold the affected feature until the isolation tests pass.
