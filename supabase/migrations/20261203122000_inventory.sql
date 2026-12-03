ALTER TABLE vardaan.variants
    ADD COLUMN currency vardaan.currency_code NOT NULL DEFAULT 'INR',
    ADD COLUMN unit_price_minor vardaan.nonnegative_minor NOT NULL DEFAULT 0,
    ADD COLUMN unit_cost_minor vardaan.nonnegative_minor;

ALTER TABLE vardaan.stock_balances
    ADD CONSTRAINT stock_balance_nonnegative CHECK (on_hand >= 0);

CREATE TABLE vardaan.inventory_requests (
    organization_id uuid NOT NULL REFERENCES vardaan.organizations (id),
    request_key text NOT NULL,
    command text NOT NULL CHECK (command IN ('adjustment', 'receipt')),
    payload jsonb NOT NULL,
    result_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, request_key)
);
ALTER TABLE vardaan.inventory_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.inventory_requests FORCE ROW LEVEL SECURITY;

CREATE ROLE vardaan_inventory NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT vardaan_inventory TO CURRENT_USER;
GRANT USAGE, CREATE ON SCHEMA vardaan TO vardaan_inventory;
GRANT EXECUTE ON FUNCTION vardaan.context_uuid(text), vardaan.active_membership(),
    vardaan.current_branch_ids() TO vardaan_inventory;
GRANT SELECT (organization_id, id, archived_at) ON vardaan.branches TO vardaan_inventory;
CREATE POLICY inventory_command_branch ON vardaan.branches FOR SELECT TO vardaan_inventory
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id')) AND archived_at IS NULL);

CREATE FUNCTION vardaan.inventory_branch_access(branch uuid, allow_cashier boolean)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT EXISTS (
        SELECT FROM vardaan.branches AS location
        CROSS JOIN vardaan.active_membership() AS actor
        WHERE location.organization_id = vardaan.context_uuid('vardaan.organization_id')
          AND location.id = branch AND location.archived_at IS NULL
          AND (actor.role_code = 'owner'
            OR ((actor.role_code = 'manager' OR (allow_cashier AND actor.role_code = 'cashier'))
              AND location.id IN (SELECT vardaan.current_branch_ids())))
    );
$$;

CREATE FUNCTION vardaan.inventory_can_manage()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT EXISTS (
        SELECT FROM vardaan.active_membership() AS actor
        WHERE actor.role_code = 'owner'
           OR (actor.role_code = 'manager' AND EXISTS (
               SELECT FROM vardaan.branches AS location
               WHERE location.id IN (SELECT vardaan.current_branch_ids())
                 AND location.organization_id = vardaan.context_uuid('vardaan.organization_id')
                 AND location.archived_at IS NULL
           ))
    );
$$;
REVOKE ALL ON FUNCTION vardaan.inventory_branch_access(uuid, boolean), vardaan.inventory_can_manage() FROM PUBLIC;
ALTER FUNCTION vardaan.inventory_branch_access(uuid, boolean) OWNER TO vardaan_inventory;
ALTER FUNCTION vardaan.inventory_can_manage() OWNER TO vardaan_inventory;
GRANT EXECUTE ON FUNCTION vardaan.inventory_branch_access(uuid, boolean), vardaan.inventory_can_manage()
    TO vardaan_runtime;

GRANT SELECT ON vardaan.products TO vardaan_runtime;
GRANT SELECT (organization_id, id, product_id, sku, unit_code, currency, unit_price_minor, archived_at, created_at)
    ON vardaan.variants TO vardaan_runtime;
GRANT SELECT (organization_id, branch_id, variant_id, on_hand, updated_at, created_at)
    ON vardaan.stock_balances TO vardaan_runtime;
GRANT SELECT (organization_id, id, branch_id, variant_id, quantity_delta, reason, occurred_at, created_at)
    ON vardaan.stock_movements TO vardaan_runtime;
GRANT SELECT ON vardaan.suppliers, vardaan.purchase_orders, vardaan.purchase_items TO vardaan_runtime;

CREATE POLICY catalog_products_select ON vardaan.products FOR SELECT TO vardaan_runtime
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND archived_at IS NULL
       AND (SELECT role_code FROM vardaan.active_membership()) IN ('owner', 'manager', 'cashier'));
CREATE POLICY catalog_variants_select ON vardaan.variants FOR SELECT TO vardaan_runtime
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND archived_at IS NULL
       AND EXISTS (
           SELECT FROM vardaan.products AS product
           WHERE product.organization_id = variants.organization_id AND product.id = variants.product_id
       ));
CREATE POLICY stock_balance_select ON vardaan.stock_balances FOR SELECT TO vardaan_runtime
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND vardaan.inventory_branch_access(branch_id, true));
CREATE POLICY stock_movement_select ON vardaan.stock_movements FOR SELECT TO vardaan_runtime
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND vardaan.inventory_branch_access(branch_id, false));
CREATE POLICY suppliers_select ON vardaan.suppliers FOR SELECT TO vardaan_runtime
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND archived_at IS NULL AND (SELECT vardaan.inventory_can_manage()));
CREATE POLICY purchase_orders_select ON vardaan.purchase_orders FOR SELECT TO vardaan_runtime
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND vardaan.inventory_branch_access(branch_id, false));
CREATE POLICY purchase_items_select ON vardaan.purchase_items FOR SELECT TO vardaan_runtime
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND EXISTS (
           SELECT FROM vardaan.purchase_orders AS purchase
           WHERE purchase.organization_id = purchase_items.organization_id
             AND purchase.id = purchase_items.purchase_order_id
       ));

GRANT SELECT (organization_id, id, name, archived_at), INSERT (organization_id, name)
    ON vardaan.products TO vardaan_inventory;
GRANT SELECT (organization_id, id, product_id, sku, unit_code, currency, unit_price_minor, unit_cost_minor, archived_at),
    INSERT (organization_id, product_id, sku, unit_code, currency, unit_price_minor, unit_cost_minor)
    ON vardaan.variants TO vardaan_inventory;
GRANT SELECT (organization_id, id, archived_at), INSERT (organization_id, name, email)
    ON vardaan.suppliers TO vardaan_inventory;
GRANT SELECT (organization_id, id, branch_id, status), INSERT (organization_id, supplier_id, branch_id, order_number, currency, status),
    UPDATE (status) ON vardaan.purchase_orders TO vardaan_inventory;
GRANT SELECT (organization_id, id, purchase_order_id, variant_id, quantity),
    INSERT (organization_id, purchase_order_id, variant_id, currency, quantity, unit_cost_minor)
    ON vardaan.purchase_items TO vardaan_inventory;
GRANT SELECT (organization_id, branch_id, variant_id, on_hand),
    INSERT (organization_id, branch_id, variant_id, on_hand), UPDATE (on_hand, updated_at)
    ON vardaan.stock_balances TO vardaan_inventory;
GRANT INSERT (organization_id, id, branch_id, variant_id, request_key, quantity_delta, reason, occurred_at)
    ON vardaan.stock_movements TO vardaan_inventory;
GRANT SELECT, INSERT ON vardaan.inventory_requests TO vardaan_inventory;
GRANT INSERT (organization_id, actor_membership_id, action, resource_type, resource_key, request_id)
    ON vardaan.audit_events TO vardaan_inventory;

CREATE POLICY inventory_command_product ON vardaan.products FOR ALL TO vardaan_inventory
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id')))
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id')));
CREATE POLICY inventory_command_variant ON vardaan.variants FOR ALL TO vardaan_inventory
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id')))
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id')));
CREATE POLICY inventory_command_supplier ON vardaan.suppliers FOR ALL TO vardaan_inventory
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id')))
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id')));
CREATE POLICY inventory_command_order ON vardaan.purchase_orders FOR ALL TO vardaan_inventory
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND vardaan.inventory_branch_access(branch_id, false))
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND vardaan.inventory_branch_access(branch_id, false));
CREATE POLICY inventory_command_purchase_item ON vardaan.purchase_items FOR ALL TO vardaan_inventory
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id')))
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id')));
CREATE POLICY inventory_command_stock_balance ON vardaan.stock_balances FOR ALL TO vardaan_inventory
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND vardaan.inventory_branch_access(branch_id, false))
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND vardaan.inventory_branch_access(branch_id, false));
CREATE POLICY inventory_command_move ON vardaan.stock_movements FOR INSERT TO vardaan_inventory
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND vardaan.inventory_branch_access(branch_id, false));
CREATE POLICY inventory_command_request ON vardaan.inventory_requests FOR ALL TO vardaan_inventory
    USING (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id')))
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id')));
CREATE POLICY inventory_command_audit ON vardaan.audit_events FOR INSERT TO vardaan_inventory
    WITH CHECK (organization_id = (SELECT vardaan.context_uuid('vardaan.organization_id'))
       AND actor_membership_id = (SELECT membership_id FROM vardaan.active_membership()));

CREATE FUNCTION vardaan.inventory_audit(tenant uuid, event text, entity_type text, entity_id uuid)
RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    INSERT INTO vardaan.audit_events (organization_id, actor_membership_id, action, resource_type, resource_key, request_id)
    SELECT tenant, member.membership_id, event, entity_type, entity_id::text,
        coalesce(vardaan.context_uuid('vardaan.request_id'), gen_random_uuid())
    FROM vardaan.active_membership() AS member WHERE member.role_code IN ('owner', 'manager');
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An active inventory manager is required';
    END IF;
END;
$$;

CREATE FUNCTION vardaan.inventory_catalog(branch uuid)
RETURNS TABLE (id uuid, product_id uuid, name text, sku text, unit_code text, currency text,
               unit_price_minor bigint, unit_cost_minor bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT variant.id, product.id, product.name, variant.sku, variant.unit_code, variant.currency::text,
        variant.unit_price_minor::bigint, variant.unit_cost_minor::bigint
    FROM vardaan.variants AS variant
    JOIN vardaan.products AS product ON product.organization_id = variant.organization_id
      AND product.id = variant.product_id
    WHERE variant.organization_id = vardaan.context_uuid('vardaan.organization_id')
      AND variant.archived_at IS NULL AND product.archived_at IS NULL
      AND vardaan.inventory_branch_access(branch, false)
    ORDER BY product.name, variant.sku;
$$;

CREATE FUNCTION vardaan.create_catalog_item(name text, sku text, unit text, currency text, price_minor bigint, cost_minor bigint)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    tenant uuid := vardaan.context_uuid('vardaan.organization_id');
    new_product uuid;
    new_variant uuid;
BEGIN
    IF NOT vardaan.inventory_can_manage() THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An authorized inventory manager is required';
    END IF;
    IF trim(name) IS NULL OR char_length(trim(name)) NOT BETWEEN 1 AND 120
       OR trim(sku) IS NULL OR char_length(trim(sku)) NOT BETWEEN 1 AND 64
       OR trim(unit) IS NULL OR char_length(trim(unit)) NOT BETWEEN 1 AND 24
       OR currency IS NULL OR currency !~ '^[A-Z]{3}$'
       OR price_minor IS NULL OR price_minor < 0 OR cost_minor < 0 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid catalogue item';
    END IF;

    INSERT INTO vardaan.products (organization_id, name)
    VALUES (tenant, trim(name)) RETURNING products.id INTO new_product;
    INSERT INTO vardaan.variants (organization_id, product_id, sku, unit_code, currency, unit_price_minor, unit_cost_minor)
    VALUES (tenant, new_product, trim(sku), trim(unit), currency, price_minor, cost_minor)
    RETURNING variants.id INTO new_variant;
    PERFORM vardaan.inventory_audit(tenant, 'catalog.item_created', 'variant', new_variant);
    RETURN new_variant;
END;
$$;

CREATE FUNCTION vardaan.inventory_apply_delta(tenant uuid, branch uuid, variant uuid, delta numeric)
RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    INSERT INTO vardaan.stock_balances (organization_id, branch_id, variant_id, on_hand)
    VALUES (tenant, branch, variant, 0)
    ON CONFLICT (organization_id, branch_id, variant_id) DO NOTHING;

    UPDATE vardaan.stock_balances AS balance
    SET on_hand = balance.on_hand + delta, updated_at = statement_timestamp()
    WHERE balance.organization_id = tenant AND balance.branch_id = branch AND balance.variant_id = variant
      AND balance.on_hand + delta >= 0;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Insufficient stock for adjustment';
    END IF;
END;
$$;

-- NULL indicates a new key; a matching replay returns the previously committed result.
CREATE FUNCTION vardaan.inventory_claim_request(tenant uuid, key text, requested_command text,
    requested_payload jsonb, new_result uuid)
RETURNS uuid
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    prior vardaan.inventory_requests%ROWTYPE;
BEGIN
    IF key IS NULL OR char_length(trim(key)) NOT BETWEEN 1 AND 128 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid inventory request key';
    END IF;
    INSERT INTO vardaan.inventory_requests (organization_id, request_key, command, payload, result_id)
    VALUES (tenant, key, requested_command, requested_payload, new_result)
    ON CONFLICT (organization_id, request_key) DO NOTHING;
    IF FOUND THEN RETURN NULL; END IF;

    SELECT request.* INTO STRICT prior FROM vardaan.inventory_requests AS request
    WHERE request.organization_id = tenant AND request.request_key = key;
    IF prior.command IS DISTINCT FROM requested_command OR prior.payload IS DISTINCT FROM requested_payload THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Inventory request key already used for a different command';
    END IF;
    RETURN prior.result_id;
END;
$$;

CREATE FUNCTION vardaan.adjust_stock(branch uuid, variant uuid, delta numeric, reason text, key text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    tenant uuid := vardaan.context_uuid('vardaan.organization_id');
    movement uuid := gen_random_uuid();
    replay uuid;
BEGIN
    IF NOT vardaan.inventory_branch_access(branch, false) THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Inventory branch is unavailable';
    END IF;
    IF variant IS NULL OR delta IS NULL OR delta = 0 OR reason IS DISTINCT FROM 'adjustment' THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid stock adjustment';
    END IF;
    PERFORM delta::vardaan.units;
    replay := vardaan.inventory_claim_request(
        tenant, key, 'adjustment', jsonb_build_array(branch, variant, delta, reason), movement
    );
    IF replay IS NOT NULL THEN RETURN replay; END IF;

    IF NOT EXISTS (
        SELECT FROM vardaan.variants AS sku
        JOIN vardaan.products AS product ON product.organization_id = sku.organization_id AND product.id = sku.product_id
        WHERE sku.organization_id = tenant AND sku.id = variant AND sku.archived_at IS NULL AND product.archived_at IS NULL
    ) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Catalogue item is unavailable';
    END IF;

    PERFORM vardaan.inventory_apply_delta(tenant, branch, variant, delta);
    INSERT INTO vardaan.stock_movements (organization_id, id, branch_id, variant_id, request_key, quantity_delta, reason, occurred_at)
    VALUES (tenant, movement, branch, variant, 'inventory-adjust:' || key, delta, reason, statement_timestamp());
    PERFORM vardaan.inventory_audit(tenant, 'inventory.stock_adjusted', 'stock_movement', movement);
    RETURN movement;
END;
$$;

CREATE FUNCTION vardaan.create_supplier(name text, email text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    tenant uuid := vardaan.context_uuid('vardaan.organization_id');
    new_supplier uuid;
BEGIN
    IF NOT vardaan.inventory_can_manage() THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An authorized inventory manager is required';
    END IF;
    IF trim(name) IS NULL OR char_length(trim(name)) NOT BETWEEN 1 AND 120
       OR char_length(email) > 254 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid supplier';
    END IF;

    INSERT INTO vardaan.suppliers (organization_id, name, email)
    VALUES (tenant, trim(name), nullif(trim(email), '')) RETURNING suppliers.id INTO new_supplier;
    PERFORM vardaan.inventory_audit(tenant, 'inventory.supplier_created', 'supplier', new_supplier);
    RETURN new_supplier;
END;
$$;

CREATE FUNCTION vardaan.create_purchase_order(branch uuid, supplier uuid, order_number text, currency text, items jsonb)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    tenant uuid := vardaan.context_uuid('vardaan.organization_id');
    new_order uuid;
    inserted_items integer;
BEGIN
    IF NOT vardaan.inventory_branch_access(branch, false) THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Inventory branch is unavailable';
    END IF;
    IF trim(order_number) IS NULL OR char_length(trim(order_number)) NOT BETWEEN 1 AND 64
       OR currency IS NULL OR currency !~ '^[A-Z]{3}$'
       OR items IS NULL OR jsonb_typeof(items) <> 'array' THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid purchase order';
    END IF;
    IF jsonb_array_length(items) NOT BETWEEN 1 AND 100 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Expected 1–100 purchase order items';
    END IF;
    IF NOT EXISTS (
        SELECT FROM vardaan.suppliers AS seller
        WHERE seller.organization_id = tenant AND seller.id = supplier AND seller.archived_at IS NULL
    ) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Supplier is unavailable';
    END IF;
    IF (
        SELECT count(DISTINCT line.variant_id)
        FROM jsonb_to_recordset(items) AS line(variant_id uuid)
    ) <> jsonb_array_length(items) THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Each purchase order item must have a unique variant';
    END IF;

    INSERT INTO vardaan.purchase_orders (organization_id, branch_id, supplier_id, order_number, currency, status)
    VALUES (tenant, branch, supplier, trim(order_number), currency, 'ordered') RETURNING purchase_orders.id INTO new_order;
    INSERT INTO vardaan.purchase_items (organization_id, purchase_order_id, variant_id, currency, quantity, unit_cost_minor)
    SELECT tenant, new_order, line.variant_id, create_purchase_order.currency, line.quantity, line.unit_cost_minor
    FROM jsonb_to_recordset(items) AS line(variant_id uuid, quantity numeric, unit_cost_minor bigint)
    JOIN vardaan.variants AS variant ON variant.organization_id = tenant AND variant.id = line.variant_id
    JOIN vardaan.products AS product ON product.organization_id = tenant AND product.id = variant.product_id
    WHERE variant.archived_at IS NULL AND product.archived_at IS NULL
      AND line.quantity > 0 AND line.unit_cost_minor >= 0;
    GET DIAGNOSTICS inserted_items = ROW_COUNT;
    IF inserted_items <> jsonb_array_length(items) THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'One or more purchase order lines are invalid or unavailable';
    END IF;

    PERFORM vardaan.inventory_audit(tenant, 'inventory.purchase_order_created', 'purchase_order', new_order);
    RETURN new_order;
END;
$$;

CREATE FUNCTION vardaan.receive_purchase_order(order_id uuid, key text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    tenant uuid := vardaan.context_uuid('vardaan.organization_id');
    receiving_branch uuid;
    order_status text;
    replay uuid;
    line record;
BEGIN
    SELECT purchase.branch_id, purchase.status INTO receiving_branch, order_status
    FROM vardaan.purchase_orders AS purchase
    WHERE purchase.organization_id = tenant AND purchase.id = order_id
    FOR UPDATE OF purchase;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Purchase order is unavailable';
    END IF;
    replay := vardaan.inventory_claim_request(tenant, key, 'receipt', jsonb_build_array(order_id), order_id);
    IF replay IS NOT NULL THEN RETURN replay; END IF;
    IF order_status <> 'ordered' THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Purchase order is not open for receipt';
    END IF;

    FOR line IN
        SELECT item.id, item.variant_id, item.quantity
        FROM vardaan.purchase_items AS item
        WHERE item.organization_id = tenant AND item.purchase_order_id = order_id
        ORDER BY item.variant_id, item.id
    LOOP
        PERFORM vardaan.inventory_apply_delta(tenant, receiving_branch, line.variant_id, line.quantity);
        INSERT INTO vardaan.stock_movements (organization_id, id, branch_id, variant_id, request_key, quantity_delta, reason, occurred_at)
        VALUES (tenant, gen_random_uuid(), receiving_branch, line.variant_id,
            'inventory-receipt:' || line.id::text, line.quantity, 'receipt', statement_timestamp());
    END LOOP;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Purchase order has no receivable lines';
    END IF;

    UPDATE vardaan.purchase_orders AS purchase SET status = 'received'
    WHERE purchase.organization_id = tenant AND purchase.id = order_id;
    PERFORM vardaan.inventory_audit(tenant, 'inventory.purchase_order_received', 'purchase_order', order_id);
    RETURN order_id;
END;
$$;

REVOKE ALL ON FUNCTION vardaan.inventory_audit(uuid, text, text, uuid),
    vardaan.inventory_apply_delta(uuid, uuid, uuid, numeric),
    vardaan.inventory_claim_request(uuid, text, text, jsonb, uuid),
    vardaan.inventory_catalog(uuid),
    vardaan.create_catalog_item(text, text, text, text, bigint, bigint),
    vardaan.adjust_stock(uuid, uuid, numeric, text, text), vardaan.create_supplier(text, text),
    vardaan.create_purchase_order(uuid, uuid, text, text, jsonb),
    vardaan.receive_purchase_order(uuid, text) FROM PUBLIC;

ALTER FUNCTION vardaan.inventory_audit(uuid, text, text, uuid) OWNER TO vardaan_inventory;
ALTER FUNCTION vardaan.inventory_apply_delta(uuid, uuid, uuid, numeric) OWNER TO vardaan_inventory;
ALTER FUNCTION vardaan.inventory_claim_request(uuid, text, text, jsonb, uuid) OWNER TO vardaan_inventory;
ALTER FUNCTION vardaan.inventory_catalog(uuid) OWNER TO vardaan_inventory;
ALTER FUNCTION vardaan.create_catalog_item(text, text, text, text, bigint, bigint) OWNER TO vardaan_inventory;
ALTER FUNCTION vardaan.adjust_stock(uuid, uuid, numeric, text, text) OWNER TO vardaan_inventory;
ALTER FUNCTION vardaan.create_supplier(text, text) OWNER TO vardaan_inventory;
ALTER FUNCTION vardaan.create_purchase_order(uuid, uuid, text, text, jsonb) OWNER TO vardaan_inventory;
ALTER FUNCTION vardaan.receive_purchase_order(uuid, text) OWNER TO vardaan_inventory;
REVOKE CREATE ON SCHEMA vardaan FROM vardaan_inventory;

GRANT EXECUTE ON FUNCTION vardaan.inventory_catalog(uuid),
    vardaan.create_catalog_item(text, text, text, text, bigint, bigint),
    vardaan.adjust_stock(uuid, uuid, numeric, text, text), vardaan.create_supplier(text, text),
    vardaan.create_purchase_order(uuid, uuid, text, text, jsonb),
    vardaan.receive_purchase_order(uuid, text) TO vardaan_runtime;
