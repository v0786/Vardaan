-- The private API maps verified identity, email and request ID to transaction context.
-- The runtime can execute these commands but cannot use the command owner directly.
CREATE ROLE vardaan_onboarding NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT vardaan_onboarding TO CURRENT_USER;
GRANT USAGE, CREATE ON SCHEMA vardaan TO vardaan_onboarding;

GRANT EXECUTE ON FUNCTION vardaan.context_uuid(text), vardaan.active_membership() TO vardaan_onboarding;
GRANT SELECT (id, issuer, subject, disabled_at), INSERT (issuer, subject)
    ON vardaan.identities TO vardaan_onboarding;
GRANT SELECT (id, display_name, archived_at),
    INSERT (slug, display_name, country_code, time_zone, default_currency)
    ON vardaan.organizations TO vardaan_onboarding;
GRANT SELECT (id, organization_id, identity_id, role_code, revoked_at),
    INSERT (organization_id, identity_id, role_code)
    ON vardaan.memberships TO vardaan_onboarding;
GRANT SELECT (id), INSERT (organization_id, code, name, time_zone)
    ON vardaan.branches TO vardaan_onboarding;
GRANT INSERT (organization_id, membership_id, branch_id)
    ON vardaan.branch_memberships TO vardaan_onboarding;
GRANT SELECT (id, organization_id, token_digest, email, role_code, issued_by, expires_at, accepted_at, revoked_at),
    INSERT (organization_id, token_digest, email, role_code, issued_by, expires_at),
    UPDATE (accepted_at) ON vardaan.invitations TO vardaan_onboarding;
GRANT SELECT (organization_id, feature_code, starts_at, ends_at, revoked_at)
    ON vardaan.entitlements TO vardaan_onboarding;
GRANT INSERT (organization_id, actor_membership_id, action, resource_type, resource_key, request_id)
    ON vardaan.audit_events TO vardaan_onboarding;

CREATE POLICY onboarding_identity_read ON vardaan.identities FOR SELECT TO vardaan_onboarding USING (true);
CREATE POLICY onboarding_identity_create ON vardaan.identities FOR INSERT TO vardaan_onboarding WITH CHECK (true);
CREATE POLICY onboarding_organization_read ON vardaan.organizations FOR SELECT TO vardaan_onboarding USING (true);
CREATE POLICY onboarding_organization_create ON vardaan.organizations FOR INSERT TO vardaan_onboarding WITH CHECK (true);
CREATE POLICY onboarding_membership_read ON vardaan.memberships FOR SELECT TO vardaan_onboarding USING (true);
CREATE POLICY onboarding_membership_create ON vardaan.memberships FOR INSERT TO vardaan_onboarding WITH CHECK (true);
CREATE POLICY onboarding_branch_read ON vardaan.branches FOR SELECT TO vardaan_onboarding USING (true);
CREATE POLICY onboarding_branch_create ON vardaan.branches FOR INSERT TO vardaan_onboarding WITH CHECK (true);
CREATE POLICY onboarding_branch_membership_create ON vardaan.branch_memberships
    FOR INSERT TO vardaan_onboarding WITH CHECK (true);
CREATE POLICY onboarding_invitation_read ON vardaan.invitations FOR SELECT TO vardaan_onboarding USING (true);
CREATE POLICY onboarding_invitation_create ON vardaan.invitations FOR INSERT TO vardaan_onboarding WITH CHECK (true);
CREATE POLICY onboarding_invitation_accept ON vardaan.invitations FOR UPDATE TO vardaan_onboarding
    USING (accepted_at IS NULL AND revoked_at IS NULL)
    WITH CHECK (accepted_at IS NOT NULL);
CREATE POLICY onboarding_entitlement_read ON vardaan.entitlements FOR SELECT TO vardaan_onboarding USING (true);
CREATE POLICY onboarding_audit_write ON vardaan.audit_events FOR INSERT TO vardaan_onboarding WITH CHECK (true);

CREATE FUNCTION vardaan.write_onboarding_audit(
    tenant_id uuid, actor_id uuid, event_action text, entity_type text, entity_id uuid
) RETURNS void
LANGUAGE sql SET search_path = pg_catalog AS $$
    INSERT INTO vardaan.audit_events (
        organization_id, actor_membership_id, action, resource_type, resource_key, request_id
    ) VALUES (
        tenant_id, actor_id, event_action, entity_type, entity_id::text,
        coalesce(vardaan.context_uuid('vardaan.request_id'), gen_random_uuid())
    );
$$;

CREATE FUNCTION vardaan.resolve_identity(verified_issuer text, verified_subject text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    new_identity uuid;
BEGIN
    IF verified_issuer IS NULL OR char_length(verified_issuer) NOT BETWEEN 1 AND 512
       OR verified_subject IS NULL OR char_length(verified_subject) NOT BETWEEN 1 AND 512 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid verified identity';
    END IF;

    INSERT INTO vardaan.identities (issuer, subject)
    VALUES (verified_issuer, verified_subject)
    ON CONFLICT (issuer, subject) DO NOTHING
    RETURNING id INTO new_identity;

    IF new_identity IS NULL THEN
        SELECT identity.id INTO new_identity
        FROM vardaan.identities AS identity
        WHERE identity.issuer = verified_issuer
          AND identity.subject = verified_subject
          AND identity.disabled_at IS NULL;
    END IF;
    RETURN new_identity;
END;
$$;

CREATE FUNCTION vardaan.list_organizations()
RETURNS TABLE (id uuid, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT org.id, org.display_name
    FROM vardaan.identities AS identity
    JOIN vardaan.memberships AS membership ON membership.identity_id = identity.id
    JOIN vardaan.organizations AS org ON org.id = membership.organization_id
    WHERE identity.id = vardaan.context_uuid('vardaan.identity_id')
      AND identity.disabled_at IS NULL
      AND membership.revoked_at IS NULL
      AND org.archived_at IS NULL
    ORDER BY org.display_name, org.id;
$$;

CREATE FUNCTION vardaan.create_organization(organization_name text, organization_slug text, branch_name text)
RETURNS TABLE (id uuid, name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    actor_identity uuid := vardaan.context_uuid('vardaan.identity_id');
    new_organization uuid;
    new_membership uuid;
    new_branch uuid;
BEGIN
    IF NOT EXISTS (
        SELECT FROM vardaan.identities AS identity
        WHERE identity.id = actor_identity AND identity.disabled_at IS NULL
    ) THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An active identity is required';
    END IF;
    IF organization_name IS NULL OR char_length(trim(organization_name)) NOT BETWEEN 1 AND 120
       OR organization_slug IS NULL OR char_length(organization_slug) NOT BETWEEN 3 AND 63
       OR organization_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
       OR branch_name IS NULL OR char_length(trim(branch_name)) NOT BETWEEN 1 AND 120 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid organization or branch';
    END IF;

    INSERT INTO vardaan.organizations (slug, display_name, country_code, time_zone, default_currency)
    VALUES (organization_slug, trim(organization_name), 'IN', 'Asia/Kolkata', 'INR')
    RETURNING organizations.id INTO new_organization;

    INSERT INTO vardaan.memberships (organization_id, identity_id, role_code)
    VALUES (new_organization, actor_identity, 'owner')
    RETURNING memberships.id INTO new_membership;

    INSERT INTO vardaan.branches (organization_id, code, name, time_zone)
    VALUES (new_organization, 'main', trim(branch_name), 'Asia/Kolkata')
    RETURNING branches.id INTO new_branch;

    INSERT INTO vardaan.branch_memberships (organization_id, membership_id, branch_id)
    VALUES (new_organization, new_membership, new_branch);

    PERFORM vardaan.write_onboarding_audit(new_organization, new_membership, 'organization.created', 'organization', new_organization);
    PERFORM vardaan.write_onboarding_audit(new_organization, new_membership, 'branch.created', 'branch', new_branch);
    RETURN QUERY SELECT new_organization, trim(organization_name);
END;
$$;

CREATE FUNCTION vardaan.create_invitation(invite_digest bytea, invite_email text, invite_role text)
RETURNS TABLE (id uuid, expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    tenant_id uuid := vardaan.context_uuid('vardaan.organization_id');
    actor_id uuid;
    invitation_id uuid;
    invitation_expiry timestamptz;
    canonical_email text := lower(trim(invite_email));
BEGIN
    SELECT member.membership_id INTO actor_id
    FROM vardaan.active_membership() AS member
    WHERE member.role_code = 'owner';
    IF actor_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An organization owner is required';
    END IF;
    IF invite_digest IS NULL OR octet_length(invite_digest) <> 32
       OR canonical_email IS NULL OR char_length(canonical_email) > 254
       OR canonical_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
       OR invite_role IS NULL OR invite_role NOT IN ('manager', 'cashier', 'accountant', 'staff') THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid staff invitation';
    END IF;

    INSERT INTO vardaan.invitations (
        organization_id, token_digest, email, role_code, issued_by, expires_at
    ) VALUES (
        tenant_id, invite_digest, canonical_email, invite_role, actor_id, statement_timestamp() + interval '7 days'
    )
    RETURNING invitations.id, invitations.expires_at INTO invitation_id, invitation_expiry;

    PERFORM vardaan.write_onboarding_audit(tenant_id, actor_id, 'invitation.created', 'invitation', invitation_id);
    RETURN QUERY SELECT invitation_id, invitation_expiry;
END;
$$;

CREATE FUNCTION vardaan.accept_invitation(invite_digest bytea, verified_email text)
RETURNS TABLE (id uuid, name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    actor_identity uuid := vardaan.context_uuid('vardaan.identity_id');
    invitation_id uuid;
    tenant_id uuid;
    tenant_name text;
    invitation_role text;
    new_membership uuid;
BEGIN
    IF NOT EXISTS (
        SELECT FROM vardaan.identities AS identity
        WHERE identity.id = actor_identity AND identity.disabled_at IS NULL
    ) THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An active identity is required';
    END IF;

    SELECT invite.id, invite.organization_id, org.display_name, invite.role_code
    INTO invitation_id, tenant_id, tenant_name, invitation_role
    FROM vardaan.invitations AS invite
    JOIN vardaan.organizations AS org ON org.id = invite.organization_id
    JOIN vardaan.memberships AS issuer
      ON issuer.organization_id = invite.organization_id AND issuer.id = invite.issued_by
    JOIN vardaan.identities AS issuer_identity ON issuer_identity.id = issuer.identity_id
    WHERE invite.token_digest = invite_digest
      AND invite.email = lower(trim(verified_email))
      AND invite.accepted_at IS NULL
      AND invite.revoked_at IS NULL
      AND invite.expires_at > statement_timestamp()
      AND org.archived_at IS NULL
      AND issuer.role_code = 'owner'
      AND issuer.revoked_at IS NULL
      AND issuer_identity.disabled_at IS NULL
    FOR UPDATE OF invite;

    IF invitation_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Invitation is unavailable';
    END IF;

    -- An invitation cannot reactivate a revoked membership or change any existing role.
    INSERT INTO vardaan.memberships (organization_id, identity_id, role_code)
    VALUES (tenant_id, actor_identity, invitation_role)
    ON CONFLICT (organization_id, identity_id) DO NOTHING
    RETURNING memberships.id INTO new_membership;
    IF new_membership IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Invitation is unavailable';
    END IF;

    UPDATE vardaan.invitations AS invite
    SET accepted_at = statement_timestamp()
    WHERE invite.organization_id = tenant_id AND invite.id = invitation_id;

    PERFORM vardaan.write_onboarding_audit(tenant_id, new_membership, 'invitation.accepted', 'invitation', invitation_id);
    RETURN QUERY SELECT tenant_id, tenant_name;
END;
$$;

CREATE FUNCTION vardaan.active_features()
RETURNS TABLE (feature_code text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT DISTINCT entitlement.feature_code
    FROM vardaan.entitlements AS entitlement
    WHERE entitlement.organization_id = vardaan.context_uuid('vardaan.organization_id')
      AND EXISTS (SELECT FROM vardaan.active_membership())
      AND entitlement.starts_at <= statement_timestamp()
      AND entitlement.ends_at > statement_timestamp()
      AND entitlement.revoked_at IS NULL
    ORDER BY entitlement.feature_code;
$$;

CREATE FUNCTION vardaan.audit_branch_write()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    actor_id uuid;
BEGIN
    SELECT member.membership_id INTO actor_id
    FROM vardaan.active_membership() AS member
    WHERE member.role_code = 'owner';
    IF actor_id IS NULL OR NEW.organization_id IS DISTINCT FROM vardaan.context_uuid('vardaan.organization_id') THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An organization owner is required';
    END IF;

    PERFORM vardaan.write_onboarding_audit(
        NEW.organization_id, actor_id,
        CASE WHEN TG_OP = 'INSERT' THEN 'branch.created' ELSE 'branch.updated' END,
        'branch', NEW.id
    );
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION vardaan.write_onboarding_audit(uuid, uuid, text, text, uuid),
    vardaan.resolve_identity(text, text), vardaan.list_organizations(),
    vardaan.create_organization(text, text, text), vardaan.create_invitation(bytea, text, text),
    vardaan.accept_invitation(bytea, text), vardaan.active_features(), vardaan.audit_branch_write()
    FROM PUBLIC;

CREATE TRIGGER audit_runtime_branch_write
AFTER INSERT OR UPDATE ON vardaan.branches
FOR EACH ROW WHEN (CURRENT_USER = 'vardaan_runtime')
EXECUTE FUNCTION vardaan.audit_branch_write();

ALTER FUNCTION vardaan.write_onboarding_audit(uuid, uuid, text, text, uuid) OWNER TO vardaan_onboarding;
ALTER FUNCTION vardaan.resolve_identity(text, text) OWNER TO vardaan_onboarding;
ALTER FUNCTION vardaan.list_organizations() OWNER TO vardaan_onboarding;
ALTER FUNCTION vardaan.create_organization(text, text, text) OWNER TO vardaan_onboarding;
ALTER FUNCTION vardaan.create_invitation(bytea, text, text) OWNER TO vardaan_onboarding;
ALTER FUNCTION vardaan.accept_invitation(bytea, text) OWNER TO vardaan_onboarding;
ALTER FUNCTION vardaan.active_features() OWNER TO vardaan_onboarding;
ALTER FUNCTION vardaan.audit_branch_write() OWNER TO vardaan_onboarding;
REVOKE CREATE ON SCHEMA vardaan FROM vardaan_onboarding;

GRANT EXECUTE ON FUNCTION vardaan.resolve_identity(text, text), vardaan.list_organizations(),
    vardaan.create_organization(text, text, text), vardaan.create_invitation(bytea, text, text),
    vardaan.accept_invitation(bytea, text), vardaan.active_features() TO vardaan_runtime;
