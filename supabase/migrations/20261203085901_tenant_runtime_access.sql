-- The server authenticates the request before selecting this group role.
-- These roles are never assigned to Supabase API roles.
CREATE ROLE vardaan_runtime NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE vardaan_access NOLOGIN NOINHERIT NOBYPASSRLS;

GRANT vardaan_access TO CURRENT_USER;
GRANT USAGE, CREATE ON SCHEMA vardaan TO vardaan_access;
GRANT USAGE ON SCHEMA vardaan TO vardaan_runtime;

GRANT SELECT (id, disabled_at) ON vardaan.identities TO vardaan_access;
GRANT SELECT (id, archived_at) ON vardaan.organizations TO vardaan_access;
GRANT SELECT ON vardaan.memberships, vardaan.branch_memberships TO vardaan_access;
CREATE POLICY access_identities ON vardaan.identities FOR SELECT TO vardaan_access USING (true);
CREATE POLICY access_organizations ON vardaan.organizations FOR SELECT TO vardaan_access USING (true);
CREATE POLICY access_memberships ON vardaan.memberships FOR SELECT TO vardaan_access USING (true);
CREATE POLICY access_branch_memberships ON vardaan.branch_memberships FOR SELECT TO vardaan_access USING (true);

CREATE FUNCTION vardaan.context_uuid(setting_name text) RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
    SELECT CASE WHEN value ~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'
                THEN value::uuid END
    FROM (SELECT current_setting(setting_name, true) AS value) AS context;
$$;

CREATE FUNCTION vardaan.active_membership()
RETURNS TABLE (membership_id uuid, role_code text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT member.id, member.role_code
    FROM vardaan.memberships AS member
    JOIN vardaan.identities AS identity ON identity.id = member.identity_id
    JOIN vardaan.organizations AS org ON org.id = member.organization_id
    WHERE org.id = vardaan.context_uuid('vardaan.organization_id')
      AND identity.id = vardaan.context_uuid('vardaan.identity_id')
      AND identity.disabled_at IS NULL
      AND org.archived_at IS NULL
      AND member.revoked_at IS NULL;
$$;

CREATE FUNCTION vardaan.current_branch_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT assignment.branch_id
    FROM vardaan.branch_memberships AS assignment
    JOIN vardaan.active_membership() AS member ON member.membership_id = assignment.membership_id
    WHERE assignment.organization_id = vardaan.context_uuid('vardaan.organization_id')
      AND assignment.revoked_at IS NULL;
$$;

REVOKE ALL ON FUNCTION vardaan.context_uuid(text), vardaan.active_membership(),
    vardaan.current_branch_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vardaan.context_uuid(text) TO vardaan_access, vardaan_runtime;
ALTER FUNCTION vardaan.active_membership() OWNER TO vardaan_access;
ALTER FUNCTION vardaan.current_branch_ids() OWNER TO vardaan_access;
GRANT EXECUTE ON FUNCTION vardaan.active_membership(), vardaan.current_branch_ids() TO vardaan_runtime;
REVOKE CREATE ON SCHEMA vardaan FROM vardaan_access;

GRANT SELECT ON vardaan.organizations, vardaan.branches, vardaan.memberships,
    vardaan.branch_memberships, vardaan.contacts TO vardaan_runtime;
GRANT INSERT (organization_id, code, name, time_zone), UPDATE (code, name, time_zone)
    ON vardaan.branches TO vardaan_runtime;

CREATE POLICY organization_select ON vardaan.organizations FOR SELECT TO vardaan_runtime
    USING (id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND EXISTS (SELECT FROM vardaan.active_membership()));

CREATE POLICY own_membership_select ON vardaan.memberships FOR SELECT TO vardaan_runtime
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND id = (SELECT membership_id FROM vardaan.active_membership()));

CREATE POLICY own_branch_membership_select ON vardaan.branch_memberships FOR SELECT TO vardaan_runtime
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND membership_id = (SELECT membership_id FROM vardaan.active_membership())
       AND revoked_at IS NULL);

CREATE POLICY branch_select ON vardaan.branches FOR SELECT TO vardaan_runtime
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND archived_at IS NULL
       AND ((SELECT role_code FROM vardaan.active_membership()) = 'owner'
            OR id IN (SELECT vardaan.current_branch_ids())));

CREATE POLICY branch_insert ON vardaan.branches FOR INSERT TO vardaan_runtime
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND (SELECT role_code FROM vardaan.active_membership()) = 'owner');

CREATE POLICY branch_update ON vardaan.branches FOR UPDATE TO vardaan_runtime
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND archived_at IS NULL
       AND (SELECT role_code FROM vardaan.active_membership()) = 'owner')
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND (SELECT role_code FROM vardaan.active_membership()) = 'owner');

CREATE POLICY contact_select ON vardaan.contacts FOR SELECT TO vardaan_runtime
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND archived_at IS NULL
       AND EXISTS (SELECT FROM vardaan.active_membership()));
