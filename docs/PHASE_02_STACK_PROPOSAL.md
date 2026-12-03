# Phase 02 technology and API boundary proposal

**Status** · Awaiting owner approval. Applies to the browser-first local-shop MVP.

## Recommended architecture

Use a TypeScript modular monolith with a React/Vite frontend and a Node.js API. Deploy the static frontend and Node service behind one origin on Vercel for the pilot, subject to deployment authorization and cost review. Use Supabase Auth for identity and the confirmed Supabase-hosted PostgreSQL for data. Start with responsive web on phones and defer a Flutter decision to the mobile phase. Keep Cashfree behind a server-side adapter.

| Area | Recommendation | Alternatives and tradeoffs |
|---|---|---|
| Frontend | React, TypeScript and Vite. Reuse suitable navigation and visual conventions from the demo. A static bundle suits the authenticated business UI, lowers idle hosting cost and can move between hosts. | Next.js gives SSR and integrated routing, with extra runtime and caching concerns for a dashboard. A separate marketing site can choose SSR independently if needed. |
| Backend | Node.js TypeScript modules, using Fetch-style HTTP handlers and explicit PostgreSQL transactions. Share schema definitions with the browser where useful. Keep the platform entry point thin. | A dedicated long-running Node service simplifies worker execution and connection pooling at the cost of deployment ownership and idle capacity. Supabase Edge Functions would add another runtime and increase coupling to the database provider. |
| Identity | Supabase Auth with verified email and server-managed sessions. Map issuer and subject to the private identity key. Keep authorization in Vardaan. | Clerk or managed OIDC can reduce custom identity UX work but adds another provider and commercial dependency. Self-hosted identity adds patching, deliverability and account recovery operations. |
| Hosting | Vercel for the pilot, with a same-origin proxy or routing layer and a region measured against database latency. Use provider budgets and limits where available. | A container on a managed host gives steady worker capacity and predictable replica configuration. More infrastructure and scaling decisions fall on the team. |
| Mobile | Responsive browser experience first. Evaluate Flutter in Phase 12 against store distribution, offline device needs and team capacity. | React Native shares the TypeScript ecosystem but introduces native lifecycle and store maintenance. A PWA can extend installability while browser limitations still shape POS peripheral and offline workflows. |

The prototype has working module navigation and four focused helper tests. Its in-memory forms and helper authorization predicates are exploratory. Route integration, a typechecked application, session handling, accessible forms and enforceable permissions are implementation work. Review dependencies, connection limits, job execution duration, backup costs and expected usage before committing to paid or production resources.

## API boundary

Use same-origin `/api/v1` for browser domain requests. The frontend sends validated input and candidate organization and branch IDs. The server verifies the session, resolves the private identity and active memberships, checks role, branch and entitlement, and opens a database transaction before acting. Browser identity flows may contact the approved auth provider. Domain data goes through the Node service.

Use Secure, HttpOnly, SameSite session cookies for browser traffic and enforce origin checks or equivalent CSRF protection on state-changing browser requests. Cashfree ingress has a dedicated route with raw-body signature verification, durable dedupe and canonical status validation. Privileged secrets stay server-side. Validate method, content type, payload and response shape. Emit correlation IDs and stable errors. Cursor-paginate list endpoints and require request idempotency and amount revalidation on financial mutations.

Keep `vardaan` private. Use a non-owner PostgreSQL runtime role without `BYPASSRLS`. Resolve active actor context server-side and set it transaction-locally before tenant queries. Phase 03 must verify pooled request isolation, read/write policy behavior and role separation with real fixture requests. Keep migration, operator and worker privileges scoped independently. Hosted credentials and approval for the isolated Supabase development project are Phase 03 gates.

Organize application modules around identity and onboarding, customer and operations workflows, reporting, SaaS billing and merchant payments. Keep provider adapters at the boundary and use the outbox for asynchronous delivery. A recurring worker may run separately as load requires while sharing domain services. Start with API contract tests and measure latency, query plans and worker backlog before adding distributed services.

## Approval record

Owner approval of this proposal is pending. Record the owner's decision and any modifications in the [decision register](DECISION_REGISTER.md) before adopting the stack. The approval for the isolated Supabase development project is a separate explicit decision.
