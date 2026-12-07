-- Phase 01 review draft. Apply only to disposable test databases.
begin;

create schema vardaan;
revoke all on schema vardaan from public;

create domain vardaan.currency_code as text check (value ~ '^[A-Z]{3}$');

create table vardaan.organizations (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    country_code text not null check (country_code ~ '^[A-Z]{2}$'),
    default_currency vardaan.currency_code not null,
    time_zone text not null,
    created_at timestamptz not null default now()
);

create table vardaan.identities (
    id uuid primary key default gen_random_uuid(),
    issuer text not null,
    subject text not null,
    unique (issuer, subject)
);

create table vardaan.plans (
    id uuid primary key default gen_random_uuid(),
    code text not null unique
);

create table vardaan.plan_versions (
    id uuid primary key default gen_random_uuid(),
    plan_id uuid not null references vardaan.plans (id),
    version integer not null check (version > 0),
    amount_minor bigint not null check (amount_minor >= 0),
    currency vardaan.currency_code not null,
    interval_months integer not null check (interval_months > 0),
    unique (plan_id, version)
);

create table vardaan.branches (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    name text not null,
    time_zone text not null,
    primary key (organization_id, id)
);

create table vardaan.memberships (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    identity_id uuid not null references vardaan.identities(id),
    role text not null check (role in ('owner','manager','cashier','accountant','staff')),
    revoked_at timestamptz,
    unique (organization_id, identity_id),
    primary key (organization_id, id)
);

create table vardaan.branch_memberships (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    branch_id uuid not null,
    membership_id uuid not null,
    unique (organization_id, branch_id, membership_id),
    primary key (organization_id, id),
    foreign key (organization_id, branch_id) references vardaan.branches (organization_id, id),
    foreign key (organization_id, membership_id) references vardaan.memberships (organization_id, id)
);

create table vardaan.invitations (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    email text not null,
    token_hash text not null unique,
    requested_role text not null,
    expires_at timestamptz not null,
    accepted_at timestamptz,
    primary key (organization_id, id)
);

create table vardaan.customers (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    display_name text not null,
    email text,
    phone text,
    anonymized_at timestamptz,
    primary key (organization_id, id)
);

create table vardaan.leads (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    customer_id uuid,
    owner_membership_id uuid,
    title text not null,
    stage text not null,
    primary key (organization_id, id),
    foreign key (organization_id, customer_id) references vardaan.customers (organization_id, id),
    foreign key (organization_id, owner_membership_id) references vardaan.memberships (organization_id, id)
);

create table vardaan.activities (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    lead_id uuid not null,
    actor_membership_id uuid,
    kind text not null,
    due_at timestamptz,
    completed_at timestamptz,
    primary key (organization_id, id),
    foreign key (organization_id, lead_id) references vardaan.leads (organization_id, id),
    foreign key (organization_id, actor_membership_id) references vardaan.memberships (organization_id, id)
);

create table vardaan.employees (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    branch_id uuid not null,
    membership_id uuid,
    display_name text not null,
    active boolean not null default true,
    primary key (organization_id, id),
    foreign key (organization_id, branch_id) references vardaan.branches (organization_id, id),
    foreign key (organization_id, membership_id) references vardaan.memberships (organization_id, id)
);

create table vardaan.attendance (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    employee_id uuid not null,
    started_at timestamptz not null,
    ended_at timestamptz,
    check (ended_at >= started_at),
    primary key (organization_id, id),
    foreign key (organization_id, employee_id) references vardaan.employees (organization_id, id)
);

create table vardaan.leave_requests (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    employee_id uuid not null,
    starts_on date not null,
    ends_on date not null,
    status text not null,
    reviewer_membership_id uuid,
    check (ends_on >= starts_on),
    primary key (organization_id, id),
    foreign key (organization_id, employee_id) references vardaan.employees (organization_id, id),
    foreign key (organization_id, reviewer_membership_id) references vardaan.memberships (organization_id, id)
);

create table vardaan.products (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    name text not null,
    archived_at timestamptz,
    primary key (organization_id, id)
);

create table vardaan.product_variants (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    product_id uuid not null,
    sku text not null,
    unit_price_minor bigint not null check (unit_price_minor >= 0),
    currency vardaan.currency_code not null,
    unique (organization_id, sku),
    primary key (organization_id, id),
    foreign key (organization_id, product_id) references vardaan.products (organization_id, id)
);

create table vardaan.suppliers (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    name text not null,
    primary key (organization_id, id)
);

create table vardaan.purchase_orders (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    branch_id uuid not null,
    supplier_id uuid not null,
    currency vardaan.currency_code not null,
    status text not null,
    primary key (organization_id, id),
    foreign key (organization_id, branch_id) references vardaan.branches (organization_id, id),
    foreign key (organization_id, supplier_id) references vardaan.suppliers (organization_id, id)
);

create table vardaan.purchase_order_items (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    purchase_order_id uuid not null,
    variant_id uuid not null,
    quantity numeric(18,3) not null check (quantity > 0),
    unit_cost_minor bigint not null check (unit_cost_minor >= 0),
    primary key (organization_id, id),
    foreign key (organization_id, purchase_order_id) references vardaan.purchase_orders (organization_id, id),
    foreign key (organization_id, variant_id) references vardaan.product_variants (organization_id, id)
);

create table vardaan.sales (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    branch_id uuid not null,
    customer_id uuid,
    currency vardaan.currency_code not null,
    total_minor bigint not null check (total_minor >= 0),
    operation_key text not null,
    unique (organization_id, operation_key),
    unique (organization_id, branch_id, id),
    primary key (organization_id, id),
    foreign key (organization_id, branch_id) references vardaan.branches (organization_id, id),
    foreign key (organization_id, customer_id) references vardaan.customers (organization_id, id)
);

create table vardaan.sale_items (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    sale_id uuid not null,
    variant_id uuid not null,
    quantity numeric(18,3) not null check (quantity > 0),
    unit_price_minor bigint not null check (unit_price_minor >= 0),
    line_total_minor bigint not null check (line_total_minor >= 0),
    unit_cost_minor bigint check (unit_cost_minor >= 0),
    primary key (organization_id, id),
    foreign key (organization_id, sale_id) references vardaan.sales (organization_id, id),
    foreign key (organization_id, variant_id) references vardaan.product_variants (organization_id, id)
);

create table vardaan.stock_balances (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    branch_id uuid not null,
    variant_id uuid not null,
    quantity numeric(18,3) not null check (quantity >= 0),
    updated_at timestamptz not null default now(),
    unique (organization_id, branch_id, variant_id),
    primary key (organization_id, id),
    foreign key (organization_id, branch_id) references vardaan.branches (organization_id, id),
    foreign key (organization_id, variant_id) references vardaan.product_variants (organization_id, id)
);

create table vardaan.stock_movements (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    branch_id uuid not null,
    variant_id uuid not null,
    sale_id uuid,
    quantity_delta numeric(18,3) not null check (quantity_delta <> 0),
    reason text not null,
    operation_key text not null,
    unique (organization_id, operation_key),
    foreign key (organization_id, branch_id, sale_id) references vardaan.sales (organization_id, branch_id, id),
    primary key (organization_id, id),
    foreign key (organization_id, branch_id) references vardaan.branches (organization_id, id),
    foreign key (organization_id, variant_id) references vardaan.product_variants (organization_id, id)
);

create table vardaan.invoices (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    branch_id uuid not null,
    sale_id uuid not null,
    invoice_number text not null,
    document_kind text not null check (document_kind in ('invoice','credit_note')),
    original_document_id uuid,
    total_minor bigint not null check (total_minor >= 0),
    currency vardaan.currency_code not null,
    unique (organization_id, branch_id, invoice_number),
    unique (organization_id, branch_id, id),
    foreign key (organization_id, branch_id, sale_id) references vardaan.sales (organization_id, branch_id, id),
    foreign key (organization_id, branch_id, original_document_id) references vardaan.invoices (organization_id, branch_id, id),
    check ((document_kind = 'credit_note') = (original_document_id is not null)),
    primary key (organization_id, id)
);

create table vardaan.expenses (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    branch_id uuid not null,
    category text not null,
    amount_minor bigint not null check (amount_minor > 0),
    currency vardaan.currency_code not null,
    incurred_on date not null,
    primary key (organization_id, id),
    foreign key (organization_id, branch_id) references vardaan.branches (organization_id, id)
);

create table vardaan.ledger_entries (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    branch_id uuid not null,
    operation_key text not null,
    amount_minor bigint not null check (amount_minor <> 0),
    currency vardaan.currency_code not null,
    category text not null,
    reverses_entry_id uuid,
    unique (organization_id, operation_key),
    unique (organization_id, branch_id, id),
    foreign key (organization_id, branch_id, reverses_entry_id) references vardaan.ledger_entries (organization_id, branch_id, id),
    primary key (organization_id, id),
    foreign key (organization_id, branch_id) references vardaan.branches (organization_id, id)
);

create table vardaan.consent_events (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    customer_id uuid not null,
    channel text not null,
    purpose text not null,
    granted boolean not null,
    source text not null,
    primary key (organization_id, id),
    foreign key (organization_id, customer_id) references vardaan.customers (organization_id, id)
);

create table vardaan.campaigns (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    name text not null,
    channel text not null,
    status text not null,
    primary key (organization_id, id)
);

create table vardaan.campaign_recipients (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    campaign_id uuid not null,
    customer_id uuid not null,
    delivery_status text not null,
    unique (organization_id, campaign_id, customer_id),
    primary key (organization_id, id),
    foreign key (organization_id, campaign_id) references vardaan.campaigns (organization_id, id),
    foreign key (organization_id, customer_id) references vardaan.customers (organization_id, id)
);

create table vardaan.loyalty_entries (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    customer_id uuid not null,
    points_delta bigint not null check (points_delta <> 0),
    operation_key text not null,
    unique (organization_id, operation_key),
    primary key (organization_id, id),
    foreign key (organization_id, customer_id) references vardaan.customers (organization_id, id)
);

create table vardaan.referrals (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    referrer_id uuid not null,
    referred_id uuid not null,
    unique (organization_id, referred_id),
    check (referrer_id <> referred_id),
    primary key (organization_id, id),
    foreign key (organization_id, referrer_id) references vardaan.customers (organization_id, id),
    foreign key (organization_id, referred_id) references vardaan.customers (organization_id, id)
);

create table vardaan.projects (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    branch_id uuid,
    name text not null,
    status text not null,
    primary key (organization_id, id),
    foreign key (organization_id, branch_id) references vardaan.branches (organization_id, id)
);

create table vardaan.tasks (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    project_id uuid not null,
    assignee_membership_id uuid,
    title text not null,
    status text not null,
    due_at timestamptz,
    primary key (organization_id, id),
    foreign key (organization_id, project_id) references vardaan.projects (organization_id, id),
    foreign key (organization_id, assignee_membership_id) references vardaan.memberships (organization_id, id)
);

create table vardaan.subscriptions (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    plan_version_id uuid not null references vardaan.plan_versions(id),
    state text not null,
    period_start timestamptz,
    period_end timestamptz,
    provider_environment text not null check (provider_environment in ('sandbox','production')),
    provider_account_id text not null,
    provider_subscription_id text,
    unique (provider_environment, provider_account_id, provider_subscription_id),
    check (period_end > period_start),
    primary key (organization_id, id)
);

create table vardaan.entitlements (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    subscription_id uuid not null,
    capability text not null,
    valid_from timestamptz not null,
    valid_until timestamptz not null,
    check (valid_until > valid_from),
    unique (organization_id, subscription_id, capability, valid_from),
    primary key (organization_id, id),
    foreign key (organization_id, subscription_id) references vardaan.subscriptions (organization_id, id)
);

create table vardaan.billing_invoices (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    subscription_id uuid not null,
    billing_number text not null,
    amount_minor bigint not null check (amount_minor >= 0),
    currency vardaan.currency_code not null,
    unique (organization_id, billing_number),
    primary key (organization_id, id),
    foreign key (organization_id, subscription_id) references vardaan.subscriptions (organization_id, id)
);

create table vardaan.billing_payment_attempts (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    billing_invoice_id uuid not null,
    environment text not null check (environment in ('sandbox','production')),
    provider_account_id text not null,
    provider_payment_id text not null,
    amount_minor bigint not null check (amount_minor >= 0),
    currency vardaan.currency_code not null,
    status text not null,
    unique (environment, provider_account_id, provider_payment_id),
    primary key (organization_id, id),
    foreign key (organization_id, billing_invoice_id) references vardaan.billing_invoices (organization_id, id)
);

create table vardaan.merchant_accounts (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    environment text not null check (environment in ('sandbox','production')),
    provider_account_id text not null,
    provider_vendor_id text not null,
    status text not null,
    unique (environment, provider_account_id, provider_vendor_id),
    primary key (organization_id, id)
);

create table vardaan.merchant_orders (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    merchant_account_id uuid not null,
    sale_id uuid,
    provider_order_id text not null,
    amount_minor bigint not null check (amount_minor > 0),
    currency vardaan.currency_code not null,
    unique (organization_id, merchant_account_id, provider_order_id),
    unique (organization_id, merchant_account_id, id),
    primary key (organization_id, id),
    foreign key (organization_id, merchant_account_id) references vardaan.merchant_accounts (organization_id, id),
    foreign key (organization_id, sale_id) references vardaan.sales (organization_id, id)
);

create table vardaan.merchant_payment_attempts (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    merchant_account_id uuid not null,
    merchant_order_id uuid not null,
    provider_payment_id text not null,
    amount_minor bigint not null check (amount_minor > 0),
    currency vardaan.currency_code not null,
    status text not null,
    unique (organization_id, merchant_account_id, provider_payment_id),
    unique (organization_id, merchant_account_id, id),
    foreign key (organization_id, merchant_account_id, merchant_order_id) references vardaan.merchant_orders (organization_id, merchant_account_id, id),
    primary key (organization_id, id)
);

create table vardaan.refunds (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    merchant_payment_attempt_id uuid not null,
    operation_key text not null,
    amount_minor bigint not null check (amount_minor > 0),
    state text not null,
    unique (organization_id, operation_key),
    primary key (organization_id, id),
    foreign key (organization_id, merchant_payment_attempt_id) references vardaan.merchant_payment_attempts (organization_id, id)
);

create table vardaan.billing_refunds (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    billing_payment_attempt_id uuid not null,
    operation_key text not null,
    amount_minor bigint not null check (amount_minor > 0),
    state text not null,
    unique (organization_id, operation_key),
    primary key (organization_id, id),
    foreign key (organization_id, billing_payment_attempt_id) references vardaan.billing_payment_attempts (organization_id, id)
);

create table vardaan.settlements (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    merchant_account_id uuid not null,
    provider_settlement_id text not null,
    currency vardaan.currency_code not null,
    settled_at timestamptz,
    unique (organization_id, merchant_account_id, provider_settlement_id),
    unique (organization_id, merchant_account_id, id),
    primary key (organization_id, id),
    foreign key (organization_id, merchant_account_id) references vardaan.merchant_accounts (organization_id, id)
);

create table vardaan.settlement_items (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    merchant_account_id uuid not null,
    settlement_id uuid not null,
    payment_attempt_id uuid not null,
    net_minor bigint not null,
    provider_line_id text not null,
    unique (organization_id, settlement_id, provider_line_id),
    foreign key (organization_id, merchant_account_id, settlement_id) references vardaan.settlements (organization_id, merchant_account_id, id),
    foreign key (organization_id, merchant_account_id, payment_attempt_id) references vardaan.merchant_payment_attempts (organization_id, merchant_account_id, id),
    primary key (organization_id, id)
);

create table vardaan.report_definitions (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    name text not null,
    metric_key text not null,
    primary key (organization_id, id)
);

create table vardaan.metric_snapshots (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    branch_id uuid not null,
    report_id uuid not null,
    period_start date not null,
    period_end date not null,
    value numeric,
    currency vardaan.currency_code,
    check (period_end > period_start),
    unique (organization_id, branch_id, report_id, period_start, period_end),
    primary key (organization_id, id),
    foreign key (organization_id, branch_id) references vardaan.branches (organization_id, id),
    foreign key (organization_id, report_id) references vardaan.report_definitions (organization_id, id)
);

create table vardaan.workflows (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    name text not null,
    configuration jsonb not null,
    enabled boolean not null default false,
    primary key (organization_id, id)
);

create table vardaan.workflow_runs (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    workflow_id uuid not null,
    operation_key text not null,
    state text not null,
    unique (organization_id, workflow_id, operation_key),
    primary key (organization_id, id),
    foreign key (organization_id, workflow_id) references vardaan.workflows (organization_id, id)
);

create table vardaan.approvals (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    run_id uuid not null,
    reviewer_membership_id uuid,
    state text not null,
    decided_at timestamptz,
    primary key (organization_id, id),
    foreign key (organization_id, run_id) references vardaan.workflow_runs (organization_id, id),
    foreign key (organization_id, reviewer_membership_id) references vardaan.memberships (organization_id, id)
);

create table vardaan.audit_events (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    actor_membership_id uuid,
    action text not null,
    target_type text not null,
    target_id uuid,
    metadata jsonb not null default '{}',
    primary key (organization_id, id),
    foreign key (organization_id, actor_membership_id) references vardaan.memberships (organization_id, id)
);

create table vardaan.outbox_jobs (
    organization_id uuid not null references vardaan.organizations (id),
    id uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    topic text not null,
    operation_key text not null,
    payload jsonb not null,
    available_at timestamptz not null default now(),
    leased_until timestamptz,
    attempts integer not null default 0 check (attempts >= 0),
    completed_at timestamptz,
    failed_at timestamptz,
    unique (organization_id, topic, operation_key),
    primary key (organization_id, id)
);

-- Retain only verified and normalized event information needed for reconciliation.
create table vardaan.webhook_events (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid references vardaan.organizations (id),
    stream text not null check (stream in ('billing','merchant')),
    environment text not null check (environment in ('sandbox','production')),
    provider_account_id text not null,
    event_key text not null,
    received_at timestamptz not null default now(),
    processed_at timestamptz,
    unique (stream, environment, provider_account_id, event_key)
);

create unique index invoices_one_original_per_sale
    on vardaan.invoices (organization_id, sale_id) where document_kind = 'invoice';
create index memberships_active_identity
    on vardaan.memberships (identity_id, organization_id) where revoked_at is null;
create index sales_branch_created
    on vardaan.sales (organization_id, branch_id, created_at desc, id);
create index expenses_branch_incurred
    on vardaan.expenses (organization_id, branch_id, incurred_on desc, id);
create index stock_movements_variant_created
    on vardaan.stock_movements (organization_id, branch_id, variant_id, created_at desc, id);
create index consent_events_latest
    on vardaan.consent_events (organization_id, customer_id, channel, purpose, created_at desc, id);
create index outbox_jobs_ready
    on vardaan.outbox_jobs (available_at, id) where completed_at is null and failed_at is null;

-- The review draft denies all ordinary access until Phase 02 determines the
-- identity and connection model and Phase 03 adds explicit grants and policies.
alter table vardaan.organizations enable row level security;
alter table vardaan.identities enable row level security;
alter table vardaan.plans enable row level security;
alter table vardaan.plan_versions enable row level security;
alter table vardaan.branches enable row level security;
alter table vardaan.memberships enable row level security;
alter table vardaan.branch_memberships enable row level security;
alter table vardaan.invitations enable row level security;
alter table vardaan.customers enable row level security;
alter table vardaan.leads enable row level security;
alter table vardaan.activities enable row level security;
alter table vardaan.employees enable row level security;
alter table vardaan.attendance enable row level security;
alter table vardaan.leave_requests enable row level security;
alter table vardaan.products enable row level security;
alter table vardaan.product_variants enable row level security;
alter table vardaan.suppliers enable row level security;
alter table vardaan.purchase_orders enable row level security;
alter table vardaan.purchase_order_items enable row level security;
alter table vardaan.sales enable row level security;
alter table vardaan.sale_items enable row level security;
alter table vardaan.stock_balances enable row level security;
alter table vardaan.stock_movements enable row level security;
alter table vardaan.invoices enable row level security;
alter table vardaan.expenses enable row level security;
alter table vardaan.ledger_entries enable row level security;
alter table vardaan.consent_events enable row level security;
alter table vardaan.campaigns enable row level security;
alter table vardaan.campaign_recipients enable row level security;
alter table vardaan.loyalty_entries enable row level security;
alter table vardaan.referrals enable row level security;
alter table vardaan.projects enable row level security;
alter table vardaan.tasks enable row level security;
alter table vardaan.subscriptions enable row level security;
alter table vardaan.entitlements enable row level security;
alter table vardaan.billing_invoices enable row level security;
alter table vardaan.billing_payment_attempts enable row level security;
alter table vardaan.merchant_accounts enable row level security;
alter table vardaan.merchant_orders enable row level security;
alter table vardaan.merchant_payment_attempts enable row level security;
alter table vardaan.refunds enable row level security;
alter table vardaan.billing_refunds enable row level security;
alter table vardaan.settlements enable row level security;
alter table vardaan.settlement_items enable row level security;
alter table vardaan.report_definitions enable row level security;
alter table vardaan.metric_snapshots enable row level security;
alter table vardaan.workflows enable row level security;
alter table vardaan.workflow_runs enable row level security;
alter table vardaan.approvals enable row level security;
alter table vardaan.audit_events enable row level security;
alter table vardaan.outbox_jobs enable row level security;
alter table vardaan.webhook_events enable row level security;

commit;
