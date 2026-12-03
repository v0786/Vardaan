-- HR reads and creation use RLS. A dedicated no-login role owns the locked leave
-- transition and audit triggers. Application sessions cannot assume that role.
CREATE ROLE vardaan_hr NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT vardaan_hr TO CURRENT_USER;
GRANT USAGE, CREATE ON SCHEMA vardaan TO vardaan_hr;
GRANT EXECUTE ON FUNCTION vardaan.context_uuid(text), vardaan.active_membership(),
    vardaan.current_branch_ids() TO vardaan_hr;

GRANT SELECT (organization_id, id, archived_at) ON vardaan.branches TO vardaan_hr;
CREATE POLICY hr_branch_lookup ON vardaan.branches FOR SELECT TO vardaan_hr
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id')) AND archived_at IS NULL);

CREATE FUNCTION vardaan.hr_can_manage_branch(target_branch_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT EXISTS (
        SELECT
        FROM vardaan.branches AS branch
        WHERE branch.organization_id = vardaan.context_uuid('vardaan.organization_id')
          AND branch.id = target_branch_id
          AND branch.archived_at IS NULL
          AND EXISTS (
              SELECT
              FROM vardaan.active_membership() AS member
              WHERE member.role_code = 'owner'
                 OR (member.role_code = 'manager' AND branch.id IN (SELECT vardaan.current_branch_ids()))
          )
    );
$$;
REVOKE ALL ON FUNCTION vardaan.hr_can_manage_branch(uuid) FROM PUBLIC;
ALTER FUNCTION vardaan.hr_can_manage_branch(uuid) OWNER TO vardaan_hr;
GRANT EXECUTE ON FUNCTION vardaan.hr_can_manage_branch(uuid) TO vardaan_runtime;

GRANT SELECT ON vardaan.employees, vardaan.attendance, vardaan.leave_requests TO vardaan_runtime;
GRANT INSERT (organization_id, employee_number, display_name, branch_id)
    ON vardaan.employees TO vardaan_runtime;
GRANT INSERT (organization_id, employee_id, started_at, ended_at)
    ON vardaan.attendance TO vardaan_runtime;
ALTER TABLE vardaan.leave_requests ALTER COLUMN status SET DEFAULT 'pending';
GRANT INSERT (organization_id, employee_id, starts_on, ends_on)
    ON vardaan.leave_requests TO vardaan_runtime;

CREATE POLICY hr_employee_select ON vardaan.employees FOR SELECT TO vardaan_runtime
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND vardaan.hr_can_manage_branch(branch_id));
CREATE POLICY hr_employee_insert ON vardaan.employees FOR INSERT TO vardaan_runtime
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND vardaan.hr_can_manage_branch(branch_id));

-- Each record inherits employee visibility under the existing employee RLS policy.
CREATE POLICY hr_attendance_select ON vardaan.attendance FOR SELECT TO vardaan_runtime
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND EXISTS (
           SELECT FROM vardaan.employees AS employee
           WHERE employee.organization_id = attendance.organization_id AND employee.id = attendance.employee_id
       ));
CREATE POLICY hr_attendance_insert ON vardaan.attendance FOR INSERT TO vardaan_runtime
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND EXISTS (
           SELECT FROM vardaan.employees AS employee
           WHERE employee.organization_id = attendance.organization_id AND employee.id = attendance.employee_id
       ));

CREATE POLICY hr_leave_select ON vardaan.leave_requests FOR SELECT TO vardaan_runtime
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND EXISTS (
           SELECT FROM vardaan.employees AS employee
           WHERE employee.organization_id = leave_requests.organization_id AND employee.id = leave_requests.employee_id
       ));
CREATE POLICY hr_leave_insert ON vardaan.leave_requests FOR INSERT TO vardaan_runtime
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND status = 'pending' AND approved_by IS NULL
       AND EXISTS (
           SELECT FROM vardaan.employees AS employee
           WHERE employee.organization_id = leave_requests.organization_id AND employee.id = leave_requests.employee_id
       ));

GRANT SELECT (organization_id, id, branch_id) ON vardaan.employees TO vardaan_hr;
CREATE POLICY hr_command_employee_lookup ON vardaan.employees FOR SELECT TO vardaan_hr
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND vardaan.hr_can_manage_branch(branch_id));
GRANT SELECT (organization_id, id, employee_id, starts_on, ends_on, status, approved_by),
    UPDATE (status, approved_by) ON vardaan.leave_requests TO vardaan_hr;
CREATE POLICY hr_command_leave_lookup ON vardaan.leave_requests FOR SELECT TO vardaan_hr
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND EXISTS (
           SELECT FROM vardaan.employees AS employee
           WHERE employee.organization_id = leave_requests.organization_id AND employee.id = leave_requests.employee_id
       ));
CREATE POLICY hr_command_leave_update ON vardaan.leave_requests FOR UPDATE TO vardaan_hr
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND EXISTS (
           SELECT FROM vardaan.employees AS employee
           WHERE employee.organization_id = leave_requests.organization_id AND employee.id = leave_requests.employee_id
       ))
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND status IN ('approved', 'rejected')
       AND EXISTS (
           SELECT FROM vardaan.employees AS employee
           WHERE employee.organization_id = leave_requests.organization_id AND employee.id = leave_requests.employee_id
       ));

GRANT INSERT (organization_id, actor_membership_id, action, resource_type, resource_key, request_id)
    ON vardaan.audit_events TO vardaan_hr;
CREATE POLICY hr_command_audit_insert ON vardaan.audit_events FOR INSERT TO vardaan_hr
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND actor_membership_id = (SELECT membership_id FROM vardaan.active_membership()));

CREATE FUNCTION vardaan.write_hr_audit(tenant_id uuid, event_action text, entity_type text, entity_id uuid)
RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    INSERT INTO vardaan.audit_events (organization_id, actor_membership_id, action, resource_type, resource_key, request_id)
    SELECT tenant_id, member.membership_id, event_action, entity_type, entity_id::text,
        coalesce(vardaan.context_uuid('vardaan.request_id'), gen_random_uuid())
    FROM vardaan.active_membership() AS member
    WHERE member.role_code IN ('owner', 'manager');

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An active HR actor is required';
    END IF;
END;
$$;

CREATE FUNCTION vardaan.audit_hr_insert()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
    CASE TG_TABLE_NAME
        WHEN 'employees' THEN
            PERFORM vardaan.write_hr_audit(NEW.organization_id, 'employee.created', 'employee', NEW.id);
        WHEN 'attendance' THEN
            PERFORM vardaan.write_hr_audit(NEW.organization_id, 'attendance.recorded', 'attendance', NEW.id);
        WHEN 'leave_requests' THEN
            PERFORM vardaan.write_hr_audit(NEW.organization_id, 'leave.requested', 'leave_request', NEW.id);
        ELSE
            RAISE EXCEPTION 'HR creation audit is attached to an unsupported table';
    END CASE;
    RETURN NEW;
END;
$$;

CREATE FUNCTION vardaan.decide_leave(request_id uuid, decision text)
RETURNS TABLE (id uuid, employee_id uuid, starts_on date, ends_on date, status text, approved_by uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    tenant_id uuid := vardaan.context_uuid('vardaan.organization_id');
    actor_id uuid;
    request_status text;
BEGIN
    IF decision IS NULL OR decision NOT IN ('approved', 'rejected') THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid leave decision';
    END IF;
    SELECT member.membership_id INTO actor_id FROM vardaan.active_membership() AS member
    WHERE member.role_code IN ('owner', 'manager');
    IF actor_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Leave request is unavailable';
    END IF;

    SELECT request.status INTO request_status
    FROM vardaan.leave_requests AS request
    WHERE request.organization_id = tenant_id AND request.id = request_id
    FOR UPDATE OF request;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Leave request is unavailable';
    END IF;
    IF request_status <> 'pending' THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Leave request is already decided';
    END IF;

    RETURN QUERY
    UPDATE vardaan.leave_requests AS request
    SET status = decision,
        approved_by = CASE WHEN decision = 'approved' THEN actor_id END
    WHERE request.organization_id = tenant_id AND request.id = request_id
    RETURNING request.id, request.employee_id, request.starts_on, request.ends_on,
        request.status, request.approved_by;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Leave request is unavailable';
    END IF;

    PERFORM vardaan.write_hr_audit(tenant_id, 'leave.' || decision, 'leave_request', request_id);
END;
$$;

REVOKE ALL ON FUNCTION vardaan.write_hr_audit(uuid, text, text, uuid), vardaan.audit_hr_insert(),
    vardaan.decide_leave(uuid, text) FROM PUBLIC;
CREATE TRIGGER audit_runtime_employee_insert AFTER INSERT ON vardaan.employees
    FOR EACH ROW WHEN (CURRENT_USER = 'vardaan_runtime') EXECUTE FUNCTION vardaan.audit_hr_insert();
CREATE TRIGGER audit_runtime_attendance_insert AFTER INSERT ON vardaan.attendance
    FOR EACH ROW WHEN (CURRENT_USER = 'vardaan_runtime') EXECUTE FUNCTION vardaan.audit_hr_insert();
CREATE TRIGGER audit_runtime_leave_insert AFTER INSERT ON vardaan.leave_requests
    FOR EACH ROW WHEN (CURRENT_USER = 'vardaan_runtime') EXECUTE FUNCTION vardaan.audit_hr_insert();

ALTER FUNCTION vardaan.write_hr_audit(uuid, text, text, uuid) OWNER TO vardaan_hr;
ALTER FUNCTION vardaan.audit_hr_insert() OWNER TO vardaan_hr;
ALTER FUNCTION vardaan.decide_leave(uuid, text) OWNER TO vardaan_hr;
REVOKE CREATE ON SCHEMA vardaan FROM vardaan_hr;

GRANT EXECUTE ON FUNCTION vardaan.decide_leave(uuid, text) TO vardaan_runtime;
