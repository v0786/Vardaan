# Data dictionary

[Executable SQL](schema.sql) defines every column type, default and constraint. Unless marked global below, each table belongs to one organization. One organization can have many of each tenant entity. Tenant tables use `(organization_id, id)` except relationship or projection tables whose keys include the related records or dimensions. `created_at` records the insertion instant. Archive and revocation timestamps preserve history for linked rows.

| Table | Purpose and data |
|---|---|
| `organizations` | Tenant root with business locale and default currency. |
| `identities` | Private issuer/subject mapping to a provider-neutral actor UUID. |
| `branches` | Tenant locations and local business-day timezone. |
| `memberships` | Organization membership, coarse role and revocation state. |
| `branch_memberships` | Assigns an existing member to one branch in the same tenant. |
| `invitations` | Expiring invitation with hashed token and issuing tenant member. |
| `contacts` | CRM and POS contact, including archival or anonymization state. |
| `leads` | CRM pipeline record with optional originating contact and owner. |
| `crm_activities` | Follow-up for a lead, with a due and completion time. |
| `departments` | Tenant directory department with an optional parent. |
| `employees` | Restricted employee directory with optional account and department links. |
| `attendance` | Employee work interval with explicit instants. |
| `leave_requests` | Inclusive local date range and optional approving member. |
| `products` | Sellable family with catalog display name. |
| `variants` | SKU and base unit for a product. |
| `suppliers` | Tenant supplier directory. |
| `purchase_orders` | Supplier order header scoped to a receiving branch. |
| `purchase_items` | Quantity and supplier unit cost in order currency. |
| `sales` | Branch sale and currency snapshot, with replay key and optional reversal. |
| `sale_items` | Exact quantity and posted minor-unit price, tax and optional cost snapshots. |
| `invoices` | One issued document per sale or reversal with branch-local number. |
| `sale_tenders` | Recorded tender legs in sale currency. Provider settlement is separate. |
| `stock_movements` | Signed movement ledger with branch/SKU and optional same-SKU sale item. |
| `stock_balances` | Rebuildable branch/SKU inventory projection. |
| `expenses` | Tenant branch operating expense in its original currency. |
| `ledger_entries` | Signed operating cash movements and compensating entries. |
| `consent_events` | Append-only grant or withdrawal with channel, purpose and policy version. |
| `campaigns` | Marketing campaign definition with purpose and delivery channel. |
| `campaign_recipients` | One delivery record per campaign/contact. Consent is rechecked at send. |
| `loyalty_entries` | Idempotent points ledger for rewards, redemptions or referrals. |
| `projects` | Project header optionally scoped to a branch. |
| `project_tasks` | Project task and optional assignee with a due date. |
| `plans` | Global SaaS catalogue with stable plan code. |
| `plan_versions` | Immutable priced offer for one plan, currency and billing interval. |
| `plan_features` | Module or feature codes granted by a priced plan version. |
| `provider_accounts` | Provider namespace per environment. Rows contain opaque references only. |
| `subscriptions` | Tenant subscription with separate mandate and billing states. |
| `billing_invoices` | SaaS invoice for one subscription period in agreed currency. |
| `billing_attempts` | SaaS payment attempt with namespaced provider ID and verification timestamp. |
| `billing_refunds` | SaaS refund case tied to the original payment scope and currency. |
| `entitlements` | Time-bounded feature grant from a verified attempt or explicit trial. |
| `merchant_accounts` | Tenant-exclusive provider account or vendor namespace and onboarding state. |
| `merchant_orders` | Merchant checkout for a branch and optional POS sale, with frozen account scope. |
| `merchant_attempts` | Merchant collection attempt and provider verification state. |
| `merchant_refunds` | Merchant refund on a collection, with request dedupe and reason. |
| `merchant_disputes` | Provider dispute case attached to a specific merchant charge. |
| `settlements` | Merchant reconciliation batch by provider account and currency. |
| `settlement_items` | Signed reconciliation line, optionally linked to a charge or refund. |
| `webhook_events` | Private, account-scoped ingress dedupe before verified business resolution. |
| `daily_metrics` | Rebuildable branch/day/currency metrics with version and cost coverage. |
| `saved_reports` | Authorized report configuration for a registered report type. |
| `workflow_versions` | Versioned automation definition and enabled state. |
| `workflow_runs` | Idempotent automation execution with pinned rule version and state. |
| `workflow_approvals` | Approval decision for a workflow run from a tenant member. |
| `outbox_jobs` | Tenant-scoped delivery queue with idempotency, retry and lease fields. |
| `audit_events` | Redacted append-only tenant audit event with actor or service attribution. |
| `tenant_retention_holds` | Records a tenant hold to be consulted by authorized purge workflows. |

## Global tables

`organizations` is the tenant root. `identities`, `plans`, `plan_versions`, `plan_features`, `provider_accounts` and `webhook_events` are private global objects. Webhook events belong to a provider namespace before business resolution. Provider account objects store opaque identifiers, never secrets.

## Sensitive data classes

Contacts, invitations, employee and identity records can contain personal information. Payment amounts, provider identifiers, settlements and audit data are restricted operational records. Reports and stock balances are rebuildable projections. Outbox and audit JSON contain validated metadata and opaque references. See [retention and audit](../DATABASE.md#retention-and-audit).
