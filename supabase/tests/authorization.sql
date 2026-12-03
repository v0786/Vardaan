-- Run only on an isolated development database as the migration operator.
-- Synthetic rows and per-request context are rolled back.
BEGIN;

CREATE FUNCTION pg_temp.expect_access_denied(statement text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    BEGIN
        EXECUTE statement;
    EXCEPTION WHEN insufficient_privilege THEN
        RETURN;
    END;
    RAISE EXCEPTION 'Expected authorization failure for %', statement;
END;
$$;

INSERT INTO vardaan.organizations (id, slug, display_name, country_code, time_zone, default_currency)
VALUES
    ('10000000-0000-0000-0000-000000000001', 'fixture-shop-a', 'Fixture shop A', 'IN', 'Asia/Kolkata', 'INR'),
    ('10000000-0000-0000-0000-000000000002', 'fixture-shop-b', 'Fixture shop B', 'IN', 'Asia/Kolkata', 'INR');

INSERT INTO vardaan.identities (id, issuer, subject, disabled_at)
VALUES
    ('20000000-0000-0000-0000-000000000001', 'urn:vardaan:fixtures', 'owner-a', NULL),
    ('20000000-0000-0000-0000-000000000002', 'urn:vardaan:fixtures', 'staff-multi', NULL),
    ('20000000-0000-0000-0000-000000000003', 'urn:vardaan:fixtures', 'revoked-a', NULL),
    ('20000000-0000-0000-0000-000000000004', 'urn:vardaan:fixtures', 'disabled-a', CURRENT_TIMESTAMP);

INSERT INTO vardaan.memberships (organization_id, id, identity_id, role_code, revoked_at)
VALUES
    ('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'owner', NULL),
    ('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'staff', NULL),
    ('10000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', 'owner', NULL),
    ('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000003', 'owner', CURRENT_TIMESTAMP),
    ('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000004', 'owner', NULL);

INSERT INTO vardaan.branches (organization_id, id, code, name, time_zone, archived_at)
VALUES
    ('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'a-one', 'A one', 'Asia/Kolkata', NULL),
    ('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002', 'a-two', 'A two', 'Asia/Kolkata', NULL),
    ('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000003', 'a-three', 'A three', 'Asia/Kolkata', NULL),
    ('10000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000004', 'b-one', 'B one', 'Asia/Kolkata', NULL),
    ('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000005', 'a-archived', 'A archived', 'Asia/Kolkata', CURRENT_TIMESTAMP);

INSERT INTO vardaan.branch_memberships (organization_id, membership_id, branch_id, revoked_at)
VALUES
    ('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000001', NULL),
    ('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000002', CURRENT_TIMESTAMP),
    ('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000005', NULL);

INSERT INTO vardaan.contacts (organization_id, display_name, archived_at)
VALUES
    ('10000000-0000-0000-0000-000000000001', 'Synthetic A', NULL),
    ('10000000-0000-0000-0000-000000000001', 'Synthetic archived A', CURRENT_TIMESTAMP),
    ('10000000-0000-0000-0000-000000000002', 'Synthetic B', NULL);

DO $$
BEGIN
    IF EXISTS (
        SELECT FROM pg_roles
        WHERE rolname = 'vardaan_runtime'
          AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)
    ) THEN
        RAISE EXCEPTION 'The runtime role has administrative privileges';
    END IF;
    IF pg_has_role('vardaan_runtime', 'vardaan_access', 'MEMBER') THEN
        RAISE EXCEPTION 'The runtime role can assume the internal policy-helper role';
    END IF;
END
$$;

SET LOCAL ROLE vardaan_runtime;
DO $$
BEGIN
    IF EXISTS (SELECT FROM vardaan.organizations) OR EXISTS (SELECT FROM vardaan.branches) THEN
        RAISE EXCEPTION 'Missing request context exposed tenant rows';
    END IF;
    PERFORM pg_temp.expect_access_denied('SELECT * FROM vardaan.identities');
    PERFORM pg_temp.expect_access_denied('SELECT * FROM vardaan.provider_accounts');
    PERFORM pg_temp.expect_access_denied('SELECT * FROM vardaan.billing_attempts');
END
$$;

SELECT set_config('vardaan.identity_id', '20000000-0000-0000-0000-000000000001', true);
SELECT set_config('vardaan.organization_id', '10000000-0000-0000-0000-000000000001', true);
DO $$
BEGIN
    IF (SELECT array_agg(slug ORDER BY slug) FROM vardaan.organizations)
        IS DISTINCT FROM ARRAY['fixture-shop-a']
        OR (SELECT array_agg(code ORDER BY code) FROM vardaan.branches)
        IS DISTINCT FROM ARRAY['a-one', 'a-three', 'a-two']
    THEN
        RAISE EXCEPTION 'An owner should see active branches in the selected organization only';
    END IF;

    INSERT INTO vardaan.branches (organization_id, code, name, time_zone)
    VALUES ('10000000-0000-0000-0000-000000000001', 'a-new', 'A new', 'Asia/Kolkata');

    UPDATE vardaan.branches SET name = 'A renamed' WHERE code = 'a-new';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Owner could not update an owned branch';
    END IF;
    UPDATE vardaan.branches SET name = 'Unauthorized' WHERE code = 'b-one';
    IF FOUND THEN
        RAISE EXCEPTION 'Owner updated another tenant branch';
    END IF;
    PERFORM pg_temp.expect_access_denied(
        $statement$INSERT INTO vardaan.branches (organization_id, code, name, time_zone)
        VALUES ('10000000-0000-0000-0000-000000000002', 'b-new', 'Unauthorized', 'Asia/Kolkata')$statement$
    );
    PERFORM pg_temp.expect_access_denied('DELETE FROM vardaan.branches');
    PERFORM pg_temp.expect_access_denied('UPDATE vardaan.memberships SET role_code = ''owner''');
    PERFORM pg_temp.expect_access_denied('UPDATE vardaan.organizations SET display_name = ''Unauthorized''');
    PERFORM pg_temp.expect_access_denied('INSERT INTO vardaan.contacts (organization_id, display_name)
        VALUES (''10000000-0000-0000-0000-000000000001'', ''Unauthorized'')');
END
$$;

SELECT set_config('vardaan.organization_id', '10000000-0000-0000-0000-000000000002', true);
DO $$
BEGIN
    IF EXISTS (SELECT FROM vardaan.organizations) OR EXISTS (SELECT FROM vardaan.branches) THEN
        RAISE EXCEPTION 'An owner without a membership in the selected organization exposed tenant rows';
    END IF;
END
$$;

SELECT set_config('vardaan.identity_id', '20000000-0000-0000-0000-000000000002', true);
SELECT set_config('vardaan.organization_id', '10000000-0000-0000-0000-000000000001', true);
DO $$
BEGIN
    IF (SELECT array_agg(slug ORDER BY slug) FROM vardaan.organizations)
        IS DISTINCT FROM ARRAY['fixture-shop-a']
        OR (SELECT array_agg(code ORDER BY code) FROM vardaan.branches)
        IS DISTINCT FROM ARRAY['a-one']
    THEN
        RAISE EXCEPTION 'Staff access should exclude unassigned, archived, and revoked branches';
    END IF;
    IF (SELECT array_agg(id ORDER BY id) FROM vardaan.memberships)
        IS DISTINCT FROM ARRAY['30000000-0000-0000-0000-000000000002'::uuid]
        OR NOT EXISTS (SELECT FROM vardaan.branch_memberships
            WHERE branch_id = '40000000-0000-0000-0000-000000000001')
        OR EXISTS (SELECT FROM vardaan.branch_memberships
            WHERE membership_id <> '30000000-0000-0000-0000-000000000002' OR revoked_at IS NOT NULL)
        OR (SELECT array_agg(display_name ORDER BY display_name) FROM vardaan.contacts)
        IS DISTINCT FROM (CASE WHEN to_regprocedure('vardaan.crm_branch_access(uuid,uuid)') IS NULL
            THEN ARRAY['Synthetic A'] ELSE NULL END)
    THEN
        RAISE EXCEPTION 'Staff membership, branch assignment, or contact scope was wrong';
    END IF;
    UPDATE vardaan.branches SET name = 'Unauthorized' WHERE code = 'a-one';
    IF FOUND THEN
        RAISE EXCEPTION 'Staff updated a branch';
    END IF;
    PERFORM pg_temp.expect_access_denied(
        $statement$INSERT INTO vardaan.branches (organization_id, code, name, time_zone)
        VALUES ('10000000-0000-0000-0000-000000000001', 'a-staff', 'Unauthorized', 'Asia/Kolkata')$statement$
    );
END
$$;

SELECT set_config('vardaan.organization_id', '10000000-0000-0000-0000-000000000002', true);
DO $$
BEGIN
    IF (SELECT array_agg(slug ORDER BY slug) FROM vardaan.organizations)
        IS DISTINCT FROM ARRAY['fixture-shop-b']
        OR (SELECT array_agg(code ORDER BY code) FROM vardaan.branches)
        IS DISTINCT FROM ARRAY['b-one']
    THEN
        RAISE EXCEPTION 'Switching the context should remove access to the previous organization';
    END IF;
END
$$;

SELECT set_config('vardaan.organization_id', 'malformed-context', true);
DO $$
BEGIN
    IF EXISTS (SELECT FROM vardaan.organizations) OR EXISTS (SELECT FROM vardaan.branches) THEN
        RAISE EXCEPTION 'Malformed organization context exposed tenant rows';
    END IF;
END
$$;

SELECT set_config('vardaan.organization_id', '10000000-0000-0000-0000-000000000001', true);
DO $$
DECLARE
    denied_identity text;
BEGIN
    FOREACH denied_identity IN ARRAY ARRAY[
        '20000000-0000-0000-0000-000000000003',
        '20000000-0000-0000-0000-000000000004',
        '20000000-0000-0000-0000-000000000099',
        'malformed-context'
    ] LOOP
        PERFORM set_config('vardaan.identity_id', denied_identity, true);
        IF EXISTS (SELECT FROM vardaan.organizations) OR EXISTS (SELECT FROM vardaan.branches) THEN
            RAISE EXCEPTION 'A revoked, disabled, malformed, or unknown actor exposed tenant rows';
        END IF;
    END LOOP;
END
$$;

ROLLBACK;

-- Test both transaction exit paths on the same connection.
BEGIN;
SET LOCAL ROLE vardaan_runtime;
DO $$
BEGIN
    IF NULLIF(current_setting('vardaan.identity_id', true), '') IS NOT NULL
        OR NULLIF(current_setting('vardaan.organization_id', true), '') IS NOT NULL
    THEN
        RAISE EXCEPTION 'Local request context survived transaction rollback';
    END IF;
END
$$;
SELECT set_config('vardaan.identity_id', '20000000-0000-0000-0000-000000000001', true);
SELECT set_config('vardaan.organization_id', '10000000-0000-0000-0000-000000000001', true);
COMMIT;

BEGIN;
SET LOCAL ROLE vardaan_runtime;
DO $$
BEGIN
    IF NULLIF(current_setting('vardaan.identity_id', true), '') IS NOT NULL
        OR NULLIF(current_setting('vardaan.organization_id', true), '') IS NOT NULL
    THEN
        RAISE EXCEPTION 'Local request context survived transaction commit';
    END IF;
END
$$;
ROLLBACK;
