ALTER TABLE vardaan.sales
    ADD COLUMN request_fingerprint bytea CHECK (octet_length(request_fingerprint) = 32);

CREATE UNIQUE INDEX sales_single_full_return_idx
    ON vardaan.sales (organization_id, reverses_sale_id) WHERE reverses_sale_id IS NOT NULL;

CREATE ROLE vardaan_pos NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT vardaan_pos TO CURRENT_USER;
GRANT USAGE, CREATE ON SCHEMA vardaan TO vardaan_pos;
GRANT CREATE ON SCHEMA vardaan TO vardaan_access;

CREATE FUNCTION vardaan.pos_branch_access(tenant_id uuid, candidate_branch uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT tenant_id = vardaan.context_uuid('vardaan.organization_id')
        AND EXISTS (
            SELECT FROM vardaan.active_membership() AS member
            JOIN vardaan.branches AS branch
              ON branch.organization_id = tenant_id AND branch.id = candidate_branch
            WHERE branch.archived_at IS NULL
              AND (member.role_code = 'owner'
                  OR (member.role_code IN ('manager', 'cashier')
                      AND candidate_branch IN (SELECT vardaan.current_branch_ids())))
        );
$$;

REVOKE ALL ON FUNCTION vardaan.pos_branch_access(uuid, uuid) FROM PUBLIC;
ALTER FUNCTION vardaan.pos_branch_access(uuid, uuid) OWNER TO vardaan_access;
REVOKE CREATE ON SCHEMA vardaan FROM vardaan_access;
GRANT EXECUTE ON FUNCTION vardaan.pos_branch_access(uuid, uuid) TO vardaan_runtime, vardaan_pos;
GRANT EXECUTE ON FUNCTION vardaan.active_membership(), vardaan.context_uuid(text) TO vardaan_pos;

GRANT SELECT (organization_id, id, branch_id, contact_id, posted_by, reverses_sale_id, currency,
    subtotal_minor, tax_minor, total_minor, sold_at, created_at) ON vardaan.sales TO vardaan_runtime;
GRANT SELECT (organization_id, id, sale_id, branch_id, currency, variant_id, item_name, quantity,
    unit_price_minor, net_minor, tax_minor, created_at) ON vardaan.sale_items TO vardaan_runtime;
GRANT SELECT ON vardaan.invoices TO vardaan_runtime;
GRANT SELECT (organization_id, id, sale_id, branch_id, currency, method, amount_minor, created_at)
    ON vardaan.sale_tenders TO vardaan_runtime;

CREATE POLICY pos_runtime_sale_read ON vardaan.sales FOR SELECT TO vardaan_runtime
    USING (vardaan.pos_branch_access(organization_id, branch_id));
CREATE POLICY pos_runtime_item_read ON vardaan.sale_items FOR SELECT TO vardaan_runtime
    USING (vardaan.pos_branch_access(organization_id, branch_id));
CREATE POLICY pos_runtime_invoice_read ON vardaan.invoices FOR SELECT TO vardaan_runtime
    USING (vardaan.pos_branch_access(organization_id, branch_id));
CREATE POLICY pos_runtime_tender_read ON vardaan.sale_tenders FOR SELECT TO vardaan_runtime
    USING (vardaan.pos_branch_access(organization_id, branch_id));

-- The command role sees the private snapshots and can append finalized records.
-- The only mutable business rows it can write are stock balances.
GRANT SELECT (id, default_currency) ON vardaan.organizations TO vardaan_pos;
GRANT SELECT (organization_id, id, name, archived_at) ON vardaan.products TO vardaan_pos;
GRANT SELECT (organization_id, id, product_id, currency, unit_price_minor, unit_cost_minor, archived_at)
    ON vardaan.variants TO vardaan_pos;
GRANT INSERT (organization_id, membership_id, branch_id, revoked_at) ON vardaan.branch_memberships TO vardaan_pos;
GRANT SELECT, INSERT ON vardaan.sales, vardaan.sale_items, vardaan.sale_tenders, vardaan.ledger_entries TO vardaan_pos;
GRANT INSERT ON vardaan.invoices, vardaan.stock_movements, vardaan.audit_events TO vardaan_pos;
GRANT SELECT, UPDATE (on_hand, updated_at) ON vardaan.stock_balances TO vardaan_pos;

CREATE POLICY pos_command_organization_read ON vardaan.organizations FOR SELECT TO vardaan_pos
    USING (id = vardaan.context_uuid('vardaan.organization_id') AND EXISTS (SELECT FROM vardaan.active_membership()));
CREATE POLICY pos_command_product_read ON vardaan.products FOR SELECT TO vardaan_pos
    USING (organization_id = vardaan.context_uuid('vardaan.organization_id'));
CREATE POLICY pos_command_variant_read ON vardaan.variants FOR SELECT TO vardaan_pos
    USING (organization_id = vardaan.context_uuid('vardaan.organization_id'));
CREATE POLICY pos_command_assigned_owner ON vardaan.branch_memberships FOR INSERT TO vardaan_pos
    WITH CHECK (vardaan.pos_branch_access(organization_id, branch_id)
        AND revoked_at IS NOT NULL
        AND membership_id = (SELECT membership_id FROM vardaan.active_membership() WHERE role_code = 'owner'));

CREATE POLICY pos_command_sale ON vardaan.sales FOR ALL TO vardaan_pos
    USING (vardaan.pos_branch_access(organization_id, branch_id))
    WITH CHECK (vardaan.pos_branch_access(organization_id, branch_id)
        AND posted_by = (SELECT membership_id FROM vardaan.active_membership()));
CREATE POLICY pos_command_item ON vardaan.sale_items FOR ALL TO vardaan_pos
    USING (vardaan.pos_branch_access(organization_id, branch_id))
    WITH CHECK (vardaan.pos_branch_access(organization_id, branch_id));
CREATE POLICY pos_command_invoice ON vardaan.invoices FOR INSERT TO vardaan_pos
    WITH CHECK (vardaan.pos_branch_access(organization_id, branch_id));
CREATE POLICY pos_command_tender ON vardaan.sale_tenders FOR ALL TO vardaan_pos
    USING (vardaan.pos_branch_access(organization_id, branch_id))
    WITH CHECK (vardaan.pos_branch_access(organization_id, branch_id));
CREATE POLICY pos_command_movement ON vardaan.stock_movements FOR INSERT TO vardaan_pos
    WITH CHECK (vardaan.pos_branch_access(organization_id, branch_id)
        AND sale_item_id IS NOT NULL AND reason IN ('sale', 'return'));
CREATE POLICY pos_command_balance ON vardaan.stock_balances FOR ALL TO vardaan_pos
    USING (vardaan.pos_branch_access(organization_id, branch_id))
    WITH CHECK (vardaan.pos_branch_access(organization_id, branch_id) AND on_hand >= 0);
CREATE POLICY pos_command_ledger ON vardaan.ledger_entries FOR ALL TO vardaan_pos
    USING (vardaan.pos_branch_access(organization_id, branch_id))
    WITH CHECK (vardaan.pos_branch_access(organization_id, branch_id) AND expense_id IS NULL);
CREATE POLICY pos_command_audit ON vardaan.audit_events FOR INSERT TO vardaan_pos
    WITH CHECK (organization_id = vardaan.context_uuid('vardaan.organization_id')
        AND actor_membership_id = (SELECT membership_id FROM vardaan.active_membership())
        AND action IN ('sale.posted', 'sale.returned') AND resource_type = 'sale');

CREATE FUNCTION vardaan.pos_write_documents(transaction_sale vardaan.sales, payment_method text, original_ledger_id uuid)
RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    item record;
    is_return boolean := transaction_sale.reverses_sale_id IS NOT NULL;
    direction integer := CASE WHEN is_return THEN 1 ELSE -1 END;
    movement_reason text := CASE WHEN is_return THEN 'return' ELSE 'sale' END;
    movement_delta numeric;
    event_key text := 'pos:' || transaction_sale.id::text;
BEGIN
    -- PostgreSQL locks and rechecks the guarded UPDATE after any concurrent
    -- change. All POS and multi-line receipt transactions take SKU locks in UUID order.
    FOR item IN
        SELECT id, variant_id, quantity FROM vardaan.sale_items
        WHERE organization_id = transaction_sale.organization_id AND sale_id = transaction_sale.id
        ORDER BY variant_id
    LOOP
        movement_delta := direction * item.quantity;
        UPDATE vardaan.stock_balances
        SET on_hand = on_hand + movement_delta, updated_at = greatest(updated_at, transaction_sale.sold_at)
        WHERE organization_id = transaction_sale.organization_id AND branch_id = transaction_sale.branch_id
          AND variant_id = item.variant_id AND on_hand + movement_delta >= 0;

        IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Insufficient saleable stock at this branch';
        END IF;

        INSERT INTO vardaan.stock_movements (
            organization_id, branch_id, variant_id, sale_item_id, request_key, quantity_delta, reason, occurred_at
        ) VALUES (
            transaction_sale.organization_id, transaction_sale.branch_id, item.variant_id, item.id,
            event_key || ':' || item.id::text, movement_delta, movement_reason, transaction_sale.sold_at
        );
    END LOOP;

    INSERT INTO vardaan.invoices (
        organization_id, sale_id, branch_id, currency, invoice_number, issued_at, document_kind
    ) VALUES (
        transaction_sale.organization_id, transaction_sale.id, transaction_sale.branch_id, transaction_sale.currency,
        CASE WHEN is_return THEN 'RET-' ELSE 'SALE-' END || transaction_sale.id::text,
        transaction_sale.sold_at, CASE WHEN is_return THEN 'credit_note' ELSE 'invoice' END
    );

    IF transaction_sale.total_minor > 0 THEN
        INSERT INTO vardaan.sale_tenders (
            organization_id, sale_id, branch_id, currency, method, amount_minor, request_key
        ) VALUES (
            transaction_sale.organization_id, transaction_sale.id, transaction_sale.branch_id,
            transaction_sale.currency, payment_method, transaction_sale.total_minor, event_key
        );

        INSERT INTO vardaan.ledger_entries (
            organization_id, branch_id, sale_id, reverses_entry_id, request_key,
            currency, amount_minor, posted_at, memo
        ) VALUES (
            transaction_sale.organization_id, transaction_sale.branch_id,
            CASE WHEN NOT is_return THEN transaction_sale.id END, original_ledger_id, event_key,
            transaction_sale.currency, -direction * transaction_sale.total_minor, transaction_sale.sold_at,
            CASE WHEN is_return THEN 'Manual POS refund' ELSE 'Manual POS sale' END
        );
    END IF;

    INSERT INTO vardaan.audit_events (organization_id, actor_membership_id, action, resource_type, resource_key, request_id)
    VALUES (
        transaction_sale.organization_id, transaction_sale.posted_by,
        CASE WHEN is_return THEN 'sale.returned' ELSE 'sale.posted' END, 'sale', transaction_sale.id::text,
        coalesce(vardaan.context_uuid('vardaan.request_id'), gen_random_uuid())
    );
END;
$$;

CREATE FUNCTION vardaan.post_sale(branch_id uuid, request_key text, items jsonb, method text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    tenant_id uuid := vardaan.context_uuid('vardaan.organization_id');
    request_branch ALIAS FOR $1;
    requested_key ALIAS FOR $2;
    actor record;
    sale_currency vardaan.currency_code;
    canonical_items jsonb;
    priced_items jsonb;
    entered_count integer;
    distinct_count integer;
    priced_count integer;
    subtotal numeric;
    fingerprint bytea;
    existing_sale vardaan.sales%ROWTYPE;
    new_sale vardaan.sales%ROWTYPE;
BEGIN
    IF NOT coalesce(vardaan.pos_branch_access(tenant_id, request_branch), false) THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An active POS branch assignment is required';
    END IF;
    IF requested_key IS NULL OR char_length(requested_key) NOT BETWEEN 1 AND 120
        OR requested_key <> btrim(requested_key)
        OR method IS NULL OR method NOT IN ('cash', 'card', 'upi', 'bank', 'other')
        OR jsonb_typeof(items) IS DISTINCT FROM 'array'
    THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid sale request';
    END IF;
    IF jsonb_array_length(items) NOT BETWEEN 1 AND 50 OR EXISTS (
        SELECT FROM jsonb_array_elements(items) AS cart(item)
        WHERE jsonb_typeof(item) IS DISTINCT FROM 'object'
            OR jsonb_typeof(item->'variantId') IS DISTINCT FROM 'string'
            OR jsonb_typeof(item->'quantity') IS DISTINCT FROM 'string'
            OR item->>'variantId' !~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'
            OR item->>'quantity' !~ '^[0-9]{1,12}([.][0-9]{1,6})?$'
    ) THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid sale items';
    END IF;

    WITH cart AS (
        SELECT (item->>'variantId')::uuid AS variant_id, trim_scale((item->>'quantity')::numeric) AS quantity
        FROM jsonb_array_elements(items) AS entry(item)
    )
    SELECT count(*), count(DISTINCT variant_id),
        jsonb_agg(jsonb_build_array(variant_id, quantity) ORDER BY variant_id)
    INTO entered_count, distinct_count, canonical_items
    FROM cart WHERE quantity > 0;

    IF entered_count <> jsonb_array_length(items) OR entered_count <> distinct_count THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Use positive quantities and one line per SKU';
    END IF;

    fingerprint := sha256(convert_to(jsonb_build_array('sale', request_branch, method, canonical_items)::text, 'UTF8'));
    PERFORM pg_advisory_xact_lock(hashtextextended(tenant_id::text || ':' || requested_key, 7406));

    SELECT existing.* INTO existing_sale FROM vardaan.sales AS existing
    WHERE existing.organization_id = tenant_id AND existing.request_key = requested_key;
    IF FOUND THEN
        IF existing_sale.request_fingerprint IS DISTINCT FROM fingerprint THEN
            RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'Idempotency key already used for a different POS request';
        END IF;
        RETURN existing_sale.id;
    END IF;

    SELECT * INTO STRICT actor FROM vardaan.active_membership();
    SELECT organization.default_currency INTO STRICT sale_currency
    FROM vardaan.organizations AS organization WHERE organization.id = tenant_id;

    -- Read a single retail/cost snapshot and calculate each line in integer minor units.
    WITH price_snapshot AS (
        SELECT variant.id AS variant_id, product.name AS item_name,
            (line->>1)::numeric AS quantity, variant.unit_price_minor,
            round((line->>1)::numeric * variant.unit_price_minor) AS net_minor,
            round((line->>1)::numeric * variant.unit_cost_minor) AS cost_minor
        FROM jsonb_array_elements(canonical_items) AS cart(line)
        JOIN vardaan.variants AS variant ON variant.organization_id = tenant_id
            AND variant.id = (line->>0)::uuid AND variant.archived_at IS NULL AND variant.currency = sale_currency
        JOIN vardaan.products AS product ON product.organization_id = variant.organization_id
            AND product.id = variant.product_id AND product.archived_at IS NULL
    )
    SELECT count(*), sum(net_minor), jsonb_agg(to_jsonb(price_snapshot) ORDER BY variant_id)
    INTO priced_count, subtotal, priced_items FROM price_snapshot;

    IF priced_count <> entered_count THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'One or more SKUs are unavailable in the organization currency';
    END IF;
    IF subtotal > 9223372036854775807 OR EXISTS (
        SELECT FROM jsonb_array_elements(priced_items) AS row(item)
        WHERE (item->>'cost_minor')::numeric > 9223372036854775807
    ) THEN
        RAISE EXCEPTION USING ERRCODE = '22003', MESSAGE = 'Sale total or cost exceeds the supported amount';
    END IF;

    -- Owners can operate any active branch. A revoked placeholder satisfies the sale FK
    -- without granting branch access after a later role change.
    IF actor.role_code = 'owner' THEN
        INSERT INTO vardaan.branch_memberships (organization_id, membership_id, branch_id, revoked_at)
        VALUES (tenant_id, actor.membership_id, request_branch, clock_timestamp()) ON CONFLICT DO NOTHING;
    END IF;

    INSERT INTO vardaan.sales (
        organization_id, branch_id, posted_by, request_key, request_fingerprint, currency,
        subtotal_minor, tax_minor, total_minor, sold_at
    ) VALUES (
        tenant_id, request_branch, actor.membership_id, requested_key, fingerprint, sale_currency,
        subtotal::bigint, 0, subtotal::bigint, clock_timestamp()
    ) RETURNING * INTO new_sale;

    INSERT INTO vardaan.sale_items (
        organization_id, sale_id, branch_id, currency, variant_id, item_name, quantity,
        unit_price_minor, net_minor, tax_minor, cost_minor
    )
    SELECT tenant_id, new_sale.id, request_branch, sale_currency, line.variant_id, line.item_name, line.quantity,
        line.unit_price_minor, line.net_minor, 0, line.cost_minor
    FROM jsonb_to_recordset(priced_items) AS line(
        variant_id uuid, item_name text, quantity numeric, unit_price_minor bigint, net_minor bigint, cost_minor bigint
    );

    PERFORM vardaan.pos_write_documents(new_sale, method, NULL);
    RETURN new_sale.id;
END;
$$;

CREATE FUNCTION vardaan.return_sale(sale_id uuid, request_key text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    tenant_id uuid := vardaan.context_uuid('vardaan.organization_id');
    original_id ALIAS FOR $1;
    requested_key ALIAS FOR $2;
    actor record;
    fingerprint bytea;
    original_sale vardaan.sales%ROWTYPE;
    existing_sale vardaan.sales%ROWTYPE;
    new_sale vardaan.sales%ROWTYPE;
    original_method text;
    original_ledger_id uuid;
BEGIN
    IF original_id IS NULL OR requested_key IS NULL OR char_length(requested_key) NOT BETWEEN 1 AND 120
        OR requested_key <> btrim(requested_key)
    THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid return request';
    END IF;

    SELECT * INTO actor FROM vardaan.active_membership();
    IF actor.role_code NOT IN ('owner', 'manager') OR actor.role_code IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'A branch manager or owner is required for returns';
    END IF;

    SELECT original.* INTO original_sale FROM vardaan.sales AS original
    WHERE original.organization_id = tenant_id AND original.id = original_id
      AND original.reverses_sale_id IS NULL AND original.request_fingerprint IS NOT NULL;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Sale is unavailable for return';
    END IF;

    fingerprint := sha256(convert_to(jsonb_build_array('return', original_id)::text, 'UTF8'));
    PERFORM pg_advisory_xact_lock(hashtextextended(tenant_id::text || ':' || requested_key, 7406));

    SELECT existing.* INTO existing_sale FROM vardaan.sales AS existing
    WHERE existing.organization_id = tenant_id AND existing.request_key = requested_key;
    IF FOUND THEN
        IF existing_sale.request_fingerprint IS DISTINCT FROM fingerprint THEN
            RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'Idempotency key already used for a different POS request';
        END IF;
        RETURN existing_sale.id;
    END IF;

    -- The per-source lock and unique index prevent multiple full returns, even
    -- when two operators use different request keys.
    PERFORM pg_advisory_xact_lock(7406, hashtext(tenant_id::text || ':' || original_id::text));
    IF EXISTS (
        SELECT FROM vardaan.sales AS reversal
        WHERE reversal.organization_id = tenant_id AND reversal.reverses_sale_id = original_id
    ) THEN
        RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'Sale has already been returned in full';
    END IF;

    IF actor.role_code = 'owner' THEN
        INSERT INTO vardaan.branch_memberships (organization_id, membership_id, branch_id, revoked_at)
        VALUES (tenant_id, actor.membership_id, original_sale.branch_id, clock_timestamp()) ON CONFLICT DO NOTHING;
    END IF;

    IF original_sale.total_minor > 0 THEN
        SELECT tender.method, ledger.id INTO STRICT original_method, original_ledger_id
        FROM vardaan.sale_tenders AS tender
        JOIN vardaan.ledger_entries AS ledger ON ledger.organization_id = tender.organization_id
            AND ledger.sale_id = tender.sale_id AND ledger.request_key = tender.request_key
        WHERE tender.organization_id = tenant_id AND tender.sale_id = original_sale.id;
    END IF;

    INSERT INTO vardaan.sales (
        organization_id, branch_id, posted_by, reverses_sale_id, request_key, request_fingerprint,
        currency, subtotal_minor, tax_minor, total_minor, sold_at
    ) VALUES (
        tenant_id, original_sale.branch_id, actor.membership_id, original_sale.id, requested_key, fingerprint,
        original_sale.currency, original_sale.subtotal_minor, original_sale.tax_minor, original_sale.total_minor,
        clock_timestamp()
    ) RETURNING * INTO new_sale;

    INSERT INTO vardaan.sale_items (
        organization_id, sale_id, branch_id, currency, variant_id, item_name, quantity,
        unit_price_minor, net_minor, tax_minor, cost_minor
    )
    SELECT tenant_id, new_sale.id, item.branch_id, item.currency, item.variant_id, item.item_name, item.quantity,
        item.unit_price_minor, item.net_minor, item.tax_minor, item.cost_minor
    FROM vardaan.sale_items AS item WHERE item.organization_id = tenant_id AND item.sale_id = original_sale.id;

    PERFORM vardaan.pos_write_documents(new_sale, original_method, original_ledger_id);
    RETURN new_sale.id;
END;
$$;

REVOKE ALL ON FUNCTION vardaan.post_sale(uuid, text, jsonb, text), vardaan.return_sale(uuid, text),
    vardaan.pos_write_documents(vardaan.sales, text, uuid) FROM PUBLIC;
ALTER FUNCTION vardaan.pos_write_documents(vardaan.sales, text, uuid) OWNER TO vardaan_pos;
ALTER FUNCTION vardaan.post_sale(uuid, text, jsonb, text) OWNER TO vardaan_pos;
ALTER FUNCTION vardaan.return_sale(uuid, text) OWNER TO vardaan_pos;
REVOKE CREATE ON SCHEMA vardaan FROM vardaan_pos;
GRANT EXECUTE ON FUNCTION vardaan.post_sale(uuid, text, jsonb, text), vardaan.return_sale(uuid, text) TO vardaan_runtime;
