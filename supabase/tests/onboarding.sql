-- Run against a disposable upgraded database with its migration administrator.
BEGIN;

SET LOCAL ROLE vardaan_runtime;
DO $$
DECLARE
    owner_identity uuid;
    staff_identity uuid;
    tenant_id uuid;
    branch_id uuid;
    token_digest bytea := decode(repeat('aa', 32), 'hex');
BEGIN
    owner_identity := vardaan.resolve_identity('https://example.invalid/auth', 'onboarding-owner');
    IF owner_identity IS NULL OR owner_identity IS DISTINCT FROM
        vardaan.resolve_identity('https://example.invalid/auth', 'onboarding-owner') THEN
        RAISE EXCEPTION 'Identity should resolve idempotently';
    END IF;

    PERFORM set_config('vardaan.identity_id', owner_identity::text, true);
    PERFORM set_config('vardaan.request_id', 'b4d47b70-0ddc-49ad-8ea2-aab5a23182ad', true);
    SELECT organization.id INTO STRICT tenant_id
    FROM vardaan.create_organization('Onboarding rehearsal', 'onboarding-rehearsal', 'First branch') AS organization;

    IF NOT EXISTS (SELECT FROM vardaan.list_organizations() AS organization WHERE organization.id = tenant_id) THEN
        RAISE EXCEPTION 'New organization missing from owner list';
    END IF;

    PERFORM set_config('vardaan.organization_id', tenant_id::text, true);
    IF NOT EXISTS (SELECT FROM vardaan.branches WHERE code = 'main' AND name = 'First branch') THEN
        RAISE EXCEPTION 'Initial branch is not visible to the owner';
    END IF;
    INSERT INTO vardaan.branches (organization_id, code, name, time_zone)
    VALUES (tenant_id, 'second', 'Second branch', 'Asia/Kolkata')
    RETURNING id INTO branch_id;
    UPDATE vardaan.branches SET name = 'Updated branch' WHERE id = branch_id;
    PERFORM vardaan.create_invitation(token_digest, ' Staff@Example.invalid ', 'staff');

    staff_identity := vardaan.resolve_identity('https://example.invalid/auth', 'onboarding-staff');
    PERFORM set_config('vardaan.identity_id', staff_identity::text, true);
    BEGIN
        PERFORM vardaan.create_invitation(token_digest, 'other@example.invalid', 'staff');
        RAISE EXCEPTION 'Unauthorized identity issued an invitation';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;
    BEGIN
        PERFORM vardaan.accept_invitation(token_digest, 'wrong@example.invalid');
        RAISE EXCEPTION 'Wrong verified email accepted an invitation';
    EXCEPTION WHEN no_data_found THEN
        NULL;
    END;

    PERFORM set_config('vardaan.organization_id', '', true);
    IF NOT EXISTS (
        SELECT FROM vardaan.accept_invitation(token_digest, 'staff@example.invalid') AS accepted
        WHERE accepted.id = tenant_id
    ) THEN
        RAISE EXCEPTION 'Verified invitation did not establish membership';
    END IF;
    PERFORM set_config('vardaan.organization_id', tenant_id::text, true);

    IF NOT EXISTS (SELECT FROM vardaan.active_membership() WHERE role_code = 'staff')
       OR EXISTS (SELECT FROM vardaan.branches) THEN
        RAISE EXCEPTION 'Staff role or initial branch access is incorrect';
    END IF;

    BEGIN
        PERFORM vardaan.accept_invitation(token_digest, 'staff@example.invalid');
        RAISE EXCEPTION 'Invitation accepted twice';
    EXCEPTION WHEN no_data_found THEN
        NULL;
    END;
END;
$$;
RESET ROLE;

DO $$
DECLARE
    tenant_id uuid;
    test_plan uuid;
    test_plan_version uuid;
    test_subscription uuid;
BEGIN
    IF (
        SELECT count(*) FROM vardaan.audit_events
        WHERE request_id = 'b4d47b70-0ddc-49ad-8ea2-aab5a23182ad'
          AND action IN ('organization.created', 'branch.created', 'branch.updated', 'invitation.created', 'invitation.accepted')
    ) <> 6 THEN
        RAISE EXCEPTION 'Onboarding and branch changes did not produce all six correlated audit events';
    END IF;

    SELECT id INTO STRICT tenant_id FROM vardaan.organizations WHERE slug = 'onboarding-rehearsal';
    INSERT INTO vardaan.plans (code, name)
    VALUES ('onboarding-test', 'Onboarding test plan') RETURNING id INTO test_plan;
    INSERT INTO vardaan.plan_versions (plan_id, version, price_minor, currency, interval_months)
    VALUES (test_plan, 1, 0, 'INR', 1) RETURNING id INTO test_plan_version;
    INSERT INTO vardaan.plan_features (plan_version_id, feature_code)
    VALUES (test_plan_version, 'active'), (test_plan_version, 'expired'), (test_plan_version, 'revoked');
    INSERT INTO vardaan.subscriptions (organization_id, plan_version_id, currency, mandate_status, status)
    VALUES (tenant_id, test_plan_version, 'INR', 'none', 'trialing') RETURNING id INTO test_subscription;
    INSERT INTO vardaan.entitlements (
        organization_id, subscription_id, plan_version_id, feature_code, source, starts_at, ends_at, revoked_at
    )
    VALUES
        (tenant_id, test_subscription, test_plan_version, 'active', 'trial',
            CURRENT_TIMESTAMP - interval '1 day', CURRENT_TIMESTAMP + interval '1 day', NULL),
        (tenant_id, test_subscription, test_plan_version, 'expired', 'trial',
            CURRENT_TIMESTAMP - interval '2 days', CURRENT_TIMESTAMP - interval '1 day', NULL),
        (tenant_id, test_subscription, test_plan_version, 'revoked', 'trial',
            CURRENT_TIMESTAMP - interval '1 day', CURRENT_TIMESTAMP + interval '1 day', CURRENT_TIMESTAMP);

    UPDATE vardaan.identities SET disabled_at = CURRENT_TIMESTAMP WHERE subject = 'onboarding-staff';
END;
$$;

SET LOCAL ROLE vardaan_runtime;
DO $$
BEGIN
    IF vardaan.resolve_identity('https://example.invalid/auth', 'onboarding-staff') IS NOT NULL
       OR EXISTS (SELECT FROM vardaan.list_organizations()) THEN
        RAISE EXCEPTION 'Disabled identity was reactivated or retained organization access';
    END IF;
    IF EXISTS (SELECT FROM vardaan.active_features()) THEN
        RAISE EXCEPTION 'Disabled identity retained entitlement visibility';
    END IF;
    PERFORM set_config(
        'vardaan.identity_id',
        vardaan.resolve_identity('https://example.invalid/auth', 'onboarding-owner')::text,
        true
    );
    IF (SELECT array_agg(feature_code) FROM vardaan.active_features()) IS DISTINCT FROM ARRAY['active'] THEN
        RAISE EXCEPTION 'Entitlements did not filter out expired and revoked features';
    END IF;
END;
$$;
RESET ROLE;

ROLLBACK;
