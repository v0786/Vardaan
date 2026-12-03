-- Run as the disposable database administrator after schema.sql.
-- The transaction reverses fixtures and the temporary test role.
BEGIN;

CREATE FUNCTION pg_temp.expect_failure(statement text, expected_state text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    BEGIN
        EXECUTE statement;
    EXCEPTION WHEN OTHERS THEN
        IF SQLSTATE = expected_state THEN RETURN; END IF;
        RAISE;
    END;
    RAISE EXCEPTION 'Expected SQLSTATE % for %', expected_state, statement;
END;
$$;

DO $$
DECLARE
    tenant_a uuid;
    tenant_b uuid;
    actor uuid;
    member_a uuid;
    branch_a uuid;
    second_branch_a uuid;
    branch_b uuid;
    contact_b uuid;
    product_a uuid;
    variant_a uuid;
    sale_a uuid;
    item_a uuid;
    plan_id uuid;
    offer_id uuid;
    saas_scope uuid;
    merchant_scope uuid;
    merchant_b uuid;
    subscription_a uuid;
    invoice_a uuid;
    attempt_a uuid;
BEGIN
    INSERT INTO vardaan.organizations (slug, display_name, country_code, time_zone, default_currency)
        VALUES ('test-a', 'Test A', 'IN', 'Asia/Kolkata', 'INR') RETURNING id INTO tenant_a;
    INSERT INTO vardaan.organizations (slug, display_name, country_code, time_zone, default_currency)
        VALUES ('test-b', 'Test B', 'IN', 'Asia/Kolkata', 'INR') RETURNING id INTO tenant_b;
    INSERT INTO vardaan.identities (issuer, subject)
        VALUES ('test', 'actor') RETURNING id INTO actor;
    INSERT INTO vardaan.memberships (organization_id, identity_id, role_code)
        VALUES (tenant_a, actor, 'cashier') RETURNING id INTO member_a;
    INSERT INTO vardaan.branches (organization_id, code, name, time_zone)
        VALUES (tenant_a, 'main', 'Main', 'Asia/Kolkata') RETURNING id INTO branch_a;
    INSERT INTO vardaan.branches (organization_id, code, name, time_zone)
        VALUES (tenant_a, 'second', 'Second', 'Asia/Kolkata') RETURNING id INTO second_branch_a;
    INSERT INTO vardaan.branches (organization_id, code, name, time_zone)
        VALUES (tenant_b, 'main', 'Main', 'Asia/Kolkata') RETURNING id INTO branch_b;
    INSERT INTO vardaan.branch_memberships (organization_id, membership_id, branch_id)
        VALUES (tenant_a, member_a, branch_a);
    INSERT INTO vardaan.contacts (organization_id, display_name)
        VALUES (tenant_b, 'Synthetic customer') RETURNING id INTO contact_b;
    INSERT INTO vardaan.products (organization_id, name)
        VALUES (tenant_a, 'Synthetic product') RETURNING id INTO product_a;
    INSERT INTO vardaan.variants (organization_id, product_id, sku, unit_code)
        VALUES (tenant_a, product_a, 'TEST-01', 'kg') RETURNING id INTO variant_a;
    INSERT INTO vardaan.sales (organization_id, branch_id, posted_by, request_key, currency,
        subtotal_minor, tax_minor, total_minor, sold_at)
        VALUES (tenant_a, branch_a, member_a, 's1', 'INR', 100, 18, 118, CURRENT_TIMESTAMP)
        RETURNING id INTO sale_a;
    INSERT INTO vardaan.sale_items (organization_id, sale_id, branch_id, currency,
        variant_id, item_name, quantity, unit_price_minor, net_minor, tax_minor)
        VALUES (tenant_a, sale_a, branch_a, 'INR', variant_a, 'Test', 0.5, 200, 100, 18)
        RETURNING id INTO item_a;

    PERFORM pg_temp.expect_failure(format(
        'INSERT INTO vardaan.branch_memberships VALUES (%L,%L,%L)',
        tenant_a, member_a, branch_b), '23503');
    PERFORM pg_temp.expect_failure(format(
        'UPDATE vardaan.sales SET contact_id=%L WHERE organization_id=%L AND id=%L',
        contact_b, tenant_a, sale_a), '23503');
    PERFORM pg_temp.expect_failure(format(
        'UPDATE vardaan.sales SET branch_id=%L WHERE organization_id=%L AND id=%L',
        second_branch_a, tenant_a, sale_a), '23503');
    PERFORM pg_temp.expect_failure(format(
        'UPDATE vardaan.sale_items SET currency=%L WHERE organization_id=%L AND id=%L',
        'USD', tenant_a, item_a), '23503');
    PERFORM pg_temp.expect_failure(format(
        'UPDATE vardaan.sale_items SET quantity=0.1234567 WHERE organization_id=%L AND id=%L',
        tenant_a, item_a), '23514');
    PERFORM pg_temp.expect_failure(format(
        'UPDATE vardaan.sales SET total_minor=117 WHERE organization_id=%L AND id=%L',
        tenant_a, sale_a), '23514');
    INSERT INTO vardaan.invoices (organization_id, sale_id, branch_id, currency,
        invoice_number, issued_at, document_kind)
        VALUES (tenant_a, sale_a, branch_a, 'INR', 'TEST-001', CURRENT_TIMESTAMP, 'invoice');
    PERFORM pg_temp.expect_failure(format(
        'INSERT INTO vardaan.invoices (organization_id,sale_id,branch_id,currency,invoice_number,issued_at,document_kind)
         VALUES (%L,%L,%L,%L,%L,CURRENT_TIMESTAMP,%L)',
        tenant_a, sale_a, branch_a, 'INR', 'TEST-002', 'invoice'), '23505');

    INSERT INTO vardaan.plans (code, name) VALUES ('test', 'Test plan') RETURNING id INTO plan_id;
    INSERT INTO vardaan.plan_versions (plan_id, version, price_minor, currency, interval_months)
        VALUES (plan_id, 1, 29900, 'INR', 1) RETURNING id INTO offer_id;
    INSERT INTO vardaan.plan_features (plan_version_id, feature_code) VALUES (offer_id, 'test-feature');
    INSERT INTO vardaan.provider_accounts (provider, environment, account_ref, purpose)
        VALUES ('cashfree', 'sandbox', 'test-saas', 'saas') RETURNING id INTO saas_scope;
    INSERT INTO vardaan.provider_accounts (provider, environment, account_ref, purpose)
        VALUES ('cashfree', 'sandbox', 'test-vendor-b', 'merchant') RETURNING id INTO merchant_scope;
    INSERT INTO vardaan.merchant_accounts (organization_id, provider_account_id, onboarding_status)
        VALUES (tenant_b, merchant_scope, 'pending') RETURNING id INTO merchant_b;
    INSERT INTO vardaan.subscriptions (organization_id, plan_version_id, provider_account_id,
        currency, mandate_status, status)
        VALUES (tenant_a, offer_id, saas_scope, 'INR', 'pending', 'pending')
        RETURNING id INTO subscription_a;
    PERFORM pg_temp.expect_failure(format(
        'INSERT INTO vardaan.merchant_accounts (organization_id,provider_account_id,onboarding_status) VALUES (%L,%L,%L)',
        tenant_a, saas_scope, 'pending'), '23503');
    PERFORM pg_temp.expect_failure(format(
        'INSERT INTO vardaan.merchant_orders (organization_id,merchant_account_id,provider_account_id,branch_id,request_key,currency,amount_minor)
         VALUES (%L,%L,%L,%L,%L,%L,118)',
        tenant_a, merchant_b, merchant_scope, branch_a, 'p1', 'INR'), '23503');

    INSERT INTO vardaan.billing_invoices (organization_id, subscription_id, currency,
        invoice_number, period_start, period_end, amount_minor)
        VALUES (tenant_a, subscription_a, 'INR', 'TEST-001', CURRENT_TIMESTAMP,
            CURRENT_TIMESTAMP + interval '1 month', 29900) RETURNING id INTO invoice_a;
    INSERT INTO vardaan.billing_attempts (organization_id, invoice_id, subscription_id,
        provider_account_id, request_key, currency, amount_minor, status)
        VALUES (tenant_a, invoice_a, subscription_a, saas_scope, 'charge-1', 'INR', 29900, 'pending')
        RETURNING id INTO attempt_a;
    PERFORM pg_temp.expect_failure(format(
        'UPDATE vardaan.billing_attempts SET status=%L WHERE organization_id=%L AND id=%L',
        'paid', tenant_a, attempt_a), '23514');
    PERFORM pg_temp.expect_failure(format(
        'INSERT INTO vardaan.entitlements (organization_id,subscription_id,plan_version_id,feature_code,source,starts_at,ends_at)
         VALUES (%L,%L,%L,%L,%L,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP + interval ''1 day'')',
        tenant_a, subscription_a, offer_id, 'test-feature', 'paid'), '23514');
    PERFORM pg_temp.expect_failure(format(
        'INSERT INTO vardaan.entitlements (organization_id,subscription_id,plan_version_id,billing_attempt_id,feature_code,source,starts_at,ends_at)
         VALUES (%L,%L,%L,%L,%L,%L,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP + interval ''1 day'')',
        tenant_a, subscription_a, offer_id, attempt_a, 'test-feature', 'paid'), '23503');
    UPDATE vardaan.billing_attempts
        SET status = 'paid', provider_payment_id = 'test-paid-1', verified_at = CURRENT_TIMESTAMP
        WHERE organization_id = tenant_a AND id = attempt_a;
    INSERT INTO vardaan.entitlements (organization_id, subscription_id, plan_version_id,
        billing_attempt_id, feature_code, source, starts_at, ends_at)
        VALUES (tenant_a, subscription_a, offer_id, attempt_a, 'test-feature', 'paid',
            CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + interval '1 day');

    INSERT INTO vardaan.webhook_events (provider_account_id, dedupe_key, event_type, body_digest, verified_at)
        VALUES (saas_scope, 'event-1', 'synthetic', decode(repeat('00', 32), 'hex'), CURRENT_TIMESTAMP);
    INSERT INTO vardaan.webhook_events (provider_account_id, dedupe_key, event_type, body_digest, verified_at)
        VALUES (merchant_scope, 'event-1', 'synthetic', decode(repeat('00', 32), 'hex'), CURRENT_TIMESTAMP);
    PERFORM pg_temp.expect_failure(format(
        'INSERT INTO vardaan.webhook_events (provider_account_id,dedupe_key,event_type,body_digest,verified_at)
         VALUES (%L,%L,%L,decode(repeat(''00'',32),''hex''),CURRENT_TIMESTAMP)',
        saas_scope, 'event-1', 'synthetic'), '23505');
END;
$$;

DO $$
BEGIN
    IF EXISTS (
        SELECT FROM pg_class
        WHERE relnamespace = 'vardaan'::regnamespace AND relkind = 'r'
          AND (NOT relrowsecurity OR NOT relforcerowsecurity)
    ) THEN
        RAISE EXCEPTION 'Every design table must force RLS';
    END IF;

    IF EXISTS (
        SELECT FROM pg_constraint fk
        JOIN pg_attribute child_tenant
          ON child_tenant.attrelid = fk.conrelid AND child_tenant.attname = 'organization_id'
        JOIN pg_attribute parent_tenant
          ON parent_tenant.attrelid = fk.confrelid AND parent_tenant.attname = 'organization_id'
        WHERE fk.contype = 'f' AND fk.connamespace = 'vardaan'::regnamespace
          AND NOT EXISTS (
              SELECT FROM generate_subscripts(fk.conkey, 1) AS pair(position)
              WHERE fk.conkey[pair.position] = child_tenant.attnum
                AND fk.confkey[pair.position] = parent_tenant.attnum
          )
    ) THEN
        RAISE EXCEPTION 'Tenant ownership missing from a tenant-to-tenant foreign key';
    END IF;
END;
$$;

CREATE ROLE vardaan_design_check NOLOGIN;
SET LOCAL ROLE vardaan_design_check;
SELECT pg_temp.expect_failure('SELECT * FROM vardaan.organizations', '42501');
RESET ROLE;

-- A deliberate temporary grant must still leave rows inaccessible without a policy.
GRANT USAGE ON SCHEMA vardaan TO vardaan_design_check;
GRANT SELECT, INSERT ON vardaan.organizations TO vardaan_design_check;
SET LOCAL ROLE vardaan_design_check;
DO $$
BEGIN
    IF EXISTS (SELECT FROM vardaan.organizations) THEN
        RAISE EXCEPTION 'RLS exposed organization rows without a policy';
    END IF;
    PERFORM pg_temp.expect_failure(
        'INSERT INTO vardaan.organizations (slug,display_name,country_code,time_zone,default_currency)
         VALUES (''hidden'',''Hidden'',''IN'',''Asia/Kolkata'',''INR'')', '42501');
END;
$$;
RESET ROLE;

ROLLBACK;
