BEGIN;

CREATE FUNCTION pg_temp.expect_billing_error(statement text, expected_state text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
    BEGIN
        EXECUTE statement;
    EXCEPTION WHEN OTHERS THEN
        IF SQLSTATE <> expected_state THEN RAISE; END IF;
        RETURN;
    END;
    RAISE EXCEPTION 'Expected SQLSTATE %', expected_state;
END;
$$;

INSERT INTO vardaan.organizations (id, slug, display_name, country_code, time_zone, default_currency)
VALUES ('81000000-0000-0000-0000-000000000001', 'billing-fixture-a', 'Billing Fixture A', 'IN', 'Asia/Kolkata', 'INR'),
       ('81000000-0000-0000-0000-000000000002', 'billing-fixture-b', 'Billing Fixture B', 'IN', 'Asia/Kolkata', 'INR');
INSERT INTO vardaan.identities (id, issuer, subject)
VALUES ('82000000-0000-0000-0000-000000000001', 'billing-fixture', 'owner-a'),
       ('82000000-0000-0000-0000-000000000002', 'billing-fixture', 'cashier-a'),
       ('82000000-0000-0000-0000-000000000003', 'billing-fixture', 'owner-b');
INSERT INTO vardaan.memberships (organization_id, identity_id, role_code)
VALUES ('81000000-0000-0000-0000-000000000001', '82000000-0000-0000-0000-000000000001', 'owner'),
       ('81000000-0000-0000-0000-000000000001', '82000000-0000-0000-0000-000000000002', 'cashier'),
       ('81000000-0000-0000-0000-000000000002', '82000000-0000-0000-0000-000000000003', 'owner');
INSERT INTO vardaan.plans (id, code, name)
VALUES ('83000000-0000-0000-0000-000000000001', 'billing-fixture-plan', 'Billing Fixture Plan');
INSERT INTO vardaan.plan_versions (id, plan_id, version, price_minor, currency, interval_months)
VALUES ('84000000-0000-0000-0000-000000000001', '83000000-0000-0000-0000-000000000001', 1, 29900, 'INR', 1),
       ('84000000-0000-0000-0000-000000000002', '83000000-0000-0000-0000-000000000001', 2, 59900, 'INR', 1);
INSERT INTO vardaan.plan_features (plan_version_id, feature_code)
VALUES ('84000000-0000-0000-0000-000000000001', 'billing-fixture-feature');
INSERT INTO vardaan.sandbox_billing_offers VALUES ('84000000-0000-0000-0000-000000000001');

SET LOCAL ROLE vardaan_runtime;
SELECT set_config('vardaan.organization_id', '81000000-0000-0000-0000-000000000001', true);
SELECT set_config('vardaan.identity_id', '82000000-0000-0000-0000-000000000002', true);
SELECT pg_temp.expect_billing_error('SELECT vardaan.billing_overview()', '42501');
SELECT set_config('vardaan.identity_id', '82000000-0000-0000-0000-000000000001', true);

DO $$
DECLARE
    plan_id constant uuid := '84000000-0000-0000-0000-000000000001';
    request_id constant uuid := '85000000-0000-0000-0000-000000000001';
    reservation jsonb;
BEGIN
    IF NOT EXISTS (
        SELECT FROM jsonb_array_elements(vardaan.billing_overview()->'plans') AS offer
        WHERE offer->>'id' = plan_id::text
    ) OR EXISTS (
        SELECT FROM jsonb_array_elements(vardaan.billing_overview()->'plans') AS offer
        WHERE offer->>'id' = '84000000-0000-0000-0000-000000000002'
    ) OR vardaan.billing_overview()->'subscription' <> 'null'::jsonb THEN
        RAISE EXCEPTION 'An unlisted plan or another tenant subscription is visible';
    END IF;
    PERFORM pg_temp.expect_billing_error(
        $sql$SELECT vardaan.reserve_billing_checkout('84000000-0000-0000-0000-000000000002',
            '85000000-0000-0000-0000-000000000002')$sql$, 'P0002');
    reservation := vardaan.reserve_billing_checkout(plan_id, request_id);
    IF reservation IS DISTINCT FROM vardaan.reserve_billing_checkout(plan_id, request_id)
        OR reservation->>'amountMinor' <> '29900' OR reservation->>'providerId' IS NULL THEN
        RAISE EXCEPTION 'Checkout reservation is not a canonical replay';
    END IF;
    PERFORM set_config('vardaan.fixture_billing_id', reservation->>'id', true);
    PERFORM set_config('vardaan.fixture_billing_provider', reservation->>'providerId', true);
    PERFORM pg_temp.expect_billing_error(
        $sql$SELECT vardaan.reserve_billing_checkout('84000000-0000-0000-0000-000000000001',
            '85000000-0000-0000-0000-000000000003')$sql$, '55000');
    PERFORM pg_temp.expect_billing_error('SELECT * FROM vardaan.billing_attempts', '42501');
    PERFORM pg_temp.expect_billing_error(
        $sql$SELECT vardaan.billing_apply_verified('denied', decode(repeat('00', 32), 'hex'), 'AUTH',
            'provider', NULL, NULL, NULL, NULL, NULL, 'authorized', 29900, 1)$sql$, '42501');
END;
$$;

RESET ROLE;
SET LOCAL ROLE vardaan_billing_worker;
DO $$
DECLARE
    provider_id constant text := current_setting('vardaan.fixture_billing_provider');
    signature_digest constant bytea := decode(repeat('00', 32), 'hex');
    scheduled constant timestamptz := statement_timestamp();
BEGIN
    PERFORM pg_temp.expect_billing_error('SELECT vardaan.billing_overview()', '42501');
    PERFORM pg_temp.expect_billing_error(
        format('SELECT vardaan.billing_apply_verified(%L,%L,%L,%L,NULL,NULL,NULL,NULL,NULL,%L,29900,2)',
            'invalid-terms', signature_digest, 'AUTH', provider_id, 'authorized'), '22023');

    IF NOT vardaan.billing_apply_verified('auth-only', signature_digest, 'AUTH', provider_id,
        NULL, NULL, NULL, NULL, NULL, 'authorized', 29900, 1) THEN
        RAISE EXCEPTION 'Mandate was not reconciled';
    END IF;
    IF vardaan.billing_apply_verified('auth-only', signature_digest, 'AUTH', provider_id,
        NULL, NULL, NULL, NULL, NULL, 'authorized', 29900, 1) THEN
        RAISE EXCEPTION 'Duplicate mandate was reconciled';
    END IF;
    PERFORM pg_temp.expect_billing_error(
        format('SELECT vardaan.billing_apply_verified(%L,%L,%L,%L,%L,%L,%L,29800,%L,NULL,29900,1)',
            'underpaid', signature_digest, 'CHARGE', provider_id, 'merchant-id', 'cf-id', 'paid', scheduled), '22023');
    PERFORM vardaan.billing_apply_verified('charge-failed', signature_digest, 'FAILED', provider_id,
        'merchant-id', 'cf-id', 'failed', 29900, scheduled, NULL, 29900, 1);
    PERFORM set_config('vardaan.fixture_billing_schedule', scheduled::text, true);
END;
$$;

RESET ROLE;
SET LOCAL ROLE vardaan_runtime;
DO $$
BEGIN
    IF EXISTS (SELECT FROM vardaan.active_features()) OR (vardaan.billing_overview()->'subscription'->>'status') <> 'past_due' THEN
        RAISE EXCEPTION 'Mandate or failed charge unexpectedly granted paid access';
    END IF;
END;
$$;

RESET ROLE;
SET LOCAL ROLE vardaan_billing_worker;
DO $$
DECLARE
    provider_id constant text := current_setting('vardaan.fixture_billing_provider');
    signature_digest constant bytea := decode(repeat('12', 32), 'hex');
    scheduled constant timestamptz := current_setting('vardaan.fixture_billing_schedule')::timestamptz;
BEGIN
    PERFORM vardaan.billing_apply_verified('charge-success', signature_digest, 'SUCCESS', provider_id,
        'merchant-id', 'cf-id', 'paid', 29900, scheduled, NULL, 29900, 1);
    PERFORM vardaan.billing_apply_verified('stale-failure', signature_digest, 'FAILED', provider_id,
        'merchant-id', 'cf-id', 'failed', 29900, scheduled, NULL, 29900, 1);
    PERFORM vardaan.billing_apply_verified('renewal-failed', signature_digest, 'FAILED', provider_id,
        'merchant-renewal', 'cf-renewal', 'failed', 29900, scheduled + INTERVAL '1 month', NULL, 29900, 1);
END;
$$;

RESET ROLE;
SET LOCAL ROLE vardaan_runtime;
DO $$
DECLARE
    attempt_id uuid;
    partial jsonb;
BEGIN
    IF NOT EXISTS (SELECT FROM vardaan.active_features() WHERE feature_code = 'billing-fixture-feature')
        OR (vardaan.billing_overview()->'subscription'->>'status') <> 'active' THEN
        RAISE EXCEPTION 'Late success did not grant paid access or stale failure downgraded it';
    END IF;
    SELECT (entry->>'id')::uuid INTO STRICT attempt_id
    FROM jsonb_array_elements(vardaan.billing_overview()->'payments') AS entry WHERE entry->>'status' = 'paid';
    partial := vardaan.reserve_billing_refund(attempt_id, '86000000-0000-0000-0000-000000000001', 4000, 'Fixture refund');
    IF partial IS DISTINCT FROM vardaan.reserve_billing_refund(attempt_id,
        '86000000-0000-0000-0000-000000000001', 4000, 'Fixture refund') OR partial->>'paymentProviderId' <> 'merchant-id' THEN
        RAISE EXCEPTION 'Refund replay or provider payment mapping failed';
    END IF;
    PERFORM set_config('vardaan.fixture_billing_attempt', attempt_id::text, true);
    PERFORM set_config('vardaan.fixture_billing_refund', partial->>'providerRefundId', true);
    PERFORM pg_temp.expect_billing_error(
        format('SELECT vardaan.reserve_billing_refund(%L,%L,26000,%L)',
            attempt_id, '86000000-0000-0000-0000-000000000002', 'Excess refund'), '22023');
END;
$$;

RESET ROLE;
SET LOCAL ROLE vardaan_billing_worker;
DO $$
DECLARE
    refund_id constant text := current_setting('vardaan.fixture_billing_refund');
    provider_id constant text := current_setting('vardaan.fixture_billing_provider');
BEGIN
    IF vardaan.billing_refund_subscription(refund_id, 'merchant-id') IS DISTINCT FROM provider_id
       OR vardaan.billing_refund_subscription(refund_id, 'unrelated-id') IS NOT NULL THEN
        RAISE EXCEPTION 'Refund scope lookup failed';
    END IF;
    PERFORM vardaan.billing_apply_verified('mandate-revoked', decode(repeat('34', 32), 'hex'), 'CANCELLED',
        provider_id, NULL, NULL, NULL, NULL, NULL, 'revoked', 29900, 1);
    PERFORM vardaan.billing_apply_verified('stale-mandate', decode(repeat('34', 32), 'hex'), 'AUTH',
        provider_id, NULL, NULL, NULL, NULL, NULL, 'authorized', 29900, 1);
    PERFORM vardaan.billing_apply_verified('after-cancel', decode(repeat('34', 32), 'hex'), 'SUCCESS', provider_id,
        'merchant-renewal', 'cf-renewal', 'paid', 29900,
        current_setting('vardaan.fixture_billing_schedule')::timestamptz + INTERVAL '1 month', NULL, 29900, 1);
    PERFORM vardaan.billing_apply_refund('refund-success', decode(repeat('34', 32), 'hex'), 'REFUND',
        provider_id, refund_id, 'succeeded', 4000);
END;
$$;

RESET ROLE;
SET LOCAL ROLE vardaan_runtime;
DO $$
DECLARE
    remainder jsonb;
BEGIN
    IF NOT EXISTS (SELECT FROM vardaan.active_features()) OR NOT (vardaan.billing_cancel_context()->>'alreadyCancelled')::boolean
        OR (vardaan.billing_overview()->'subscription'->>'mandateStatus') <> 'revoked' THEN
        RAISE EXCEPTION 'Cancellation and partial refund must preserve paid-through access without resuming renewal';
    END IF;
    PERFORM vardaan.billing_mark_cancelled((vardaan.billing_cancel_context()->>'id')::uuid);
    remainder := vardaan.reserve_billing_refund(current_setting('vardaan.fixture_billing_attempt')::uuid,
        '86000000-0000-0000-0000-000000000003', 25900, 'Refund remainder');
    PERFORM set_config('vardaan.fixture_billing_refund', remainder->>'providerRefundId', true);
END;
$$;

RESET ROLE;
SET LOCAL ROLE vardaan_billing_worker;
SELECT vardaan.billing_apply_refund('refund-full', decode(repeat('56', 32), 'hex'), 'REFUND',
    current_setting('vardaan.fixture_billing_provider'), current_setting('vardaan.fixture_billing_refund'), 'succeeded', 25900);

RESET ROLE;
SET LOCAL ROLE vardaan_runtime;
DO $$
BEGIN
    IF EXISTS (SELECT FROM vardaan.active_features()) THEN
        RAISE EXCEPTION 'A full refund must revoke current access paid by that charge';
    END IF;
    PERFORM set_config('vardaan.organization_id', '81000000-0000-0000-0000-000000000002', true);
    PERFORM set_config('vardaan.identity_id', '82000000-0000-0000-0000-000000000003', true);
    IF vardaan.billing_overview()->'subscription' <> 'null'::jsonb
        OR jsonb_array_length(vardaan.billing_overview()->'payments') <> 0 THEN
        RAISE EXCEPTION 'Another tenant billing data is visible';
    END IF;
    PERFORM pg_temp.expect_billing_error(
        format('SELECT vardaan.reserve_billing_refund(%L,%L,100,%L)', current_setting('vardaan.fixture_billing_attempt'),
            '86000000-0000-0000-0000-000000000004', 'Cross-tenant refund'), 'P0002');
END;
$$;

RESET ROLE;
DO $$
BEGIN
    IF (SELECT count(*) FROM vardaan.billing_invoices WHERE organization_id = '81000000-0000-0000-0000-000000000001') <> 2
        OR (SELECT count(*) FROM vardaan.entitlements WHERE organization_id = '81000000-0000-0000-0000-000000000001') <> 1
        OR (SELECT count(*) FROM vardaan.billing_refunds WHERE organization_id = '81000000-0000-0000-0000-000000000001'
            AND status = 'succeeded') <> 2
        OR EXISTS (SELECT FROM vardaan.webhook_events WHERE dedupe_key IN ('invalid-terms', 'underpaid'))
    THEN
        RAISE EXCEPTION 'Billing reconciliation wrote duplicate or rejected effects';
    END IF;
END;
$$;

ROLLBACK;
