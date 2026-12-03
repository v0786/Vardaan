BEGIN;

INSERT INTO vardaan.organizations (id, slug, display_name, country_code, time_zone, default_currency)
VALUES
    ('71000000-0000-0000-0000-000000000001', 'inventory-test-one', 'Inventory test one', 'IN', 'Asia/Kolkata', 'INR'),
    ('71000000-0000-0000-0000-000000000002', 'inventory-test-two', 'Inventory test two', 'IN', 'Asia/Kolkata', 'INR');

INSERT INTO vardaan.identities (id, issuer, subject)
SELECT ('72000000-0000-0000-0000-00000000000' || position)::uuid, 'test:inventory', role
FROM unnest(ARRAY['owner', 'manager', 'cashier', 'staff', 'foreign']) WITH ORDINALITY AS fixture(role, position);

INSERT INTO vardaan.memberships (organization_id, id, identity_id, role_code)
SELECT CASE role WHEN 'foreign' THEN '71000000-0000-0000-0000-000000000002'::uuid
                     ELSE '71000000-0000-0000-0000-000000000001'::uuid END,
    ('73000000-0000-0000-0000-00000000000' || position)::uuid,
    ('72000000-0000-0000-0000-00000000000' || position)::uuid,
    CASE role WHEN 'foreign' THEN 'owner' ELSE role END
FROM unnest(ARRAY['owner', 'manager', 'cashier', 'staff', 'foreign']) WITH ORDINALITY AS fixture(role, position);

INSERT INTO vardaan.branches (organization_id, id, code, name, time_zone)
VALUES
    ('71000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001', 'one', 'Assigned', 'Asia/Kolkata'),
    ('71000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000002', 'two', 'Unassigned', 'Asia/Kolkata'),
    ('71000000-0000-0000-0000-000000000002', '74000000-0000-0000-0000-000000000003', 'three', 'Foreign', 'Asia/Kolkata');

INSERT INTO vardaan.branch_memberships (organization_id, branch_id, membership_id)
SELECT '71000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001', id
FROM vardaan.memberships WHERE role_code IN ('manager', 'cashier', 'staff')
  AND organization_id = '71000000-0000-0000-0000-000000000001';

INSERT INTO vardaan.suppliers (organization_id, id, name)
VALUES ('71000000-0000-0000-0000-000000000002', '75000000-0000-0000-0000-000000000001', 'Foreign supplier');

SET LOCAL ROLE vardaan_runtime;
DO $$
DECLARE
    tenant_id constant uuid := '71000000-0000-0000-0000-000000000001';
    branch_id_allowed constant uuid := '74000000-0000-0000-0000-000000000001';
    branch_id_other constant uuid := '74000000-0000-0000-0000-000000000002';
    test_variant uuid;
    second_variant uuid;
    supplier_id uuid;
    order_id uuid;
    adjustment_id uuid;
    purchase_lines jsonb;
BEGIN
    PERFORM set_config('vardaan.request_id', '76000000-0000-0000-0000-000000000001', true);
    PERFORM set_config('vardaan.organization_id', tenant_id::text, true);
    PERFORM set_config('vardaan.identity_id', '72000000-0000-0000-0000-000000000001', true);

    test_variant := vardaan.create_catalog_item('Synthetic rice', 'rice-1', 'kg', 'INR', 4999, 1234);
    second_variant := vardaan.create_catalog_item('Synthetic lentils', 'lentil-1', 'kg', 'INR', 5999, NULL);
    supplier_id := vardaan.create_supplier('Synthetic supplier', 'supplier@example.invalid');
    PERFORM vardaan.adjust_stock(branch_id_other, test_variant, 10, 'adjustment', 'other-branch');

    PERFORM set_config('vardaan.identity_id', '72000000-0000-0000-0000-000000000002', true);
    IF EXISTS (SELECT FROM vardaan.stock_balances)
       OR NOT EXISTS (
           SELECT FROM vardaan.inventory_catalog(branch_id_allowed) AS catalog
           WHERE catalog.id = test_variant AND catalog.unit_cost_minor = 1234
       )
       OR EXISTS (SELECT FROM vardaan.inventory_catalog(branch_id_other)) THEN
        RAISE EXCEPTION 'Manager reads did not follow branch and cost scope';
    END IF;
    BEGIN
        PERFORM vardaan.adjust_stock(branch_id_other, test_variant, 10, 'adjustment', 'invalid-branch');
        RAISE EXCEPTION 'Manager adjusted stock in an unassigned branch';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    adjustment_id := vardaan.adjust_stock(branch_id_allowed, test_variant, 4.25, 'adjustment', 'adjustment-one');
    IF adjustment_id IS DISTINCT FROM vardaan.adjust_stock(
        branch_id_allowed, test_variant, 4.25, 'adjustment', 'adjustment-one'
    ) THEN
        RAISE EXCEPTION 'Matching adjustment replay did not return the original movement';
    END IF;
    BEGIN
        PERFORM vardaan.adjust_stock(branch_id_allowed, test_variant, 6, 'adjustment', 'adjustment-one');
        RAISE EXCEPTION 'Mismatched replay returned or applied a different adjustment';
    EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
    END;

    BEGIN
        PERFORM vardaan.adjust_stock(branch_id_allowed, test_variant, -5, 'adjustment', 'negative');
        RAISE EXCEPTION 'Negative stock adjustment succeeded';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    IF (SELECT on_hand FROM vardaan.stock_balances WHERE variant_id = test_variant) IS DISTINCT FROM 4.25::numeric
       OR (SELECT count(*) FROM vardaan.stock_movements) IS DISTINCT FROM 1::bigint THEN
        RAISE EXCEPTION 'Rejected or replayed adjustments changed the balances or journal';
    END IF;

    purchase_lines := jsonb_build_array(
        jsonb_build_object('variant_id', test_variant, 'quantity', '2.50', 'unit_cost_minor', '1234'),
        jsonb_build_object('variant_id', second_variant, 'quantity', '6', 'unit_cost_minor', '4021')
    );
    BEGIN
        PERFORM vardaan.create_purchase_order(
            branch_id_allowed, '75000000-0000-0000-0000-000000000001', 'foreign-po', 'INR', purchase_lines
        );
        RAISE EXCEPTION 'Foreign supplier accepted';
    EXCEPTION WHEN no_data_found THEN NULL;
    END;
    BEGIN
        PERFORM vardaan.create_purchase_order(
            branch_id_allowed, supplier_id, 'wrong-po', 'INR',
            purchase_lines || jsonb_build_array(jsonb_build_object(
                'variant_id', gen_random_uuid(), 'quantity', 1, 'unit_cost_minor', 10))
        );
        RAISE EXCEPTION 'Unavailable order line accepted';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    IF EXISTS (SELECT FROM vardaan.purchase_orders) OR EXISTS (SELECT FROM vardaan.purchase_items) THEN
        RAISE EXCEPTION 'Rejected order persisted partial records';
    END IF;

    order_id := vardaan.create_purchase_order(branch_id_allowed, supplier_id, 'PO-26-0001', 'INR', purchase_lines);
    IF vardaan.receive_purchase_order(order_id, 'receipt-one') IS DISTINCT FROM order_id THEN
        RAISE EXCEPTION 'Purchase receipt did not return the order ID';
    END IF;
    IF vardaan.receive_purchase_order(order_id, 'receipt-one') IS DISTINCT FROM order_id THEN
        RAISE EXCEPTION 'Purchase receipt replay did not return the original order ID';
    END IF;
    IF (SELECT count(*) FROM vardaan.purchase_items WHERE purchase_order_id = order_id) <> 2
       OR (SELECT status FROM vardaan.purchase_orders WHERE id = order_id) <> 'received'
       OR (SELECT on_hand FROM vardaan.stock_balances WHERE variant_id = test_variant) IS DISTINCT FROM 6.75::numeric
       OR (SELECT on_hand FROM vardaan.stock_balances WHERE variant_id = second_variant) IS DISTINCT FROM 6::numeric
       OR (SELECT count(*) FROM vardaan.stock_movements WHERE reason = 'receipt') <> 2 THEN
        RAISE EXCEPTION 'Purchase receipt did not atomically persist both balances and journal entries';
    END IF;
    BEGIN
        PERFORM vardaan.receive_purchase_order(order_id, 'receipt-again');
        RAISE EXCEPTION 'Previously received order could be received with another key';
    EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
    END;

    PERFORM set_config('vardaan.identity_id', '72000000-0000-0000-0000-000000000003', true);
    IF (SELECT count(*) FROM vardaan.variants WHERE unit_price_minor IN (4999, 5999)) <> 2
       OR (SELECT count(*) FROM vardaan.stock_balances) <> 2
       OR EXISTS (SELECT FROM vardaan.stock_movements) OR EXISTS (SELECT FROM vardaan.suppliers)
       OR EXISTS (SELECT FROM vardaan.purchase_orders) OR EXISTS (SELECT FROM vardaan.inventory_catalog(branch_id_allowed))
    THEN
        RAISE EXCEPTION 'Cashier catalogue or branch balance visibility was incorrect';
    END IF;
    BEGIN
        PERFORM unit_cost_minor FROM vardaan.variants;
        RAISE EXCEPTION 'Cashier could read a cost column directly';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        UPDATE vardaan.stock_balances SET on_hand = 0 WHERE variant_id = test_variant;
        RAISE EXCEPTION 'Cashier could update stock directly';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    PERFORM set_config('vardaan.identity_id', '72000000-0000-0000-0000-000000000004', true);
    IF EXISTS (SELECT id FROM vardaan.variants) OR EXISTS (SELECT FROM vardaan.stock_balances) THEN
        RAISE EXCEPTION 'Staff received inventory read access';
    END IF;
    PERFORM set_config('vardaan.identity_id', '72000000-0000-0000-0000-000000000005', true);
    IF EXISTS (SELECT id FROM vardaan.variants) OR EXISTS (SELECT FROM vardaan.stock_balances) THEN
        RAISE EXCEPTION 'Foreign owner received inventory access';
    END IF;
END;
$$;
RESET ROLE;

DO $$
BEGIN
    IF (SELECT count(*) FROM vardaan.audit_events WHERE request_id = '76000000-0000-0000-0000-000000000001') <> 7 THEN
        RAISE EXCEPTION 'Inventory audit events were missing or duplicated';
    END IF;
END;
$$;

ROLLBACK;
