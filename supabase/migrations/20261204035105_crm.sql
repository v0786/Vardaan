ALTER TABLE vardaan.contacts
    ADD COLUMN branch_id uuid,
    ADD CONSTRAINT contacts_branch_fk
        FOREIGN KEY (organization_id, branch_id) REFERENCES vardaan.branches (organization_id, id),
    ADD CONSTRAINT contacts_branch_key UNIQUE (organization_id, id, branch_id);

ALTER TABLE vardaan.leads
    ADD COLUMN branch_id uuid,
    ADD CONSTRAINT leads_branch_fk
        FOREIGN KEY (organization_id, branch_id) REFERENCES vardaan.branches (organization_id, id),
    ADD CONSTRAINT leads_contact_branch_fk
        FOREIGN KEY (organization_id, contact_id, branch_id)
        REFERENCES vardaan.contacts (organization_id, id, branch_id);

CREATE INDEX contacts_branch_created_idx
    ON vardaan.contacts (organization_id, branch_id, created_at DESC, id);
CREATE INDEX leads_branch_created_idx
    ON vardaan.leads (organization_id, branch_id, created_at DESC, id);
CREATE INDEX leads_contact_branch_idx
    ON vardaan.leads (organization_id, contact_id, branch_id);

CREATE ROLE vardaan_crm_command NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT vardaan_crm_command TO CURRENT_USER;
GRANT USAGE, CREATE ON SCHEMA vardaan TO vardaan_crm_command;
GRANT CREATE ON SCHEMA vardaan TO vardaan_access;

GRANT SELECT (organization_id, id, archived_at) ON vardaan.branches TO vardaan_access;
CREATE POLICY access_crm_branches ON vardaan.branches FOR SELECT TO vardaan_access USING (true);

CREATE FUNCTION vardaan.crm_branch_access(tenant_id uuid, candidate_branch uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT tenant_id = vardaan.context_uuid('vardaan.organization_id')
        AND EXISTS (
            SELECT FROM vardaan.active_membership() AS member
            WHERE (
                candidate_branch IS NULL AND member.role_code = 'owner'
            ) OR (
                member.role_code IN ('owner', 'manager', 'staff')
                AND EXISTS (
                    SELECT FROM vardaan.branches AS branch
                    WHERE branch.organization_id = tenant_id
                      AND branch.id = candidate_branch
                      AND branch.archived_at IS NULL
                )
                AND (member.role_code = 'owner' OR candidate_branch IN (SELECT vardaan.current_branch_ids()))
            )
        );
$$;

REVOKE ALL ON FUNCTION vardaan.crm_branch_access(uuid, uuid) FROM PUBLIC;
ALTER FUNCTION vardaan.crm_branch_access(uuid, uuid) OWNER TO vardaan_access;
REVOKE CREATE ON SCHEMA vardaan FROM vardaan_access;
GRANT EXECUTE ON FUNCTION vardaan.crm_branch_access(uuid, uuid) TO vardaan_runtime, vardaan_crm_command;
GRANT EXECUTE ON FUNCTION vardaan.context_uuid(text), vardaan.active_membership() TO vardaan_crm_command;

GRANT INSERT (organization_id, branch_id, display_name, email, phone),
    UPDATE (display_name, email, phone) ON vardaan.contacts TO vardaan_runtime;
GRANT SELECT,
    INSERT (organization_id, branch_id, contact_id, owner_membership_id, title, stage),
    UPDATE (contact_id, owner_membership_id, title, stage) ON vardaan.leads TO vardaan_runtime;
GRANT SELECT,
    INSERT (organization_id, lead_id, assigned_membership_id, title, due_at),
    UPDATE (assigned_membership_id, title, due_at, completed_at) ON vardaan.crm_activities TO vardaan_runtime;

DROP POLICY contact_select ON vardaan.contacts;
CREATE POLICY contact_select ON vardaan.contacts FOR SELECT TO vardaan_runtime
    USING (archived_at IS NULL AND vardaan.crm_branch_access(organization_id, branch_id));
CREATE POLICY contact_insert ON vardaan.contacts FOR INSERT TO vardaan_runtime
    WITH CHECK (branch_id IS NOT NULL AND vardaan.crm_branch_access(organization_id, branch_id));
CREATE POLICY contact_update ON vardaan.contacts FOR UPDATE TO vardaan_runtime
    USING (archived_at IS NULL AND branch_id IS NOT NULL AND vardaan.crm_branch_access(organization_id, branch_id))
    WITH CHECK (archived_at IS NULL AND branch_id IS NOT NULL AND vardaan.crm_branch_access(organization_id, branch_id));

CREATE POLICY crm_lead_select ON vardaan.leads FOR SELECT TO vardaan_runtime
    USING (vardaan.crm_branch_access(organization_id, branch_id));
CREATE POLICY crm_lead_insert ON vardaan.leads FOR INSERT TO vardaan_runtime
    WITH CHECK (branch_id IS NOT NULL AND stage <> 'won' AND vardaan.crm_branch_access(organization_id, branch_id));
CREATE POLICY crm_lead_update ON vardaan.leads FOR UPDATE TO vardaan_runtime
    USING (branch_id IS NOT NULL AND stage <> 'won' AND vardaan.crm_branch_access(organization_id, branch_id))
    WITH CHECK (branch_id IS NOT NULL AND stage <> 'won' AND vardaan.crm_branch_access(organization_id, branch_id));

CREATE POLICY crm_activity_select ON vardaan.crm_activities FOR SELECT TO vardaan_runtime
    USING (EXISTS (
        SELECT FROM vardaan.leads AS lead
        WHERE lead.organization_id = crm_activities.organization_id AND lead.id = crm_activities.lead_id
    ));
CREATE POLICY crm_activity_insert ON vardaan.crm_activities FOR INSERT TO vardaan_runtime
    WITH CHECK (EXISTS (
        SELECT FROM vardaan.leads AS lead
        WHERE lead.organization_id = crm_activities.organization_id AND lead.id = crm_activities.lead_id
          AND lead.branch_id IS NOT NULL
    ));
CREATE POLICY crm_activity_update ON vardaan.crm_activities FOR UPDATE TO vardaan_runtime
    USING (EXISTS (
        SELECT FROM vardaan.leads AS lead
        WHERE lead.organization_id = crm_activities.organization_id AND lead.id = crm_activities.lead_id
          AND lead.branch_id IS NOT NULL
    ))
    WITH CHECK (EXISTS (
        SELECT FROM vardaan.leads AS lead
        WHERE lead.organization_id = crm_activities.organization_id AND lead.id = crm_activities.lead_id
          AND lead.branch_id IS NOT NULL
    ));

GRANT SELECT (organization_id, id, branch_id, archived_at),
    INSERT (organization_id, branch_id, display_name) ON vardaan.contacts TO vardaan_crm_command;
GRANT SELECT, UPDATE (contact_id, stage) ON vardaan.leads TO vardaan_crm_command;
GRANT INSERT (organization_id, actor_membership_id, action, resource_type, resource_key, request_id)
    ON vardaan.audit_events TO vardaan_crm_command;

CREATE POLICY crm_command_contact_select ON vardaan.contacts FOR SELECT TO vardaan_crm_command
    USING (archived_at IS NULL AND branch_id IS NOT NULL AND vardaan.crm_branch_access(organization_id, branch_id));
CREATE POLICY crm_command_contact_insert ON vardaan.contacts FOR INSERT TO vardaan_crm_command
    WITH CHECK (branch_id IS NOT NULL AND vardaan.crm_branch_access(organization_id, branch_id));
CREATE POLICY crm_command_lead_select ON vardaan.leads FOR SELECT TO vardaan_crm_command
    USING (branch_id IS NOT NULL AND vardaan.crm_branch_access(organization_id, branch_id));
CREATE POLICY crm_command_lead_update ON vardaan.leads FOR UPDATE TO vardaan_crm_command
    USING (branch_id IS NOT NULL AND vardaan.crm_branch_access(organization_id, branch_id))
    WITH CHECK (stage = 'won' AND contact_id IS NOT NULL
        AND branch_id IS NOT NULL AND vardaan.crm_branch_access(organization_id, branch_id));
CREATE POLICY crm_command_audit_insert ON vardaan.audit_events FOR INSERT TO vardaan_crm_command
    WITH CHECK (organization_id = vardaan.context_uuid('vardaan.organization_id')
        AND actor_membership_id = (SELECT membership_id FROM vardaan.active_membership())
        AND action = 'lead.converted' AND resource_type = 'lead');

CREATE FUNCTION vardaan.convert_lead(lead_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    tenant_id uuid := vardaan.context_uuid('vardaan.organization_id');
    actor_id uuid;
    existing_lead vardaan.leads%ROWTYPE;
    target_contact uuid;
BEGIN
    SELECT membership_id INTO actor_id FROM vardaan.active_membership();
    SELECT lead.* INTO existing_lead
    FROM vardaan.leads AS lead
    WHERE lead.organization_id = tenant_id AND lead.id = lead_id
    FOR UPDATE;

    IF NOT FOUND OR actor_id IS NULL OR existing_lead.stage = 'lost'
        OR (existing_lead.stage = 'won' AND existing_lead.contact_id IS NULL) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Lead is unavailable for conversion';
    END IF;

    target_contact := existing_lead.contact_id;
    IF target_contact IS NULL THEN
        INSERT INTO vardaan.contacts (organization_id, branch_id, display_name)
        VALUES (tenant_id, existing_lead.branch_id, existing_lead.title)
        RETURNING id INTO target_contact;
    ELSIF NOT EXISTS (
        SELECT FROM vardaan.contacts AS contact
        WHERE contact.organization_id = tenant_id AND contact.id = target_contact
          AND contact.branch_id = existing_lead.branch_id AND contact.archived_at IS NULL
    ) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Lead contact is unavailable';
    END IF;

    IF existing_lead.stage = 'won' THEN
        RETURN target_contact;
    END IF;

    UPDATE vardaan.leads AS lead
    SET contact_id = target_contact, stage = 'won'
    WHERE lead.organization_id = tenant_id AND lead.id = lead_id;

    INSERT INTO vardaan.audit_events (
        organization_id, actor_membership_id, action, resource_type, resource_key, request_id
    ) VALUES (
        tenant_id, actor_id, 'lead.converted', 'lead', lead_id::text,
        coalesce(vardaan.context_uuid('vardaan.request_id'), gen_random_uuid())
    );

    RETURN target_contact;
END;
$$;

REVOKE ALL ON FUNCTION vardaan.convert_lead(uuid) FROM PUBLIC;
ALTER FUNCTION vardaan.convert_lead(uuid) OWNER TO vardaan_crm_command;
REVOKE CREATE ON SCHEMA vardaan FROM vardaan_crm_command;
GRANT EXECUTE ON FUNCTION vardaan.convert_lead(uuid) TO vardaan_runtime;
