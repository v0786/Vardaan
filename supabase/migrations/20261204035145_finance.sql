ALTER TABLE vardaan.ledger_entries
    ADD COLUMN business_date date,
    ADD COLUMN posting_kind text,
    ADD CONSTRAINT ledger_manual_posting_shape CHECK (
        posting_kind IS NULL OR (
            business_date IS NOT NULL AND sale_id IS NULL AND reverses_entry_id IS NULL
            AND ((posting_kind = 'manual_income' AND expense_id IS NULL AND amount_minor > 0)
              OR (posting_kind = 'manual_expense' AND expense_id IS NOT NULL AND amount_minor < 0))
        )
    );
CREATE INDEX ledger_entries_branch_business_date_idx
    ON vardaan.ledger_entries (organization_id, branch_id, business_date) WHERE business_date IS NOT NULL;
CREATE UNIQUE INDEX ledger_manual_expense_once_idx
    ON vardaan.ledger_entries (organization_id, expense_id) WHERE posting_kind = 'manual_expense';

CREATE TABLE vardaan.finance_requests (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    request_key text NOT NULL,
    payload jsonb NOT NULL,
    result_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, request_key)
);
ALTER TABLE vardaan.finance_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.finance_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON vardaan.finance_requests FROM PUBLIC;

CREATE ROLE vardaan_finance NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT vardaan_finance TO CURRENT_USER;
GRANT USAGE, CREATE ON SCHEMA vardaan TO vardaan_finance;
GRANT EXECUTE ON FUNCTION vardaan.context_uuid(text), vardaan.active_membership(),
    vardaan.current_branch_ids() TO vardaan_finance;
GRANT SELECT (organization_id, id, archived_at, time_zone) ON vardaan.branches TO vardaan_finance;
CREATE POLICY finance_command_branch ON vardaan.branches FOR SELECT TO vardaan_finance
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id')) AND archived_at IS NULL);

CREATE FUNCTION vardaan.finance_branch_access(tenant_id uuid, branch_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT EXISTS (
        SELECT FROM vardaan.branches AS branch
        CROSS JOIN vardaan.active_membership() AS actor
        WHERE branch.organization_id = finance_branch_access.tenant_id
          AND branch.organization_id = vardaan.context_uuid('vardaan.organization_id')
          AND branch.id = finance_branch_access.branch_id
          AND branch.archived_at IS NULL
          AND (actor.role_code = 'owner' OR
              (actor.role_code IN ('manager', 'accountant') AND branch.id IN (SELECT vardaan.current_branch_ids())))
    );
$$;
REVOKE ALL ON FUNCTION vardaan.finance_branch_access(uuid, uuid) FROM PUBLIC;
ALTER FUNCTION vardaan.finance_branch_access(uuid, uuid) OWNER TO vardaan_finance;
GRANT EXECUTE ON FUNCTION vardaan.finance_branch_access(uuid, uuid) TO vardaan_runtime;

GRANT SELECT ON vardaan.expenses, vardaan.ledger_entries TO vardaan_runtime;
CREATE POLICY expenses_finance_select ON vardaan.expenses FOR SELECT TO vardaan_runtime
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND vardaan.finance_branch_access(organization_id, branch_id));
CREATE POLICY ledger_finance_select ON vardaan.ledger_entries FOR SELECT TO vardaan_runtime
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND vardaan.finance_branch_access(organization_id, branch_id));

GRANT SELECT, INSERT ON vardaan.finance_requests TO vardaan_finance;
GRANT INSERT (organization_id, id, branch_id, recorded_by, description, currency, amount_minor, spent_on)
    ON vardaan.expenses TO vardaan_finance;
GRANT INSERT (organization_id, id, branch_id, expense_id, request_key, currency, amount_minor,
    posted_at, memo, business_date, posting_kind) ON vardaan.ledger_entries TO vardaan_finance;
GRANT INSERT (organization_id, actor_membership_id, action, resource_type, resource_key, request_id)
    ON vardaan.audit_events TO vardaan_finance;

CREATE POLICY finance_command_request ON vardaan.finance_requests FOR ALL TO vardaan_finance
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id')))
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id')));
CREATE POLICY finance_command_expense ON vardaan.expenses FOR INSERT TO vardaan_finance
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND vardaan.finance_branch_access(organization_id, branch_id)
       AND recorded_by = (SELECT membership_id FROM vardaan.active_membership()));
CREATE POLICY finance_command_ledger ON vardaan.ledger_entries FOR INSERT TO vardaan_finance
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND vardaan.finance_branch_access(organization_id, branch_id)
       AND posting_kind IN ('manual_income', 'manual_expense'));
CREATE POLICY finance_command_audit ON vardaan.audit_events FOR INSERT TO vardaan_finance
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND actor_membership_id = (SELECT membership_id FROM vardaan.active_membership()));

CREATE FUNCTION vardaan.finance_audit(tenant uuid, event text, entity_type text, entity_id uuid)
RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    INSERT INTO vardaan.audit_events (organization_id, actor_membership_id, action, resource_type, resource_key, request_id)
    SELECT tenant, member.membership_id, event, entity_type, entity_id::text,
        coalesce(vardaan.context_uuid('vardaan.request_id'), gen_random_uuid())
    FROM vardaan.active_membership() AS member
    WHERE member.role_code IN ('owner', 'manager', 'accountant');

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An active Finance actor is required';
    END IF;
END;
$$;

CREATE FUNCTION vardaan.post_manual_finance(
    branch uuid, description text, currency text, amount_minor bigint, business_date date, key text, kind text
) RETURNS uuid
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    tenant uuid := vardaan.context_uuid('vardaan.organization_id');
    actor_id uuid;
    expense_id uuid;
    entry_id uuid := gen_random_uuid();
    new_result uuid;
    request_payload jsonb;
    prior_request vardaan.finance_requests%ROWTYPE;
    posting_description text := trim(description);
BEGIN
    IF NOT vardaan.finance_branch_access(tenant, branch) THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Finance branch is unavailable';
    END IF;
    IF kind IS NULL OR kind NOT IN ('manual_expense', 'manual_income')
       OR posting_description IS NULL OR char_length(posting_description) NOT BETWEEN 1 AND 500
       OR currency IS NULL OR currency !~ '^[A-Z]{3}$'
       OR amount_minor IS NULL OR amount_minor <= 0
       OR business_date IS NULL OR business_date NOT BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
       OR key IS NULL OR char_length(trim(key)) NOT BETWEEN 1 AND 128 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid Finance posting';
    END IF;

    IF kind = 'manual_expense' THEN
        expense_id := gen_random_uuid();
    END IF;
    new_result := coalesce(expense_id, entry_id);
    request_payload := jsonb_build_array(kind, branch, posting_description, currency, amount_minor, business_date);
    INSERT INTO vardaan.finance_requests (organization_id, request_key, payload, result_id)
    VALUES (tenant, key, request_payload, new_result)
    ON CONFLICT (organization_id, request_key) DO NOTHING;
    IF NOT FOUND THEN
        SELECT prior.* INTO STRICT prior_request
        FROM vardaan.finance_requests AS prior
        WHERE prior.organization_id = tenant AND prior.request_key = key;
        IF prior_request.payload IS DISTINCT FROM request_payload THEN
            RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Finance request key already used for a different posting';
        END IF;
        RETURN prior_request.result_id;
    END IF;

    IF expense_id IS NOT NULL THEN
        SELECT membership_id INTO STRICT actor_id FROM vardaan.active_membership();
        INSERT INTO vardaan.expenses (organization_id, id, branch_id, recorded_by, description, currency, amount_minor, spent_on)
        VALUES (tenant, expense_id, branch, actor_id, posting_description, currency, amount_minor, business_date);
    END IF;

    INSERT INTO vardaan.ledger_entries (
        organization_id, id, branch_id, expense_id, request_key, currency, amount_minor,
        posted_at, memo, business_date, posting_kind
    )
    VALUES (tenant, entry_id, branch, expense_id, 'finance:' || key, currency,
        CASE WHEN expense_id IS NOT NULL THEN -amount_minor ELSE amount_minor END,
        statement_timestamp(), posting_description, business_date, kind);

    IF expense_id IS NOT NULL THEN
        PERFORM vardaan.finance_audit(tenant, 'finance.expense_recorded', 'expense', expense_id);
    ELSE
        PERFORM vardaan.finance_audit(tenant, 'finance.income_recorded', 'ledger_entry', entry_id);
    END IF;
    RETURN new_result;
END;
$$;

CREATE FUNCTION vardaan.record_expense(branch uuid, description text, currency text, amount_minor bigint, business_date date, key text)
RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT vardaan.post_manual_finance(branch, description, currency, amount_minor, business_date, key, 'manual_expense');
$$;

CREATE FUNCTION vardaan.record_income(branch uuid, description text, currency text, amount_minor bigint, business_date date, key text)
RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT vardaan.post_manual_finance(branch, description, currency, amount_minor, business_date, key, 'manual_income');
$$;

CREATE FUNCTION vardaan.audit_finance_export(branch uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    tenant uuid := vardaan.context_uuid('vardaan.organization_id');
BEGIN
    IF branch IS NOT NULL THEN
        IF NOT vardaan.finance_branch_access(tenant, branch) THEN
            RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Finance branch is unavailable';
        END IF;
        PERFORM vardaan.finance_audit(tenant, 'finance.ledger_exported', 'branch', branch);
    ELSE
        IF NOT EXISTS (
            SELECT FROM vardaan.branches AS location
            WHERE location.organization_id = tenant AND vardaan.finance_branch_access(tenant, location.id)
        ) THEN
            RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'No Finance branches are available';
        END IF;
        PERFORM vardaan.finance_audit(tenant, 'finance.ledger_exported', 'organization', tenant);
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION vardaan.finance_audit(uuid, text, text, uuid),
    vardaan.post_manual_finance(uuid, text, text, bigint, date, text, text),
    vardaan.record_expense(uuid, text, text, bigint, date, text),
    vardaan.record_income(uuid, text, text, bigint, date, text),
    vardaan.audit_finance_export(uuid) FROM PUBLIC;
ALTER FUNCTION vardaan.finance_audit(uuid, text, text, uuid) OWNER TO vardaan_finance;
ALTER FUNCTION vardaan.post_manual_finance(uuid, text, text, bigint, date, text, text) OWNER TO vardaan_finance;
ALTER FUNCTION vardaan.record_expense(uuid, text, text, bigint, date, text) OWNER TO vardaan_finance;
ALTER FUNCTION vardaan.record_income(uuid, text, text, bigint, date, text) OWNER TO vardaan_finance;
ALTER FUNCTION vardaan.audit_finance_export(uuid) OWNER TO vardaan_finance;
REVOKE CREATE ON SCHEMA vardaan FROM vardaan_finance;
GRANT EXECUTE ON FUNCTION vardaan.record_expense(uuid, text, text, bigint, date, text),
    vardaan.record_income(uuid, text, text, bigint, date, text),
    vardaan.audit_finance_export(uuid) TO vardaan_runtime;
