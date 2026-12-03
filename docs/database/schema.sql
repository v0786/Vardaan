-- Phase 01 executable design. Use an empty, disposable PostgreSQL 15+ database.
BEGIN;

CREATE SCHEMA vardaan;
REVOKE ALL ON SCHEMA vardaan FROM PUBLIC;

CREATE DOMAIN vardaan.currency_code AS text CHECK (VALUE ~ '^[A-Z]{3}$');
CREATE DOMAIN vardaan.nonnegative_minor AS bigint CHECK (VALUE >= 0);
CREATE DOMAIN vardaan.units AS numeric CHECK (VALUE BETWEEN -999999999999.999999 AND 999999999999.999999 AND scale(VALUE) <= 6);
CREATE DOMAIN vardaan.provider_environment AS text CHECK (VALUE IN ('sandbox', 'production'));

CREATE TABLE vardaan.organizations (
    id uuid DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE,
    display_name text NOT NULL,
    legal_name text,
    country_code text NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
    time_zone text NOT NULL,
    default_currency vardaan.currency_code NOT NULL,
    archived_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id)
);

CREATE TABLE vardaan.identities (
    id uuid DEFAULT gen_random_uuid(),
    issuer text NOT NULL,
    subject text NOT NULL,
    disabled_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE (issuer, subject)
);

CREATE TABLE vardaan.branches (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    code text NOT NULL,
    name text NOT NULL,
    time_zone text NOT NULL,
    archived_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    UNIQUE (organization_id, code)
);

CREATE TABLE vardaan.memberships (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    identity_id uuid NOT NULL REFERENCES vardaan.identities (id),
    role_code text NOT NULL CHECK (role_code IN ('owner', 'manager', 'cashier', 'accountant', 'staff')),
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    UNIQUE (organization_id, identity_id)
);
CREATE INDEX memberships_identity_idx ON vardaan.memberships (identity_id);

CREATE TABLE vardaan.branch_memberships (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    membership_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, membership_id, branch_id),
    FOREIGN KEY (organization_id, membership_id) REFERENCES vardaan.memberships (organization_id, id),
    FOREIGN KEY (organization_id, branch_id) REFERENCES vardaan.branches (organization_id, id)
);
CREATE INDEX branch_memberships_branch_id_idx ON vardaan.branch_memberships (organization_id, branch_id);

CREATE TABLE vardaan.invitations (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    email text NOT NULL,
    role_code text NOT NULL CHECK (role_code IN ('manager', 'cashier', 'accountant', 'staff')),
    token_digest bytea NOT NULL UNIQUE CHECK (octet_length(token_digest) = 32),
    issued_by uuid NOT NULL,
    expires_at timestamptz NOT NULL,
    accepted_at timestamptz,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, issued_by) REFERENCES vardaan.memberships (organization_id, id),
    CHECK (expires_at > created_at)
);
CREATE INDEX invitations_issued_by_idx ON vardaan.invitations (organization_id, issued_by);

CREATE TABLE vardaan.contacts (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    display_name text NOT NULL,
    email text,
    phone text,
    archived_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id)
);
CREATE INDEX contacts_created_at_idx ON vardaan.contacts (organization_id, created_at DESC);

CREATE TABLE vardaan.leads (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    contact_id uuid,
    owner_membership_id uuid,
    title text NOT NULL,
    stage text NOT NULL CHECK (stage IN ('new', 'qualified', 'won', 'lost')),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, contact_id) REFERENCES vardaan.contacts (organization_id, id),
    FOREIGN KEY (organization_id, owner_membership_id) REFERENCES vardaan.memberships (organization_id, id)
);
CREATE INDEX leads_contact_id_idx ON vardaan.leads (organization_id, contact_id);
CREATE INDEX leads_owner_membership_id_idx ON vardaan.leads (organization_id, owner_membership_id);
CREATE INDEX leads_stage_created_at_idx ON vardaan.leads (organization_id, stage, created_at DESC);

CREATE TABLE vardaan.crm_activities (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    lead_id uuid NOT NULL,
    assigned_membership_id uuid,
    title text NOT NULL,
    due_at timestamptz,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, lead_id) REFERENCES vardaan.leads (organization_id, id),
    FOREIGN KEY (organization_id, assigned_membership_id) REFERENCES vardaan.memberships (organization_id, id)
);
CREATE INDEX crm_activities_lead_id_idx ON vardaan.crm_activities (organization_id, lead_id);
CREATE INDEX crm_activities_assigned_membership_id_due_at_idx ON vardaan.crm_activities (organization_id, assigned_membership_id, due_at);

CREATE TABLE vardaan.departments (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    parent_id uuid,
    name text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, parent_id) REFERENCES vardaan.departments (organization_id, id),
    CHECK (parent_id <> id)
);
CREATE INDEX departments_parent_id_idx ON vardaan.departments (organization_id, parent_id);

CREATE TABLE vardaan.employees (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    employee_number text NOT NULL,
    display_name text NOT NULL,
    branch_id uuid NOT NULL,
    department_id uuid,
    membership_id uuid,
    ended_on date,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    UNIQUE (organization_id, employee_number),
    UNIQUE (organization_id, membership_id),
    FOREIGN KEY (organization_id, branch_id) REFERENCES vardaan.branches (organization_id, id),
    FOREIGN KEY (organization_id, department_id) REFERENCES vardaan.departments (organization_id, id)
);
CREATE INDEX employees_branch_id_idx ON vardaan.employees (organization_id, branch_id);
CREATE INDEX employees_department_id_idx ON vardaan.employees (organization_id, department_id);

CREATE TABLE vardaan.attendance (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    employee_id uuid NOT NULL,
    started_at timestamptz NOT NULL,
    ended_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, employee_id) REFERENCES vardaan.employees (organization_id, id),
    UNIQUE (organization_id, employee_id, started_at),
    CHECK (ended_at > started_at)
);

CREATE TABLE vardaan.leave_requests (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    employee_id uuid NOT NULL,
    approved_by uuid,
    starts_on date NOT NULL,
    ends_on date NOT NULL,
    status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'canceled')),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, employee_id) REFERENCES vardaan.employees (organization_id, id),
    FOREIGN KEY (organization_id, approved_by) REFERENCES vardaan.memberships (organization_id, id),
    CHECK (ends_on >= starts_on),
    CHECK (status <> 'approved' OR approved_by IS NOT NULL)
);
CREATE INDEX leave_requests_employee_id_starts_on_idx ON vardaan.leave_requests (organization_id, employee_id, starts_on);
CREATE INDEX leave_requests_approved_by_idx ON vardaan.leave_requests (organization_id, approved_by);

CREATE TABLE vardaan.products (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    name text NOT NULL,
    archived_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id)
);

CREATE TABLE vardaan.variants (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    product_id uuid NOT NULL,
    sku text NOT NULL,
    unit_code text NOT NULL,
    archived_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, product_id) REFERENCES vardaan.products (organization_id, id),
    UNIQUE (organization_id, sku)
);
CREATE INDEX variants_product_id_idx ON vardaan.variants (organization_id, product_id);

CREATE TABLE vardaan.suppliers (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    name text NOT NULL,
    email text,
    archived_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id)
);

CREATE TABLE vardaan.purchase_orders (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    supplier_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    order_number text NOT NULL,
    currency vardaan.currency_code NOT NULL,
    status text NOT NULL CHECK (status IN ('draft', 'ordered', 'received', 'canceled')),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, supplier_id) REFERENCES vardaan.suppliers (organization_id, id),
    FOREIGN KEY (organization_id, branch_id) REFERENCES vardaan.branches (organization_id, id),
    UNIQUE (organization_id, branch_id, order_number),
    UNIQUE (organization_id, id, currency)
);
CREATE INDEX purchase_orders_supplier_id_idx ON vardaan.purchase_orders (organization_id, supplier_id);

CREATE TABLE vardaan.purchase_items (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    purchase_order_id uuid NOT NULL,
    variant_id uuid NOT NULL,
    currency vardaan.currency_code NOT NULL,
    quantity vardaan.units NOT NULL CHECK (quantity > 0),
    unit_cost_minor vardaan.nonnegative_minor NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, purchase_order_id, currency) REFERENCES vardaan.purchase_orders (organization_id, id, currency),
    FOREIGN KEY (organization_id, variant_id) REFERENCES vardaan.variants (organization_id, id)
);
CREATE INDEX purchase_items_purchase_order_id_currency_idx ON vardaan.purchase_items (organization_id, purchase_order_id, currency);
CREATE INDEX purchase_items_variant_id_idx ON vardaan.purchase_items (organization_id, variant_id);

CREATE TABLE vardaan.sales (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    branch_id uuid NOT NULL,
    contact_id uuid,
    posted_by uuid NOT NULL,
    reverses_sale_id uuid,
    request_key text NOT NULL,
    currency vardaan.currency_code NOT NULL,
    subtotal_minor vardaan.nonnegative_minor NOT NULL,
    tax_minor vardaan.nonnegative_minor NOT NULL,
    total_minor vardaan.nonnegative_minor NOT NULL,
    sold_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, posted_by, branch_id) REFERENCES vardaan.branch_memberships (organization_id, membership_id, branch_id),
    FOREIGN KEY (organization_id, contact_id) REFERENCES vardaan.contacts (organization_id, id),
    UNIQUE (organization_id, request_key),
    UNIQUE (organization_id, id, branch_id, currency),
    FOREIGN KEY (organization_id, reverses_sale_id, branch_id, currency) REFERENCES vardaan.sales (organization_id, id, branch_id, currency),
    CHECK (reverses_sale_id <> id),
    CHECK (total_minor = subtotal_minor + tax_minor)
);
CREATE INDEX sales_branch_id_sold_at_idx ON vardaan.sales (organization_id, branch_id, sold_at DESC);
CREATE INDEX sales_contact_id_idx ON vardaan.sales (organization_id, contact_id);
CREATE INDEX sales_posted_by_branch_id_idx ON vardaan.sales (organization_id, posted_by, branch_id);
CREATE INDEX sales_reverses_sale_id_branch_id_currency_idx ON vardaan.sales (organization_id, reverses_sale_id, branch_id, currency);

CREATE TABLE vardaan.sale_items (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    sale_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    currency vardaan.currency_code NOT NULL,
    variant_id uuid NOT NULL,
    item_name text NOT NULL,
    quantity vardaan.units NOT NULL CHECK (quantity > 0),
    unit_price_minor vardaan.nonnegative_minor NOT NULL,
    net_minor vardaan.nonnegative_minor NOT NULL,
    tax_minor vardaan.nonnegative_minor NOT NULL,
    cost_minor vardaan.nonnegative_minor,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, sale_id, branch_id, currency) REFERENCES vardaan.sales (organization_id, id, branch_id, currency),
    FOREIGN KEY (organization_id, variant_id) REFERENCES vardaan.variants (organization_id, id),
    UNIQUE (organization_id, id, branch_id, variant_id)
);
CREATE INDEX sale_items_sale_id_branch_id_currency_idx ON vardaan.sale_items (organization_id, sale_id, branch_id, currency);
CREATE INDEX sale_items_variant_id_idx ON vardaan.sale_items (organization_id, variant_id);

CREATE TABLE vardaan.invoices (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    sale_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    currency vardaan.currency_code NOT NULL,
    invoice_number text NOT NULL,
    issued_at timestamptz NOT NULL,
    document_kind text NOT NULL CHECK (document_kind IN ('invoice', 'credit_note')),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, sale_id, branch_id, currency) REFERENCES vardaan.sales (organization_id, id, branch_id, currency),
    UNIQUE (organization_id, sale_id),
    UNIQUE (organization_id, branch_id, invoice_number)
);

CREATE TABLE vardaan.sale_tenders (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    sale_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    currency vardaan.currency_code NOT NULL,
    method text NOT NULL CHECK (method IN ('cash', 'card', 'upi', 'bank', 'other')),
    amount_minor vardaan.nonnegative_minor NOT NULL CHECK (amount_minor > 0),
    request_key text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, sale_id, branch_id, currency) REFERENCES vardaan.sales (organization_id, id, branch_id, currency),
    UNIQUE (organization_id, request_key)
);
CREATE INDEX sale_tenders_sale_id_branch_id_currency_idx ON vardaan.sale_tenders (organization_id, sale_id, branch_id, currency);

CREATE TABLE vardaan.stock_movements (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    branch_id uuid NOT NULL,
    variant_id uuid NOT NULL,
    sale_item_id uuid,
    request_key text NOT NULL,
    quantity_delta vardaan.units NOT NULL CHECK (quantity_delta <> 0),
    reason text NOT NULL CHECK (reason IN ('receipt', 'sale', 'return', 'adjustment', 'transfer')),
    occurred_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, branch_id) REFERENCES vardaan.branches (organization_id, id),
    FOREIGN KEY (organization_id, variant_id) REFERENCES vardaan.variants (organization_id, id),
    FOREIGN KEY (organization_id, sale_item_id, branch_id, variant_id) REFERENCES vardaan.sale_items (organization_id, id, branch_id, variant_id),
    UNIQUE (organization_id, request_key)
);
CREATE INDEX stock_movements_branch_id_variant_id_occurred_at_idx ON vardaan.stock_movements (organization_id, branch_id, variant_id, occurred_at DESC);
CREATE INDEX stock_movements_variant_id_idx ON vardaan.stock_movements (organization_id, variant_id);
CREATE INDEX stock_movements_sale_item_id_branch_id_variant_id_idx ON vardaan.stock_movements (organization_id, sale_item_id, branch_id, variant_id);

CREATE TABLE vardaan.stock_balances (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    branch_id uuid NOT NULL,
    variant_id uuid NOT NULL,
    on_hand vardaan.units NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, branch_id, variant_id),
    FOREIGN KEY (organization_id, branch_id) REFERENCES vardaan.branches (organization_id, id),
    FOREIGN KEY (organization_id, variant_id) REFERENCES vardaan.variants (organization_id, id)
);
CREATE INDEX stock_balances_variant_id_idx ON vardaan.stock_balances (organization_id, variant_id);

CREATE TABLE vardaan.expenses (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    branch_id uuid NOT NULL,
    recorded_by uuid NOT NULL,
    description text NOT NULL,
    currency vardaan.currency_code NOT NULL,
    amount_minor vardaan.nonnegative_minor NOT NULL CHECK (amount_minor > 0),
    spent_on date NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, branch_id) REFERENCES vardaan.branches (organization_id, id),
    FOREIGN KEY (organization_id, recorded_by) REFERENCES vardaan.memberships (organization_id, id),
    UNIQUE (organization_id, id, branch_id, currency)
);
CREATE INDEX expenses_branch_id_spent_on_idx ON vardaan.expenses (organization_id, branch_id, spent_on DESC);
CREATE INDEX expenses_recorded_by_idx ON vardaan.expenses (organization_id, recorded_by);

CREATE TABLE vardaan.ledger_entries (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    branch_id uuid NOT NULL,
    sale_id uuid,
    expense_id uuid,
    reverses_entry_id uuid,
    request_key text NOT NULL,
    currency vardaan.currency_code NOT NULL,
    amount_minor bigint NOT NULL CHECK (amount_minor <> 0),
    posted_at timestamptz NOT NULL,
    memo text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, branch_id) REFERENCES vardaan.branches (organization_id, id),
    FOREIGN KEY (organization_id, sale_id, branch_id, currency) REFERENCES vardaan.sales (organization_id, id, branch_id, currency),
    FOREIGN KEY (organization_id, expense_id, branch_id, currency) REFERENCES vardaan.expenses (organization_id, id, branch_id, currency),
    UNIQUE (organization_id, id, branch_id, currency),
    FOREIGN KEY (organization_id, reverses_entry_id, branch_id, currency) REFERENCES vardaan.ledger_entries (organization_id, id, branch_id, currency),
    UNIQUE (organization_id, request_key),
    CHECK (num_nonnulls(sale_id, expense_id, reverses_entry_id) <= 1),
    CHECK (reverses_entry_id <> id)
);
CREATE INDEX ledger_entries_branch_id_posted_at_idx ON vardaan.ledger_entries (organization_id, branch_id, posted_at DESC);
CREATE INDEX ledger_entries_sale_id_branch_id_currency_idx ON vardaan.ledger_entries (organization_id, sale_id, branch_id, currency);
CREATE INDEX ledger_entries_expense_id_branch_id_currency_idx ON vardaan.ledger_entries (organization_id, expense_id, branch_id, currency);
CREATE INDEX ledger_entries_reverses_entry_id_branch_id_currency_idx ON vardaan.ledger_entries (organization_id, reverses_entry_id, branch_id, currency);

CREATE TABLE vardaan.consent_events (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    contact_id uuid NOT NULL,
    channel text NOT NULL CHECK (channel IN ('email', 'sms', 'whatsapp')),
    purpose text NOT NULL,
    granted boolean NOT NULL,
    policy_version text NOT NULL,
    evidence_ref text NOT NULL,
    occurred_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, contact_id) REFERENCES vardaan.contacts (organization_id, id)
);
CREATE INDEX consent_events_contact_id_channel_purpose_occurred_at_idx ON vardaan.consent_events (organization_id, contact_id, channel, purpose, occurred_at DESC);

CREATE TABLE vardaan.campaigns (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    name text NOT NULL,
    channel text NOT NULL CHECK (channel IN ('email', 'sms', 'whatsapp')),
    purpose text NOT NULL,
    status text NOT NULL CHECK (status IN ('draft', 'scheduled', 'sent', 'canceled')),
    scheduled_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id)
);
CREATE INDEX campaigns_status_scheduled_at_idx ON vardaan.campaigns (organization_id, status, scheduled_at);

CREATE TABLE vardaan.campaign_recipients (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    campaign_id uuid NOT NULL,
    contact_id uuid NOT NULL,
    sent_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, campaign_id, contact_id),
    FOREIGN KEY (organization_id, campaign_id) REFERENCES vardaan.campaigns (organization_id, id),
    FOREIGN KEY (organization_id, contact_id) REFERENCES vardaan.contacts (organization_id, id)
);
CREATE INDEX campaign_recipients_contact_id_idx ON vardaan.campaign_recipients (organization_id, contact_id);

CREATE TABLE vardaan.loyalty_entries (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    contact_id uuid NOT NULL,
    referred_contact_id uuid,
    request_key text NOT NULL,
    delta integer NOT NULL CHECK (delta <> 0),
    reason text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, contact_id) REFERENCES vardaan.contacts (organization_id, id),
    FOREIGN KEY (organization_id, referred_contact_id) REFERENCES vardaan.contacts (organization_id, id),
    UNIQUE (organization_id, request_key),
    CHECK (referred_contact_id <> contact_id)
);
CREATE INDEX loyalty_entries_contact_id_created_at_idx ON vardaan.loyalty_entries (organization_id, contact_id, created_at DESC);
CREATE INDEX loyalty_entries_referred_contact_id_idx ON vardaan.loyalty_entries (organization_id, referred_contact_id);

CREATE TABLE vardaan.projects (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    branch_id uuid,
    name text NOT NULL,
    archived_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, branch_id) REFERENCES vardaan.branches (organization_id, id)
);
CREATE INDEX projects_branch_id_idx ON vardaan.projects (organization_id, branch_id);

CREATE TABLE vardaan.project_tasks (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL,
    assigned_membership_id uuid,
    title text NOT NULL,
    status text NOT NULL CHECK (status IN ('todo', 'doing', 'done', 'canceled')),
    due_on date,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, project_id) REFERENCES vardaan.projects (organization_id, id),
    FOREIGN KEY (organization_id, assigned_membership_id) REFERENCES vardaan.memberships (organization_id, id)
);
CREATE INDEX project_tasks_project_id_idx ON vardaan.project_tasks (organization_id, project_id);
CREATE INDEX project_tasks_assigned_membership_id_due_on_idx ON vardaan.project_tasks (organization_id, assigned_membership_id, due_on);

CREATE TABLE vardaan.plans (
    id uuid DEFAULT gen_random_uuid(),
    code text NOT NULL UNIQUE,
    name text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id)
);

CREATE TABLE vardaan.plan_versions (
    id uuid DEFAULT gen_random_uuid(),
    plan_id uuid NOT NULL REFERENCES vardaan.plans (id),
    version integer NOT NULL CHECK (version > 0),
    price_minor vardaan.nonnegative_minor NOT NULL,
    currency vardaan.currency_code NOT NULL,
    interval_months integer NOT NULL CHECK (interval_months > 0),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE (plan_id, version, currency, interval_months),
    UNIQUE (id, currency)
);

CREATE TABLE vardaan.plan_features (
    plan_version_id uuid NOT NULL REFERENCES vardaan.plan_versions (id),
    feature_code text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (plan_version_id, feature_code)
);

CREATE TABLE vardaan.provider_accounts (
    id uuid DEFAULT gen_random_uuid(),
    provider text NOT NULL,
    environment vardaan.provider_environment NOT NULL,
    account_ref text NOT NULL,
    purpose text NOT NULL CHECK (purpose IN ('saas', 'merchant')),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE (provider, environment, account_ref, purpose),
    UNIQUE (id, purpose)
);

CREATE TABLE vardaan.subscriptions (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    plan_version_id uuid NOT NULL,
    provider_account_id uuid,
    account_purpose text GENERATED ALWAYS AS ('saas'::text) STORED,
    provider_subscription_id text,
    currency vardaan.currency_code NOT NULL,
    mandate_status text NOT NULL CHECK (mandate_status IN ('none', 'pending', 'authorized', 'revoked')),
    status text NOT NULL CHECK (status IN ('trialing', 'pending', 'active', 'past_due', 'canceled', 'expired')),
    period_start timestamptz,
    period_end timestamptz,
    cancel_at_period_end boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (plan_version_id, currency) REFERENCES vardaan.plan_versions (id, currency),
    FOREIGN KEY (provider_account_id, account_purpose) REFERENCES vardaan.provider_accounts (id, purpose),
    UNIQUE (provider_account_id, provider_subscription_id),
    UNIQUE (organization_id, id, currency),
    UNIQUE (organization_id, id, plan_version_id),
    UNIQUE (organization_id, id, provider_account_id, currency),
    CHECK (provider_subscription_id IS NULL OR provider_account_id IS NOT NULL),
    CHECK ((period_start IS NULL) = (period_end IS NULL)),
    CHECK (period_end > period_start)
);
CREATE INDEX subscriptions_plan_idx ON vardaan.subscriptions (plan_version_id, currency);

CREATE TABLE vardaan.billing_invoices (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    subscription_id uuid NOT NULL,
    currency vardaan.currency_code NOT NULL,
    invoice_number text NOT NULL,
    period_start timestamptz NOT NULL,
    period_end timestamptz NOT NULL,
    amount_minor vardaan.nonnegative_minor NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, subscription_id, currency) REFERENCES vardaan.subscriptions (organization_id, id, currency),
    UNIQUE (organization_id, invoice_number),
    UNIQUE (organization_id, subscription_id, period_start),
    UNIQUE (organization_id, id, subscription_id, currency),
    CHECK (period_end > period_start)
);

CREATE TABLE vardaan.billing_attempts (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    invoice_id uuid NOT NULL,
    subscription_id uuid NOT NULL,
    provider_account_id uuid NOT NULL,
    provider_payment_id text,
    request_key text NOT NULL,
    currency vardaan.currency_code NOT NULL,
    amount_minor vardaan.nonnegative_minor NOT NULL CHECK (amount_minor > 0),
    status text NOT NULL CHECK (status IN ('pending', 'failed', 'paid')),
    verified_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, invoice_id, subscription_id, currency) REFERENCES vardaan.billing_invoices (organization_id, id, subscription_id, currency),
    FOREIGN KEY (organization_id, subscription_id, provider_account_id, currency) REFERENCES vardaan.subscriptions (organization_id, id, provider_account_id, currency),
    UNIQUE (organization_id, request_key),
    UNIQUE (organization_id, id, subscription_id, status),
    UNIQUE (organization_id, id, provider_account_id, currency),
    UNIQUE (provider_account_id, provider_payment_id),
    CHECK (status <> 'paid' OR (verified_at IS NOT NULL AND provider_payment_id IS NOT NULL))
);
CREATE INDEX billing_attempts_invoice_id_subscription_id_currency_idx ON vardaan.billing_attempts (organization_id, invoice_id, subscription_id, currency);
CREATE INDEX billing_attempts_subscription_id_provider_account_id_currency_idx ON vardaan.billing_attempts (organization_id, subscription_id, provider_account_id, currency);

CREATE TABLE vardaan.billing_refunds (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    billing_attempt_id uuid NOT NULL,
    provider_account_id uuid NOT NULL,
    provider_refund_id text,
    request_key text NOT NULL,
    currency vardaan.currency_code NOT NULL,
    amount_minor vardaan.nonnegative_minor NOT NULL CHECK (amount_minor > 0),
    reason text NOT NULL,
    status text NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed')),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, billing_attempt_id, provider_account_id, currency) REFERENCES vardaan.billing_attempts (organization_id, id, provider_account_id, currency),
    UNIQUE (organization_id, request_key),
    UNIQUE (provider_account_id, provider_refund_id)
);
CREATE INDEX billing_refunds_billing_attempt_id_provider_account_id_currency_idx ON vardaan.billing_refunds (organization_id, billing_attempt_id, provider_account_id, currency);

CREATE TABLE vardaan.entitlements (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    subscription_id uuid NOT NULL,
    billing_attempt_id uuid,
    required_attempt_status text GENERATED ALWAYS AS ('paid'::text) STORED,
    plan_version_id uuid NOT NULL,
    feature_code text NOT NULL,
    source text NOT NULL CHECK (source IN ('paid', 'trial')),
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, subscription_id, plan_version_id) REFERENCES vardaan.subscriptions (organization_id, id, plan_version_id),
    FOREIGN KEY (organization_id, billing_attempt_id, subscription_id, required_attempt_status)
        REFERENCES vardaan.billing_attempts (organization_id, id, subscription_id, status),
    FOREIGN KEY (plan_version_id, feature_code) REFERENCES vardaan.plan_features (plan_version_id, feature_code),
    UNIQUE (organization_id, subscription_id, feature_code, starts_at),
    CHECK ((source = 'paid') = (billing_attempt_id IS NOT NULL)),
    CHECK (ends_at > starts_at)
);
CREATE INDEX entitlements_feature_code_ends_at_idx ON vardaan.entitlements (organization_id, feature_code, ends_at);
CREATE INDEX entitlements_billing_attempt_idx ON vardaan.entitlements (organization_id, billing_attempt_id, subscription_id, required_attempt_status);
CREATE INDEX entitlements_plan_feature_idx ON vardaan.entitlements (plan_version_id, feature_code);

CREATE TABLE vardaan.merchant_accounts (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    provider_account_id uuid NOT NULL UNIQUE,
    account_purpose text GENERATED ALWAYS AS ('merchant'::text) STORED,
    onboarding_status text NOT NULL CHECK (onboarding_status IN ('pending', 'approved', 'rejected', 'suspended')),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (provider_account_id, account_purpose) REFERENCES vardaan.provider_accounts (id, purpose),
    UNIQUE (organization_id, id, provider_account_id)
);

CREATE TABLE vardaan.merchant_orders (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    merchant_account_id uuid NOT NULL,
    provider_account_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    sale_id uuid,
    provider_order_id text,
    request_key text NOT NULL,
    currency vardaan.currency_code NOT NULL,
    amount_minor vardaan.nonnegative_minor NOT NULL CHECK (amount_minor > 0),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, merchant_account_id, provider_account_id) REFERENCES vardaan.merchant_accounts (organization_id, id, provider_account_id),
    FOREIGN KEY (organization_id, branch_id) REFERENCES vardaan.branches (organization_id, id),
    FOREIGN KEY (organization_id, sale_id, branch_id, currency) REFERENCES vardaan.sales (organization_id, id, branch_id, currency),
    UNIQUE (organization_id, request_key),
    UNIQUE (organization_id, id, provider_account_id, currency),
    UNIQUE (provider_account_id, provider_order_id)
);
CREATE INDEX merchant_orders_merchant_account_id_provider_account_id_idx ON vardaan.merchant_orders (organization_id, merchant_account_id, provider_account_id);
CREATE INDEX merchant_orders_branch_id_created_at_idx ON vardaan.merchant_orders (organization_id, branch_id, created_at DESC);
CREATE INDEX merchant_orders_sale_id_branch_id_currency_idx ON vardaan.merchant_orders (organization_id, sale_id, branch_id, currency);

CREATE TABLE vardaan.merchant_attempts (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    order_id uuid NOT NULL,
    provider_account_id uuid NOT NULL,
    provider_payment_id text,
    request_key text NOT NULL,
    currency vardaan.currency_code NOT NULL,
    amount_minor vardaan.nonnegative_minor NOT NULL CHECK (amount_minor > 0),
    status text NOT NULL CHECK (status IN ('pending', 'failed', 'paid')),
    verified_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, order_id, provider_account_id, currency) REFERENCES vardaan.merchant_orders (organization_id, id, provider_account_id, currency),
    UNIQUE (organization_id, request_key),
    UNIQUE (organization_id, id, provider_account_id, currency),
    UNIQUE (provider_account_id, provider_payment_id),
    CHECK (status <> 'paid' OR (verified_at IS NOT NULL AND provider_payment_id IS NOT NULL))
);
CREATE INDEX merchant_attempts_order_id_provider_account_id_currency_idx ON vardaan.merchant_attempts (organization_id, order_id, provider_account_id, currency);

CREATE TABLE vardaan.merchant_refunds (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    attempt_id uuid NOT NULL,
    provider_account_id uuid NOT NULL,
    provider_refund_id text,
    request_key text NOT NULL,
    currency vardaan.currency_code NOT NULL,
    amount_minor vardaan.nonnegative_minor NOT NULL CHECK (amount_minor > 0),
    reason text NOT NULL,
    status text NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed')),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, attempt_id, provider_account_id, currency) REFERENCES vardaan.merchant_attempts (organization_id, id, provider_account_id, currency),
    UNIQUE (organization_id, request_key),
    UNIQUE (organization_id, id, provider_account_id, currency),
    UNIQUE (provider_account_id, provider_refund_id)
);
CREATE INDEX merchant_refunds_attempt_id_provider_account_id_currency_idx ON vardaan.merchant_refunds (organization_id, attempt_id, provider_account_id, currency);

CREATE TABLE vardaan.merchant_disputes (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    attempt_id uuid NOT NULL,
    provider_account_id uuid NOT NULL,
    provider_dispute_id text NOT NULL,
    currency vardaan.currency_code NOT NULL,
    amount_minor vardaan.nonnegative_minor NOT NULL CHECK (amount_minor > 0),
    reported_at timestamptz NOT NULL,
    resolved_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, attempt_id, provider_account_id, currency) REFERENCES vardaan.merchant_attempts (organization_id, id, provider_account_id, currency),
    UNIQUE (provider_account_id, provider_dispute_id),
    CHECK (resolved_at >= reported_at)
);
CREATE INDEX merchant_disputes_attempt_id_provider_account_id_currency_idx ON vardaan.merchant_disputes (organization_id, attempt_id, provider_account_id, currency);

CREATE TABLE vardaan.settlements (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    merchant_account_id uuid NOT NULL,
    provider_account_id uuid NOT NULL,
    provider_settlement_id text NOT NULL,
    currency vardaan.currency_code NOT NULL,
    net_minor bigint NOT NULL,
    settled_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, merchant_account_id, provider_account_id) REFERENCES vardaan.merchant_accounts (organization_id, id, provider_account_id),
    UNIQUE (organization_id, id, provider_account_id, currency),
    UNIQUE (provider_account_id, provider_settlement_id)
);
CREATE INDEX settlements_merchant_account_id_provider_account_id_settled_at_idx ON vardaan.settlements (organization_id, merchant_account_id, provider_account_id, settled_at DESC);

CREATE TABLE vardaan.settlement_items (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    settlement_id uuid NOT NULL,
    provider_account_id uuid NOT NULL,
    provider_line_ref text NOT NULL,
    attempt_id uuid,
    refund_id uuid,
    currency vardaan.currency_code NOT NULL,
    net_minor bigint NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, settlement_id, provider_account_id, currency) REFERENCES vardaan.settlements (organization_id, id, provider_account_id, currency),
    FOREIGN KEY (organization_id, attempt_id, provider_account_id, currency) REFERENCES vardaan.merchant_attempts (organization_id, id, provider_account_id, currency),
    FOREIGN KEY (organization_id, refund_id, provider_account_id, currency) REFERENCES vardaan.merchant_refunds (organization_id, id, provider_account_id, currency),
    UNIQUE (organization_id, settlement_id, provider_line_ref),
    CHECK (num_nonnulls(attempt_id, refund_id) <= 1)
);
CREATE INDEX settlement_items_attempt_id_provider_account_id_currency_idx ON vardaan.settlement_items (organization_id, attempt_id, provider_account_id, currency);
CREATE INDEX settlement_items_refund_id_provider_account_id_currency_idx ON vardaan.settlement_items (organization_id, refund_id, provider_account_id, currency);

CREATE TABLE vardaan.webhook_events (
    id uuid DEFAULT gen_random_uuid(),
    provider_account_id uuid NOT NULL REFERENCES vardaan.provider_accounts (id),
    dedupe_key text NOT NULL,
    event_type text NOT NULL,
    body_digest bytea NOT NULL CHECK (octet_length(body_digest) = 32),
    verified_at timestamptz NOT NULL,
    processed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE (provider_account_id, dedupe_key)
);
CREATE INDEX webhook_events_pending_idx ON vardaan.webhook_events (created_at);

CREATE TABLE vardaan.daily_metrics (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    branch_id uuid NOT NULL,
    business_date date NOT NULL,
    currency vardaan.currency_code NOT NULL,
    definition_version integer NOT NULL CHECK (definition_version > 0),
    revenue_minor bigint NOT NULL,
    gross_margin_minor bigint,
    customers_seen bigint NOT NULL CHECK (customers_seen >= 0),
    repeat_customers bigint NOT NULL CHECK (repeat_customers BETWEEN 0 AND customers_seen),
    low_stock_skus bigint NOT NULL CHECK (low_stock_skus >= 0),
    computed_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, branch_id, business_date, currency, definition_version),
    FOREIGN KEY (organization_id, branch_id) REFERENCES vardaan.branches (organization_id, id)
);

CREATE TABLE vardaan.saved_reports (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    owner_membership_id uuid NOT NULL,
    name text NOT NULL,
    report_type text NOT NULL,
    filters jsonb NOT NULL CHECK (jsonb_typeof(filters) = 'object'),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, owner_membership_id) REFERENCES vardaan.memberships (organization_id, id)
);
CREATE INDEX saved_reports_owner_membership_id_idx ON vardaan.saved_reports (organization_id, owner_membership_id);

CREATE TABLE vardaan.workflow_versions (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    workflow_key text NOT NULL,
    version integer NOT NULL CHECK (version > 0),
    definition jsonb NOT NULL CHECK (jsonb_typeof(definition) = 'object'),
    enabled boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    UNIQUE (organization_id, workflow_key, version)
);

CREATE TABLE vardaan.workflow_runs (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    workflow_version_id uuid NOT NULL,
    trigger_key text NOT NULL,
    status text NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'canceled')),
    ended_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, workflow_version_id) REFERENCES vardaan.workflow_versions (organization_id, id),
    UNIQUE (organization_id, workflow_version_id, trigger_key)
);
CREATE INDEX workflow_runs_status_created_at_idx ON vardaan.workflow_runs (organization_id, status, created_at);

CREATE TABLE vardaan.workflow_approvals (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    run_id uuid NOT NULL,
    approver_membership_id uuid NOT NULL,
    decision text CHECK (decision IN ('approved', 'rejected')),
    decided_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, run_id) REFERENCES vardaan.workflow_runs (organization_id, id),
    FOREIGN KEY (organization_id, approver_membership_id) REFERENCES vardaan.memberships (organization_id, id),
    UNIQUE (organization_id, run_id, approver_membership_id),
    CHECK ((decision IS NULL) = (decided_at IS NULL))
);
CREATE INDEX workflow_approvals_approver_membership_id_idx ON vardaan.workflow_approvals (organization_id, approver_membership_id);

CREATE TABLE vardaan.outbox_jobs (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    job_type text NOT NULL,
    request_key text NOT NULL,
    payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    state text NOT NULL CHECK (state IN ('queued', 'running', 'done', 'dead')),
    run_after timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    lease_token uuid,
    lease_until timestamptz,
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    UNIQUE (organization_id, job_type, request_key),
    CHECK ((state = 'running') = (lease_token IS NOT NULL AND lease_until IS NOT NULL)),
    CHECK ((lease_token IS NULL) = (lease_until IS NULL))
);
CREATE INDEX outbox_jobs_queue_idx ON vardaan.outbox_jobs (state, run_after, id);
CREATE INDEX outbox_jobs_lease_idx ON vardaan.outbox_jobs (state, lease_until);

CREATE TABLE vardaan.audit_events (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    actor_membership_id uuid,
    service_actor text,
    action text NOT NULL,
    resource_type text NOT NULL,
    resource_key text NOT NULL,
    request_id uuid NOT NULL,
    details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
    occurred_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, actor_membership_id) REFERENCES vardaan.memberships (organization_id, id),
    CHECK (num_nonnulls(actor_membership_id, service_actor) = 1)
);
CREATE INDEX audit_events_occurred_at_idx ON vardaan.audit_events (organization_id, occurred_at DESC);
CREATE INDEX audit_events_actor_membership_id_idx ON vardaan.audit_events (organization_id, actor_membership_id);
CREATE INDEX audit_events_request_id_idx ON vardaan.audit_events (organization_id, request_id);

CREATE TABLE vardaan.tenant_retention_holds (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    id uuid DEFAULT gen_random_uuid(),
    scope text NOT NULL,
    case_ref text NOT NULL,
    released_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, id),
    UNIQUE (organization_id, case_ref, scope)
);

REVOKE ALL ON ALL TABLES IN SCHEMA vardaan FROM PUBLIC;

ALTER TABLE vardaan.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.organizations FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.identities FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.branches FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.memberships FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.branch_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.branch_memberships FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.invitations FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.contacts FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.leads FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.crm_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.crm_activities FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.departments FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.employees FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.attendance FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.leave_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.products FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.variants FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.suppliers FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.purchase_orders FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.purchase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.purchase_items FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.sales FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.sale_items FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.invoices FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.sale_tenders ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.sale_tenders FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.stock_movements FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.stock_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.stock_balances FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.expenses FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.ledger_entries FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.consent_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.consent_events FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.campaigns FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.campaign_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.campaign_recipients FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.loyalty_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.loyalty_entries FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.projects FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.project_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.project_tasks FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.plans FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.plan_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.plan_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.plan_features ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.plan_features FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.provider_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.provider_accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.billing_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.billing_invoices FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.billing_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.billing_attempts FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.billing_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.billing_refunds FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.entitlements FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.merchant_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.merchant_accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.merchant_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.merchant_orders FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.merchant_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.merchant_attempts FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.merchant_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.merchant_refunds FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.merchant_disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.merchant_disputes FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.settlements FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.settlement_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.settlement_items FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.webhook_events FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.daily_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.daily_metrics FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.saved_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.saved_reports FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.workflow_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.workflow_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.workflow_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.workflow_runs FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.workflow_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.workflow_approvals FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.outbox_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.outbox_jobs FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.audit_events FORCE ROW LEVEL SECURITY;
ALTER TABLE vardaan.tenant_retention_holds ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.tenant_retention_holds FORCE ROW LEVEL SECURITY;

COMMIT;
