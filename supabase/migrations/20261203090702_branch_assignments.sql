ALTER TABLE vardaan.identities ADD COLUMN confirmed_address text;
GRANT SELECT (confirmed_address), UPDATE (confirmed_address) ON vardaan.identities TO vardaan_onboarding;
GRANT SELECT (organization_id, archived_at) ON vardaan.branches TO vardaan_onboarding;
GRANT SELECT ON vardaan.branch_memberships TO vardaan_onboarding;
GRANT UPDATE (revoked_at) ON vardaan.branch_memberships TO vardaan_onboarding;
GRANT INSERT (details) ON vardaan.audit_events TO vardaan_onboarding;
GRANT CREATE ON SCHEMA vardaan TO vardaan_onboarding;

CREATE POLICY onboarding_identity_email ON vardaan.identities FOR UPDATE TO vardaan_onboarding
    USING (id = vardaan.context_uuid('vardaan.identity_id') AND disabled_at IS NULL)
    WITH CHECK (id = vardaan.context_uuid('vardaan.identity_id') AND disabled_at IS NULL);

CREATE POLICY onboarding_assignment_read ON vardaan.branch_memberships
    FOR SELECT TO vardaan_onboarding USING (true);
CREATE POLICY onboarding_assignment_update ON vardaan.branch_memberships
    FOR UPDATE TO vardaan_onboarding
    USING (organization_id = vardaan.context_uuid('vardaan.organization_id'))
    WITH CHECK (organization_id = vardaan.context_uuid('vardaan.organization_id'));

CREATE FUNCTION vardaan.record_identity_email(email text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
    UPDATE vardaan.identities AS account
    SET confirmed_address = lower(trim(email))
    WHERE account.id = vardaan.context_uuid('vardaan.identity_id')
      AND account.disabled_at IS NULL
      AND char_length(email) BETWEEN 3 AND 254
      AND account.confirmed_address IS DISTINCT FROM lower(trim(email));
$$;

CREATE FUNCTION vardaan.organization_members()
RETURNS TABLE (id uuid, email text, role text, branch_ids uuid[])
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
    IF NOT EXISTS (SELECT FROM vardaan.active_membership() WHERE role_code = 'owner') THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An organization owner is required';
    END IF;

    RETURN QUERY
    SELECT member.id, account.confirmed_address, member.role_code,
           ARRAY(
               SELECT assignment.branch_id
               FROM vardaan.branch_memberships AS assignment
               JOIN vardaan.branches AS branch
                 ON (branch.organization_id, branch.id) = (assignment.organization_id, assignment.branch_id)
               WHERE (assignment.organization_id, assignment.membership_id) = (member.organization_id, member.id)
                 AND assignment.revoked_at IS NULL AND branch.archived_at IS NULL
               ORDER BY assignment.branch_id
           )
    FROM vardaan.memberships AS member
    JOIN vardaan.identities AS account ON account.id = member.identity_id
    WHERE member.organization_id = vardaan.context_uuid('vardaan.organization_id')
      AND member.revoked_at IS NULL AND account.disabled_at IS NULL
    ORDER BY account.confirmed_address, member.id;
END;
$$;

CREATE FUNCTION vardaan.set_branch_assignment(member_id uuid, branch_id uuid, enabled boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    tenant_id uuid := vardaan.context_uuid('vardaan.organization_id');
    actor_id uuid;
BEGIN
    SELECT membership_id INTO actor_id FROM vardaan.active_membership() WHERE role_code = 'owner';
    IF actor_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An organization owner is required';
    END IF;
    IF enabled IS NULL OR NOT EXISTS (
        SELECT FROM vardaan.memberships AS member
        JOIN vardaan.identities AS account ON account.id = member.identity_id
        WHERE (member.organization_id, member.id) = (tenant_id, member_id)
          AND member.revoked_at IS NULL AND account.disabled_at IS NULL AND member.role_code <> 'owner'
    ) OR NOT EXISTS (
        SELECT FROM vardaan.branches AS branch
        WHERE (branch.organization_id, branch.id) = (tenant_id, branch_id) AND branch.archived_at IS NULL
    ) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Member or branch is unavailable';
    END IF;

    IF enabled THEN
        INSERT INTO vardaan.branch_memberships AS assignment (organization_id, membership_id, branch_id)
        VALUES (tenant_id, member_id, branch_id)
        ON CONFLICT ON CONSTRAINT branch_memberships_pkey DO UPDATE
        SET revoked_at = NULL WHERE assignment.revoked_at IS NOT NULL;
    ELSE
        UPDATE vardaan.branch_memberships AS assignment SET revoked_at = statement_timestamp()
        WHERE (assignment.organization_id, assignment.membership_id, assignment.branch_id) =
              (tenant_id, member_id, set_branch_assignment.branch_id) AND assignment.revoked_at IS NULL;
    END IF;
    IF FOUND THEN
        INSERT INTO vardaan.audit_events (
            organization_id, actor_membership_id, action, resource_type, resource_key, request_id, details
        ) VALUES (
            tenant_id, actor_id, CASE WHEN enabled THEN 'branch_access.granted' ELSE 'branch_access.revoked' END,
            'membership', member_id::text,
            coalesce(vardaan.context_uuid('vardaan.request_id'), gen_random_uuid()),
            jsonb_build_object('branch_id', branch_id)
        );
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION vardaan.record_identity_email(text), vardaan.organization_members(),
    vardaan.set_branch_assignment(uuid, uuid, boolean) FROM PUBLIC;
ALTER FUNCTION vardaan.record_identity_email(text) OWNER TO vardaan_onboarding;
ALTER FUNCTION vardaan.organization_members() OWNER TO vardaan_onboarding;
ALTER FUNCTION vardaan.set_branch_assignment(uuid, uuid, boolean) OWNER TO vardaan_onboarding;
REVOKE CREATE ON SCHEMA vardaan FROM vardaan_onboarding;
GRANT EXECUTE ON FUNCTION vardaan.record_identity_email(text), vardaan.organization_members(),
    vardaan.set_branch_assignment(uuid, uuid, boolean) TO vardaan_runtime;

GRANT CREATE ON SCHEMA vardaan TO vardaan_onboarding;
CREATE FUNCTION vardaan.audit_module_export(resource text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    actor_id uuid;
BEGIN
    SELECT membership_id INTO actor_id FROM vardaan.active_membership()
    WHERE role_code IN ('owner', 'manager');
    IF actor_id IS NULL OR resource IS NULL OR resource NOT IN
        ('contacts', 'leads', 'activities', 'employees', 'attendance', 'leave') THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Export access is restricted';
    END IF;
    INSERT INTO vardaan.audit_events (
        organization_id, actor_membership_id, action, resource_type, resource_key, request_id
    ) VALUES (
        vardaan.context_uuid('vardaan.organization_id'), actor_id, 'module.exported', 'module',
        resource, coalesce(vardaan.context_uuid('vardaan.request_id'), gen_random_uuid())
    );
END;
$$;
REVOKE ALL ON FUNCTION vardaan.audit_module_export(text) FROM PUBLIC;
ALTER FUNCTION vardaan.audit_module_export(text) OWNER TO vardaan_onboarding;
REVOKE CREATE ON SCHEMA vardaan FROM vardaan_onboarding;
GRANT EXECUTE ON FUNCTION vardaan.audit_module_export(text) TO vardaan_runtime;
