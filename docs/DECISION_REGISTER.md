# Decision register

| Decision | Status | Evidence or next gate |
|---|---|---|
| Vardaan OS working name, India-first local shops, growth insights | Confirmed product direction | [Context](CONTEXT.md). Trademark clearance remains open. |
| Supabase-hosted PostgreSQL with portable SQL | Confirmed interim provider | [Context](CONTEXT.md). Hosted implementation and provisioning have a separate gate. |
| Cashfree, sandbox first, separate SaaS fees and merchant funds | Confirmed direction | [Context](CONTEXT.md), [Payments](PAYMENTS.md). No live activation or merchant settlement authorized. |
| Frontend, backend, identity and pilot hosting | Approved | Phase 02 owner approval on 2026-12-03. Storage, Realtime, Edge Functions and native mobile remain open. |
| Legal entity, tax, privacy and retention, trademark, pricing and trial | Open | Owner and appropriate legal/commercial review before pilot or launch. |
| Merchant settlement model, KYC, fees and international eligibility | Open | Provider and owner approval before live merchant payments. |

[Build phases](BUILD_PHASES.md) governs execution order. [Roadmap](ROADMAP.md) describes proposed product milestones.

## Phase 01 design decisions

| Decision | Status | Evidence or next gate |
|---|---|---|
| Standard PostgreSQL with private schema, tenant-composite keys and default-deny RLS | Phase 01 design reviewed | [Design](DATABASE.md). Phase 03 implements approved runtime access after Phase 02. |
| Minor-unit amounts, exact stock quantities and explicit branch business dates | Phase 01 design reviewed | Final tax, FX and reporting policy remain open. |
| Separate SaaS billing and merchant account namespaces and records | Phase 01 design reviewed | Sandbox verification and settlement decisions remain gated. |
| Proposed retention windows | Pending approval | Validate with legal/privacy and Cashfree requirements before adopting purge jobs. |

## Phase 02 approval

React/Vite with TypeScript, a same-origin Node.js modular API, Supabase Auth and PostgreSQL, Vercel pilot hosting, and responsive web before selecting a native mobile stack. Owner approved on 2026-12-03 and authorized an isolated Supabase Free development project. See the [technology and API boundary proposal](PHASE_02_STACK_PROPOSAL.md).

## Phase 03 development environment

The owner authorized the isolated Supabase Free development project. The project was created in the connected organization in Mumbai, selected for the India-first pilot. PostgreSQL runtime authorization uses a private non-owner role with transaction-local server-derived actor and organization context.

## Phase 05 module access

CRM and HR are available by trial role in the development workspace. Owners can grant or remove branch assignments. Branch-scoped managers can use both modules and scoped exports. Staff can use assigned CRM branches, with HR and exports denied. Paid entitlement rules remain part of the billing phase.

## Phase 07 finance definitions

Net sales exclude recorded taxes and deduct returns. COGS uses posted sales cost snapshots and offsets returned costs. Gross margin is unavailable when a selected sale line has no cost. Net cash covers recorded operating ledger movements and is neither settlement balance nor statutory accounting. Low stock counts current tracked branch and SKU pairs at zero or lower. Repeat-customer metrics use linked original purchases during the selected period.

## Phase 08 sandbox scope

Cashfree subscriptions use the sandbox API and keep SaaS billing separate from merchant money. The owner chose synthetic tests for this iteration. Provider-backed tests require configured sandbox secrets and an authorized HTTPS test target. Plan pricing and merchant settlement arrangements remain open.
