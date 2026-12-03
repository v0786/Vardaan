-- Synthetic HR permissions, state transitions and audit checks.
BEGIN;

INSERT INTO vardaan.organizations (id, slug, display_name, country_code, time_zone, default_currency)
VALUES
    ('60000000-0000-0000-0000-000000000001', 'hr-test-first', 'HR first tenant', 'IN', 'Asia/Kolkata', 'INR'),
    ('60000000-0000-0000-0000-000000000002', 'hr-test-second', 'HR second tenant', 'IN', 'Asia/Kolkata', 'INR');

INSERT INTO vardaan.identities (id, issuer, subject)
SELECT ('61000000-0000-0000-0000-00000000000' || position)::uuid, 'test:hr', role
FROM unnest(ARRAY['owner', 'manager', 'staff', 'cashier', 'accountant'])
    WITH ORDINALITY AS fixture(role, position);

INSERT INTO vardaan.memberships (organization_id, id, identity_id, role_code)
SELECT '60000000-0000-0000-0000-000000000001',
    ('62000000-0000-0000-0000-00000000000' || position)::uuid,
    ('61000000-0000-0000-0000-00000000000' || position)::uuid, role
FROM unnest(ARRAY['owner', 'manager', 'staff', 'cashier', 'accountant'])
    WITH ORDINALITY AS fixture(role, position);

INSERT INTO vardaan.branches (organization_id, id, code, name, time_zone, archived_at)
VALUES
    ('60000000-0000-0000-0000-000000000001', '63000000-0000-0000-0000-000000000001',
        'assigned', 'Assigned branch', 'Asia/Kolkata', NULL),
    ('60000000-0000-0000-0000-000000000001', '63000000-0000-0000-0000-000000000002',
        'other', 'Other branch', 'Asia/Kolkata', NULL),
    ('60000000-0000-0000-0000-000000000001', '63000000-0000-0000-0000-000000000003',
        'archived', 'Archived branch', 'Asia/Kolkata', CURRENT_TIMESTAMP),
    ('60000000-0000-0000-0000-000000000002', '63000000-0000-0000-0000-000000000004',
        'foreign', 'Foreign branch', 'Asia/Kolkata', NULL);

INSERT INTO vardaan.branch_memberships (organization_id, membership_id, branch_id)
SELECT '60000000-0000-0000-0000-000000000001', id, '63000000-0000-0000-0000-000000000001'
FROM vardaan.memberships
WHERE organization_id = '60000000-0000-0000-0000-000000000001' AND role_code <> 'owner';

INSERT INTO vardaan.employees (organization_id, id, branch_id, employee_number, display_name)
VALUES ('60000000-0000-0000-0000-000000000002', '64000000-0000-0000-0000-000000000001',
    '63000000-0000-0000-0000-000000000004', 'fixture-foreign', 'Foreign employee');

SET LOCAL ROLE vardaan_runtime;
DO $$
DECLARE
    tenant_id constant uuid := '60000000-0000-0000-0000-000000000001';
    assigned_branch constant uuid := '63000000-0000-0000-0000-000000000001';
    other_branch constant uuid := '63000000-0000-0000-0000-000000000002';
    archived_branch constant uuid := '63000000-0000-0000-0000-000000000003';
    assigned_employee uuid;
    other_employee uuid;
    first_leave uuid;
    second_leave uuid;
    other_leave uuid;
    identity_number integer;
BEGIN
    PERFORM set_config('vardaan.request_id', '65000000-0000-0000-0000-000000000001', true);
    PERFORM set_config('vardaan.organization_id', tenant_id::text, true);
    PERFORM set_config('vardaan.identity_id', '61000000-0000-0000-0000-000000000001', true);

    INSERT INTO vardaan.employees (organization_id, branch_id, employee_number, display_name)
    VALUES (tenant_id, assigned_branch, 'assigned-1', 'Assigned employee') RETURNING id INTO assigned_employee;
    INSERT INTO vardaan.employees (organization_id, branch_id, employee_number, display_name)
    VALUES (tenant_id, other_branch, 'other-1', 'Other employee') RETURNING id INTO other_employee;
    BEGIN
        INSERT INTO vardaan.employees (organization_id, branch_id, employee_number, display_name)
        VALUES (tenant_id, archived_branch, 'archived-1', 'Archived employee');
        RAISE EXCEPTION 'Archived branch accepted an employee';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    IF (SELECT count(*) FROM vardaan.employees) IS DISTINCT FROM 2::bigint THEN
        RAISE EXCEPTION 'Owner did not see exactly the two active branch employees';
    END IF;

    INSERT INTO vardaan.attendance (organization_id, employee_id, started_at)
    VALUES (tenant_id, other_employee, '2030-01-01 05:00+00');
    INSERT INTO vardaan.leave_requests (organization_id, employee_id, starts_on, ends_on)
    VALUES (tenant_id, other_employee, DATE '2030-03-01', DATE '2030-03-05') RETURNING id INTO other_leave;

    PERFORM set_config('vardaan.identity_id', '61000000-0000-0000-0000-000000000002', true);
    IF (SELECT array_agg(id) FROM vardaan.employees) IS DISTINCT FROM ARRAY[assigned_employee]
       OR EXISTS (SELECT FROM vardaan.attendance)
       OR EXISTS (SELECT FROM vardaan.leave_requests) THEN
        RAISE EXCEPTION 'Manager read escaped the assigned branch';
    END IF;
    INSERT INTO vardaan.employees (organization_id, branch_id, employee_number, display_name)
    VALUES (tenant_id, assigned_branch, 'assigned-2', 'Second assigned employee');
    BEGIN
        INSERT INTO vardaan.employees (organization_id, branch_id, employee_number, display_name)
        VALUES (tenant_id, other_branch, 'other-2', 'Second other employee');
        RAISE EXCEPTION 'Manager added an employee to an unassigned branch';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        INSERT INTO vardaan.attendance (organization_id, employee_id, started_at)
        VALUES (tenant_id, other_employee, '2030-01-01 06:00+00');
        RAISE EXCEPTION 'Manager recorded attendance outside their branch';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        INSERT INTO vardaan.leave_requests (organization_id, employee_id, starts_on, ends_on)
        VALUES (tenant_id, other_employee, DATE '2030-03-01', DATE '2030-03-05');
        RAISE EXCEPTION 'Manager requested leave outside their branch';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM vardaan.decide_leave(other_leave, 'approved');
        RAISE EXCEPTION 'Unassigned manager decided a leave request';
    EXCEPTION WHEN no_data_found THEN NULL;
    END;

    INSERT INTO vardaan.attendance (organization_id, employee_id, started_at, ended_at)
    VALUES (tenant_id, assigned_employee, '2030-01-01 05:00+00', '2030-01-01 13:00+00');
    INSERT INTO vardaan.leave_requests (organization_id, employee_id, starts_on, ends_on)
    VALUES (tenant_id, assigned_employee, DATE '2030-03-01', DATE '2030-03-05') RETURNING id INTO first_leave;
    INSERT INTO vardaan.leave_requests (organization_id, employee_id, starts_on, ends_on)
    VALUES (tenant_id, assigned_employee, DATE '2030-04-01', DATE '2030-04-05') RETURNING id INTO second_leave;

    IF NOT EXISTS (
        SELECT FROM vardaan.decide_leave(first_leave, 'approved') AS result
        WHERE result.status = 'approved' AND result.approved_by = '62000000-0000-0000-0000-000000000002'
    ) THEN
        RAISE EXCEPTION 'Approval did not persist its actor';
    END IF;
    IF NOT EXISTS (
        SELECT FROM vardaan.decide_leave(second_leave, 'rejected') AS result
        WHERE result.status = 'rejected' AND result.approved_by IS NULL
    ) THEN
        RAISE EXCEPTION 'Rejection did not persist';
    END IF;
    BEGIN
        PERFORM vardaan.decide_leave(first_leave, 'rejected');
        RAISE EXCEPTION 'A decided request could be overwritten';
    EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
    END;
    BEGIN
        UPDATE vardaan.leave_requests SET status = 'pending' WHERE id = first_leave;
        RAISE EXCEPTION 'Runtime role could update a leave decision directly';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    FOR identity_number IN 3..5 LOOP
        PERFORM set_config(
            'vardaan.identity_id', '61000000-0000-0000-0000-00000000000' || identity_number, true
        );
        IF EXISTS (SELECT FROM vardaan.employees) OR EXISTS (SELECT FROM vardaan.attendance)
           OR EXISTS (SELECT FROM vardaan.leave_requests) THEN
            RAISE EXCEPTION 'Unauthorized identity % read HR records', identity_number;
        END IF;
        BEGIN
            INSERT INTO vardaan.employees (organization_id, branch_id, employee_number, display_name)
            VALUES (tenant_id, assigned_branch, 'unauthorized', 'Unauthorized employee');
            RAISE EXCEPTION 'Unauthorized identity % added an employee', identity_number;
        EXCEPTION WHEN insufficient_privilege THEN NULL;
        END;
        BEGIN
            PERFORM vardaan.decide_leave(other_leave, 'approved');
            RAISE EXCEPTION 'Unauthorized identity % decided leave', identity_number;
        EXCEPTION WHEN no_data_found THEN NULL;
        END;
    END LOOP;
    PERFORM set_config('vardaan.identity_id', '61000000-0000-0000-0000-000000000001', true);
    PERFORM vardaan.decide_leave(other_leave, 'approved');
    PERFORM set_config('vardaan.organization_id', '60000000-0000-0000-0000-000000000002', true);
    IF EXISTS (SELECT FROM vardaan.employees) THEN
        RAISE EXCEPTION 'Owner read another tenant directory';
    END IF;
END;
$$;
RESET ROLE;

DO $$
BEGIN
    IF (
        SELECT count(*) FROM vardaan.audit_events
        WHERE request_id = '65000000-0000-0000-0000-000000000001'
    ) <> 11 OR NOT EXISTS (
        SELECT FROM vardaan.audit_events
        WHERE request_id = '65000000-0000-0000-0000-000000000001'
          AND action = 'leave.rejected'
          AND actor_membership_id = '62000000-0000-0000-0000-000000000002'
    ) THEN
        RAISE EXCEPTION 'Missing HR audit entries or attributable rejection event';
    END IF;
END;
$$;
ROLLBACK;
