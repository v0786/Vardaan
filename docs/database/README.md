# Phase 01 PostgreSQL design

The [SQL review draft](schema-draft.sql) models the pilot and later modules in a private schema. It uses standard PostgreSQL types and constraints. Supabase PostgreSQL is the interim host. The draft has no dependency on a particular identity service.

```mermaid
erDiagram
    ORGANIZATIONS ||--o{ BRANCHES : owns
    ORGANIZATIONS ||--o{ MEMBERSHIPS : grants
    IDENTITIES ||--o{ MEMBERSHIPS : holds
    MEMBERSHIPS ||--o{ BRANCH_MEMBERSHIPS : scopes
    BRANCHES ||--o{ BRANCH_MEMBERSHIPS : includes
    BRANCHES ||--o{ SALES : records
    CUSTOMERS o|--o{ SALES : buys
    SALES ||--o{ SALE_ITEMS : contains
    SALES ||--o{ INVOICES : documents
    PRODUCT_VARIANTS ||--o{ SALE_ITEMS : sold_as
    PRODUCT_VARIANTS ||--o{ STOCK_MOVEMENTS : tracks
    BRANCHES ||--o{ STOCK_BALANCES : holds
    PLAN_VERSIONS ||--o{ SUBSCRIPTIONS : prices
    SUBSCRIPTIONS ||--o{ ENTITLEMENTS : enables
    SUBSCRIPTIONS ||--o{ BILLING_INVOICES : bills
    BILLING_INVOICES ||--o{ BILLING_PAYMENT_ATTEMPTS : collects
    MERCHANT_ACCOUNTS ||--o{ MERCHANT_ORDERS : accepts
    MERCHANT_ORDERS ||--o{ MERCHANT_PAYMENT_ATTEMPTS : collects
    MERCHANT_ACCOUNTS ||--o{ SETTLEMENTS : settles
    SETTLEMENTS ||--o{ SETTLEMENT_ITEMS : contains
```

## Data dictionary

| Area | Records and invariants |
| --- | --- |
| Identity | `identities` maps an external issuer and subject to an internal UUID. `memberships` grants organization access. `branch_memberships` narrows it to assigned branches. Store invitation token digests and expiry in `invitations`. |
| CRM and HR | `customers`, `leads`, and `activities` track customer relationships. `employees`, `attendance`, and `leave_requests` need dedicated HR permissions. Employee identity links are optional. |
| Inventory | `products` groups SKU-level `product_variants`. `suppliers`, `purchase_orders`, and `purchase_order_items` track replenishment. `stock_movements` is the quantity history and `stock_balances` supports concurrent availability checks. |
| POS and finance | `sales` and `sale_items` capture transaction amounts and cost snapshots. `invoices` include credit notes, with one original invoice per sale. `expenses` records branch outgoings and `ledger_entries` captures signed movements and reversals for operational reports. |
| Billing | Shared `plans` and immutable `plan_versions` define subscription terms. Tenant `subscriptions`, `entitlements`, `billing_invoices`, `billing_payment_attempts`, and `billing_refunds` represent Vardaan fees. |
| Merchant payments | `merchant_accounts`, `merchant_orders`, `merchant_payment_attempts`, `refunds`, `settlements`, and `settlement_items` represent customer sales. Payment and settlement relationships require the same tenant and merchant account. |
| Growth and projects | `consent_events` records grants and withdrawals. `campaigns`, `campaign_recipients`, `loyalty_entries`, and `referrals` track outreach and rewards. `projects` and `tasks` track assignments. |
| Analytics and automation | `report_definitions` names metrics and `metric_snapshots` stores branch-period values. A null value represents unavailable data. `workflows`, `workflow_runs`, `approvals`, and `outbox_jobs` support decisions and retryable work. |
| Audit | `audit_events` records the actor, action and reference with redacted metadata. `webhook_events` has unique keys scoped to stream, environment and account, with an optional tenant until provider mapping is resolved. |

## Integrity and access

- Tenant keys include `organization_id`. Composite foreign keys bind related rows to that tenant. Stock and invoice links to sales also include `branch_id`. Tenant and branch permissions still require authorization policies.
- Enable row-level security and deny ordinary access by default. Phase 03 must validate least-privilege grants, read/write policies, and organization and branch boundaries using real application roles. Keep billing, merchant payments, HR, webhooks, audit and jobs restricted by role. Confirm Data API exposure and test it independently of RLS. [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
- Use signed bigint minor units for money and validate ISO currency codes and minor-unit scale in the application. The draft validates code shape. Use decimal quantities for weighed inventory and integer minor-unit rounding rules for sale totals. Persist UTC instants with `timestamptz` and derive business dates using the branch time zone.
- Finalize sales, invoices, stock, ledger and outbox in one transaction. Lock stock balances in a consistent order. Compare the request payload when a sale idempotency key repeats, and reject conflicts. Prevent edits and deletes of finalized documents with production privileges and enforce reversal totals and currency consistency in the write transaction.
- Verify provider status and route events to their account before processing. Lock the affected order/payment for state changes or refunds. Commit dedupe, state and entitlement updates atomically. Freeze each order's merchant account mapping after creation.
- The draft indexes major branch/date, active membership, consent and job queries. Add supporting foreign-key indexes and validate query plans against representative fixtures before enabling those workflows.
- Keep finance and audit history under approved retention rules. Anonymize customer contact fields when required while preserving financial facts. Set job and webhook cleanup windows with the business owner. Store no credentials, card details or raw provider payloads in these tables.

## Migration and rollback

1. Version implementation migrations after the stack decision. Order them by dependency, starting with schema, identity and tenant primitives, then pilot tables, grants and policies. Add later modules at their implementation phases.
2. Rehearse clean migration, upgrade from the prior revision, and backup restore in the approved isolated project. Compare row counts, verify constraints and role access, and run the database advisors before deployment.
3. Use additive changes and backfill with verifiable counts before enforcing new constraints. Keep the prior application compatible through rollout. For a faulty release, roll back application code first and ship a corrective migration. Rehearse restoration for data loss in an isolated environment before cutover. [Supabase database migrations](https://supabase.com/docs/guides/deployment/database-migrations)

Phase 01 checks exercise the DDL and selected constraints in disposable PostgreSQL. Hosted RLS policies, transaction procedures, access grants, restore rehearsal and provider calls belong to later phases.
