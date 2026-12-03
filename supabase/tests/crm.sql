-- Apply migrations first. Fixtures and any runtime writes roll back.
BEGIN;

CREATE FUNCTION pg_temp.expect_crm_error(statement text, expected_state text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    BEGIN
        EXECUTE statement;
    EXCEPTION WHEN OTHERS THEN
        IF SQLSTATE = expected_state THEN
            RETURN;
        END IF;
        RAISE;
    END;
    RAISE EXCEPTION 'Expected SQLSTATE % from %', expected_state, statement;
END;
$$;

INSERT INTO vardaan.organizations (id, slug, display_name, country_code, time_zone, default_currency) VALUES
    ('51000000-0000-0000-0000-000000000001', 'crm-fixture-one', 'CRM fixture one', 'IN', 'Asia/Kolkata', 'INR'),
    ('51000000-0000-0000-0000-000000000002', 'crm-fixture-two', 'CRM fixture two', 'IN', 'Asia/Kolkata', 'INR');

INSERT INTO vardaan.identities (id, issuer, subject) VALUES
    ('52000000-0000-0000-0000-000000000001', 'urn:vardaan:crm-test', 'owner'),
    ('52000000-0000-0000-0000-000000000002', 'urn:vardaan:crm-test', 'manager'),
    ('52000000-0000-0000-0000-000000000003', 'urn:vardaan:crm-test', 'staff'),
    ('52000000-0000-0000-0000-000000000004', 'urn:vardaan:crm-test', 'cashier'),
    ('52000000-0000-0000-0000-000000000005', 'urn:vardaan:crm-test', 'accountant'),
    ('52000000-0000-0000-0000-000000000006', 'urn:vardaan:crm-test', 'external');

INSERT INTO vardaan.memberships (organization_id, id, identity_id, role_code) VALUES
    ('51000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000001', 'owner'),
    ('51000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000002', '52000000-0000-0000-0000-000000000002', 'manager'),
    ('51000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000003', '52000000-0000-0000-0000-000000000003', 'staff'),
    ('51000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000004', '52000000-0000-0000-0000-000000000004', 'cashier'),
    ('51000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000005', '52000000-0000-0000-0000-000000000005', 'accountant'),
    ('51000000-0000-0000-0000-000000000002', '53000000-0000-0000-0000-000000000006', '52000000-0000-0000-0000-000000000006', 'owner');

INSERT INTO vardaan.branches (organization_id, id, code, name, time_zone, archived_at) VALUES
    ('51000000-0000-0000-0000-000000000001', '54000000-0000-0000-0000-000000000001', 'primary', 'Primary', 'Asia/Kolkata', NULL),
    ('51000000-0000-0000-0000-000000000001', '54000000-0000-0000-0000-000000000002', 'secondary', 'Secondary', 'Asia/Kolkata', NULL),
    ('51000000-0000-0000-0000-000000000001', '54000000-0000-0000-0000-000000000003', 'archived', 'Archived', 'Asia/Kolkata', CURRENT_TIMESTAMP),
    ('51000000-0000-0000-0000-000000000002', '54000000-0000-0000-0000-000000000004', 'external', 'External', 'Asia/Kolkata', NULL);

INSERT INTO vardaan.branch_memberships (organization_id, membership_id, branch_id, revoked_at) VALUES
    ('51000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000002', '54000000-0000-0000-0000-000000000001', NULL),
    ('51000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000002', '54000000-0000-0000-0000-000000000002', CURRENT_TIMESTAMP),
    ('51000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000003', '54000000-0000-0000-0000-000000000001', NULL),
    ('51000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000003', '54000000-0000-0000-0000-000000000003', NULL),
    ('51000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000004', '54000000-0000-0000-0000-000000000001', NULL),
    ('51000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000005', '54000000-0000-0000-0000-000000000001', NULL);

INSERT INTO vardaan.contacts (organization_id, id, branch_id, display_name) VALUES
    ('51000000-0000-0000-0000-000000000001', '55000000-0000-0000-0000-000000000001', '54000000-0000-0000-0000-000000000001', 'Primary contact'),
    ('51000000-0000-0000-0000-000000000001', '55000000-0000-0000-0000-000000000002', '54000000-0000-0000-0000-000000000002', 'Secondary contact'),
    ('51000000-0000-0000-0000-000000000001', '55000000-0000-0000-0000-000000000003', '54000000-0000-0000-0000-000000000003', 'Archived branch contact'),
    ('51000000-0000-0000-0000-000000000002', '55000000-0000-0000-0000-000000000004', '54000000-0000-0000-0000-000000000004', 'External contact'),
    ('51000000-0000-0000-0000-000000000001', '55000000-0000-0000-0000-000000000005', NULL, 'Legacy contact');

INSERT INTO vardaan.leads (organization_id, id, branch_id, contact_id, title, stage) VALUES
    ('51000000-0000-0000-0000-000000000001', '56000000-0000-0000-0000-000000000001', '54000000-0000-0000-0000-000000000001', NULL, 'Convert once', 'qualified'),
    ('51000000-0000-0000-0000-000000000001', '56000000-0000-0000-0000-000000000002', '54000000-0000-0000-0000-000000000001', '55000000-0000-0000-0000-000000000001', 'Reuse contact', 'new'),
    ('51000000-0000-0000-0000-000000000001', '56000000-0000-0000-0000-000000000003', '54000000-0000-0000-0000-000000000002', NULL, 'Secondary lead', 'new'),
    ('51000000-0000-0000-0000-000000000002', '56000000-0000-0000-0000-000000000004', '54000000-0000-0000-0000-000000000004', NULL, 'External lead', 'new'),
    ('51000000-0000-0000-0000-000000000001', '56000000-0000-0000-0000-000000000005', '54000000-0000-0000-0000-000000000001', NULL, 'Lost lead', 'lost');

INSERT INTO vardaan.crm_activities (organization_id, lead_id, title) VALUES
    ('51000000-0000-0000-0000-000000000001', '56000000-0000-0000-0000-000000000001', 'Primary follow-up'),
    ('51000000-0000-0000-0000-000000000001', '56000000-0000-0000-0000-000000000003', 'Secondary follow-up'),
    ('51000000-0000-0000-0000-000000000002', '56000000-0000-0000-0000-000000000004', 'External follow-up');

SET LOCAL ROLE vardaan_runtime;
SELECT set_config('vardaan.organization_id', '51000000-0000-0000-0000-000000000001', true);
SELECT set_config('vardaan.identity_id', '52000000-0000-0000-0000-000000000001', true);

DO $$
BEGIN
    IF (SELECT array_agg(display_name ORDER BY display_name) FROM vardaan.contacts)
        IS DISTINCT FROM ARRAY['Legacy contact', 'Primary contact', 'Secondary contact']
    THEN
        RAISE EXCEPTION 'Owner contact scope is incorrect';
    END IF;

    PERFORM pg_temp.expect_crm_error($statement$
        INSERT INTO vardaan.contacts (organization_id, display_name)
        VALUES ('51000000-0000-0000-0000-000000000001', 'Branch required')
    $statement$, '42501');
    PERFORM pg_temp.expect_crm_error($statement$
        INSERT INTO vardaan.leads (organization_id, branch_id, contact_id, title, stage)
        VALUES ('51000000-0000-0000-0000-000000000001', '54000000-0000-0000-0000-000000000001',
            '55000000-0000-0000-0000-000000000002', 'Cross-branch contact', 'new')
    $statement$, '23503');
    PERFORM pg_temp.expect_crm_error($statement$
        INSERT INTO vardaan.leads (organization_id, branch_id, owner_membership_id, title, stage)
        VALUES ('51000000-0000-0000-0000-000000000001', '54000000-0000-0000-0000-000000000001',
            '53000000-0000-0000-0000-000000000006', 'Cross-tenant assignment', 'new')
    $statement$, '23503');
    PERFORM pg_temp.expect_crm_error(
        $statement$UPDATE vardaan.leads SET stage = 'won' WHERE title = 'Convert once'$statement$, '42501');
    PERFORM pg_temp.expect_crm_error('DELETE FROM vardaan.contacts', '42501');
END;
$$;

SELECT set_config('vardaan.identity_id', '52000000-0000-0000-0000-000000000002', true);
SELECT set_config('vardaan.request_id', '57000000-0000-0000-0000-000000000001', true);

DO $$
DECLARE
    result uuid;
BEGIN
    IF (SELECT array_agg(display_name ORDER BY display_name) FROM vardaan.contacts)
        IS DISTINCT FROM ARRAY['Primary contact']
        OR (SELECT array_agg(title ORDER BY title) FROM vardaan.crm_activities)
        IS DISTINCT FROM ARRAY['Primary follow-up']
    THEN
        RAISE EXCEPTION 'Manager saw an unassigned or foreign branch';
    END IF;

    PERFORM pg_temp.expect_crm_error(
        $statement$SELECT vardaan.convert_lead('56000000-0000-0000-0000-000000000003')$statement$, 'P0002');
    PERFORM pg_temp.expect_crm_error(
        $statement$SELECT vardaan.convert_lead('56000000-0000-0000-0000-000000000004')$statement$, 'P0002');
    PERFORM pg_temp.expect_crm_error(
        $statement$SELECT vardaan.convert_lead('56000000-0000-0000-0000-000000000005')$statement$, 'P0002');

    result := vardaan.convert_lead('56000000-0000-0000-0000-000000000001');
    IF result IS NULL OR result IS DISTINCT FROM vardaan.convert_lead('56000000-0000-0000-0000-000000000001')
        OR NOT EXISTS (SELECT FROM vardaan.leads WHERE title = 'Convert once' AND stage = 'won' AND contact_id = result)
        OR (SELECT count(*) FROM vardaan.contacts WHERE display_name = 'Convert once') <> 1
    THEN
        RAISE EXCEPTION 'Conversion was not atomic and idempotent';
    END IF;

    IF vardaan.convert_lead('56000000-0000-0000-0000-000000000002')
        IS DISTINCT FROM '55000000-0000-0000-0000-000000000001'::uuid
    THEN
        RAISE EXCEPTION 'Conversion did not reuse the linked contact';
    END IF;
END;
$$;

SELECT set_config('vardaan.identity_id', '52000000-0000-0000-0000-000000000003', true);
DO $$
BEGIN
    UPDATE vardaan.crm_activities SET completed_at = CURRENT_TIMESTAMP WHERE title = 'Primary follow-up';
    IF NOT FOUND OR EXISTS (SELECT FROM vardaan.contacts WHERE display_name = 'Archived branch contact') THEN
        RAISE EXCEPTION 'Staff branch access is incorrect';
    END IF;
    PERFORM pg_temp.expect_crm_error($statement$
        INSERT INTO vardaan.crm_activities (organization_id, lead_id, title)
        VALUES ('51000000-0000-0000-0000-000000000001', '56000000-0000-0000-0000-000000000003', 'Unassigned follow-up')
    $statement$, '42501');
END;
$$;

DO $$
DECLARE
    actor_id text;
BEGIN
    FOREACH actor_id IN ARRAY ARRAY['52000000-0000-0000-0000-000000000004', '52000000-0000-0000-0000-000000000005'] LOOP
        PERFORM set_config('vardaan.identity_id', actor_id, true);
        IF EXISTS (SELECT FROM vardaan.contacts) OR EXISTS (SELECT FROM vardaan.leads)
            OR EXISTS (SELECT FROM vardaan.crm_activities) THEN
            RAISE EXCEPTION 'Cashier or accountant saw CRM records';
        END IF;
        PERFORM pg_temp.expect_crm_error(
            $statement$SELECT vardaan.convert_lead('56000000-0000-0000-0000-000000000001')$statement$, 'P0002');
    END LOOP;
END;
$$;

RESET ROLE;
DO $$
BEGIN
    IF (SELECT count(*) FROM vardaan.audit_events
        WHERE organization_id = '51000000-0000-0000-0000-000000000001'
          AND actor_membership_id = '53000000-0000-0000-0000-000000000002'
          AND request_id = '57000000-0000-0000-0000-000000000001'
          AND action = 'lead.converted' AND resource_type = 'lead') <> 2
    THEN
        RAISE EXCEPTION 'Conversion must audit each lead once with the verified actor and request ID';
    END IF;
END;
$$;

ROLLBACK;
