-- Run after all migrations on an isolated database. All writes are synthetic.
BEGIN;

CREATE FUNCTION pg_temp.expect_pos_error(statement text, expected_state text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    BEGIN
        EXECUTE statement;
    EXCEPTION WHEN OTHERS THEN
        IF SQLSTATE = expected_state THEN RETURN; END IF;
        RAISE;
    END;
    RAISE EXCEPTION 'Expected SQLSTATE % from %', expected_state, statement;
END;
$$;

INSERT INTO vardaan.organizations (id, slug, display_name, country_code, time_zone, default_currency) VALUES
    ('61000000-0000-0000-0000-000000000001', 'pos-fixture-a', 'Synthetic store A', 'IN', 'Asia/Kolkata', 'INR'),
    ('61000000-0000-0000-0000-000000000002', 'pos-fixture-b', 'Synthetic store B', 'IN', 'Asia/Kolkata', 'INR');
INSERT INTO vardaan.identities (id, issuer, subject) VALUES
    ('62000000-0000-0000-0000-000000000001', 'urn:vardaan:pos-test', 'owner'),
    ('62000000-0000-0000-0000-000000000002', 'urn:vardaan:pos-test', 'cashier'),
    ('62000000-0000-0000-0000-000000000003', 'urn:vardaan:pos-test', 'accountant'),
    ('62000000-0000-0000-0000-000000000004', 'urn:vardaan:pos-test', 'other-owner');
INSERT INTO vardaan.memberships (organization_id, id, identity_id, role_code) VALUES
    ('61000000-0000-0000-0000-000000000001', '63000000-0000-0000-0000-000000000001', '62000000-0000-0000-0000-000000000001', 'owner'),
    ('61000000-0000-0000-0000-000000000001', '63000000-0000-0000-0000-000000000002', '62000000-0000-0000-0000-000000000002', 'cashier'),
    ('61000000-0000-0000-0000-000000000001', '63000000-0000-0000-0000-000000000003', '62000000-0000-0000-0000-000000000003', 'accountant'),
    ('61000000-0000-0000-0000-000000000002', '63000000-0000-0000-0000-000000000004', '62000000-0000-0000-0000-000000000004', 'owner');
INSERT INTO vardaan.branches (organization_id, id, code, name, time_zone) VALUES
    ('61000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-000000000001', 'main', 'Main', 'Asia/Kolkata'),
    ('61000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-000000000002', 'secondary', 'Secondary', 'Asia/Kolkata'),
    ('61000000-0000-0000-0000-000000000002', '64000000-0000-0000-0000-000000000003', 'external', 'External', 'Asia/Kolkata');
INSERT INTO vardaan.branch_memberships (organization_id, membership_id, branch_id) VALUES
    ('61000000-0000-0000-0000-000000000001', '63000000-0000-0000-0000-000000000002', '64000000-0000-0000-0000-000000000001'),
    ('61000000-0000-0000-0000-000000000001', '63000000-0000-0000-0000-000000000003', '64000000-0000-0000-0000-000000000001');
INSERT INTO vardaan.products (organization_id, id, name)
VALUES ('61000000-0000-0000-0000-000000000001', '65000000-0000-0000-0000-000000000001', 'Synthetic produce');
INSERT INTO vardaan.variants (organization_id, id, product_id, sku, unit_code, currency, unit_price_minor, unit_cost_minor) VALUES
    ('61000000-0000-0000-0000-000000000001', '66000000-0000-0000-0000-000000000001', '65000000-0000-0000-0000-000000000001', 'VAR-A', 'kg', 'INR', 101, 51),
    ('61000000-0000-0000-0000-000000000001', '66000000-0000-0000-0000-000000000002', '65000000-0000-0000-0000-000000000001', 'VAR-B', 'unit', 'INR', 100, NULL),
    ('61000000-0000-0000-0000-000000000001', '66000000-0000-0000-0000-000000000003', '65000000-0000-0000-0000-000000000001', 'VAR-USD', 'unit', 'USD', 100, NULL);
INSERT INTO vardaan.stock_balances (organization_id, branch_id, variant_id, on_hand) VALUES
    ('61000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-000000000001', '66000000-0000-0000-0000-000000000001', 5),
    ('61000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-000000000001', '66000000-0000-0000-0000-000000000002', 1),
    ('61000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-000000000002', '66000000-0000-0000-0000-000000000001', 5);

SET LOCAL ROLE vardaan_runtime;
SELECT set_config('vardaan.organization_id', '61000000-0000-0000-0000-000000000001', true);
SELECT set_config('vardaan.identity_id', '62000000-0000-0000-0000-000000000002', true);

DO $$
DECLARE
    main_branch constant uuid := '64000000-0000-0000-0000-000000000001';
    secondary_branch constant uuid := '64000000-0000-0000-0000-000000000002';
    cart constant jsonb := '[{"variantId":"66000000-0000-0000-0000-000000000001","quantity":"1.500"},
        {"variantId":"66000000-0000-0000-0000-000000000002","quantity":"1"}]';
    result uuid;
BEGIN
    PERFORM pg_temp.expect_pos_error(
        format('SELECT vardaan.post_sale(%L,%L,%L,%L)', secondary_branch, 'wrong-branch', cart, 'cash'), '42501');
    PERFORM pg_temp.expect_pos_error(
        format('SELECT vardaan.post_sale(%L,%L,%L,%L)', main_branch, 'invalid-qty',
            '[{"variantId":"66000000-0000-0000-0000-000000000001","quantity":"1.0000001"}]', 'cash'), '22023');
    PERFORM pg_temp.expect_pos_error(
        format('SELECT vardaan.post_sale(%L,%L,%L,%L)', main_branch, 'wrong-currency',
            '[{"variantId":"66000000-0000-0000-0000-000000000003","quantity":"1"}]', 'cash'), '22023');
    PERFORM pg_temp.expect_pos_error(
        format('SELECT vardaan.post_sale(%L,%L,%L,%L)', main_branch, 'failed-stock',
            '[{"variantId":"66000000-0000-0000-0000-000000000001","quantity":"1"},
              {"variantId":"66000000-0000-0000-0000-000000000002","quantity":"2"}]', 'cash'), '23514');

    result := vardaan.post_sale(main_branch, 'sale-key', cart, 'cash');
    PERFORM set_config('vardaan.fixture_original_sale', result::text, true);
    IF result IS NULL OR result IS DISTINCT FROM vardaan.post_sale(main_branch, 'sale-key',
            '[{"variantId":"66000000-0000-0000-0000-000000000002","quantity":"1"},
              {"variantId":"66000000-0000-0000-0000-000000000001","quantity":"1.5"}]', 'cash')
        OR NOT EXISTS (SELECT FROM vardaan.sales WHERE id = result AND currency = 'INR' AND total_minor = 252 AND tax_minor = 0)
        OR (SELECT count(*) FROM vardaan.sale_items WHERE sale_id = result) <> 2
        OR (SELECT count(*) FROM vardaan.invoices WHERE sale_id = result AND document_kind = 'invoice') <> 1
        OR NOT EXISTS (SELECT FROM vardaan.sale_tenders WHERE sale_id = result AND method = 'cash' AND amount_minor = 252)
    THEN RAISE EXCEPTION 'Sale posting or canonical idempotency failed'; END IF;

    PERFORM pg_temp.expect_pos_error(
        format('SELECT vardaan.post_sale(%L,%L,%L,%L)', main_branch, 'sale-key', cart, 'upi'), '23505');
    PERFORM pg_temp.expect_pos_error('SELECT cost_minor FROM vardaan.sale_items', '42501');
    PERFORM pg_temp.expect_pos_error('UPDATE vardaan.sales SET total_minor = 1', '42501');
END;
$$;

RESET ROLE;
DO $$
BEGIN
    IF (SELECT on_hand FROM vardaan.stock_balances
        WHERE branch_id = '64000000-0000-0000-0000-000000000001' AND variant_id = '66000000-0000-0000-0000-000000000001') <> 3.5
        OR (SELECT on_hand FROM vardaan.stock_balances
        WHERE branch_id = '64000000-0000-0000-0000-000000000001' AND variant_id = '66000000-0000-0000-0000-000000000002') <> 0
        OR EXISTS (SELECT FROM vardaan.sales WHERE request_key = 'failed-stock')
        OR (SELECT count(*) FROM vardaan.stock_movements WHERE reason = 'sale' AND organization_id = '61000000-0000-0000-0000-000000000001') <> 2
        OR NOT EXISTS (SELECT FROM vardaan.ledger_entries WHERE amount_minor = 252)
        OR NOT EXISTS (SELECT FROM vardaan.sale_items WHERE cost_minor = 77)
    THEN RAISE EXCEPTION 'Sale stock or ledger was not written exactly once'; END IF;
END;
$$;

-- An owner without an assignment can post on another active branch.
SET LOCAL ROLE vardaan_runtime;
SELECT set_config('vardaan.identity_id', '62000000-0000-0000-0000-000000000001', true);
SELECT vardaan.post_sale('64000000-0000-0000-0000-000000000002', 'other-branch-key',
    '[{"variantId":"66000000-0000-0000-0000-000000000001","quantity":"1"}]', 'card');

SELECT set_config('vardaan.identity_id', '62000000-0000-0000-0000-000000000002', true);
DO $$
DECLARE
    original_id constant uuid := current_setting('vardaan.fixture_original_sale')::uuid;
    result uuid;
BEGIN
    IF (SELECT count(*) FROM vardaan.sales) <> 1 OR (SELECT count(*) FROM vardaan.invoices) <> 1 THEN
        RAISE EXCEPTION 'Cashier can see another branch sale';
    END IF;

    PERFORM pg_temp.expect_pos_error(
        format('SELECT vardaan.return_sale(%L,%L)', original_id, 'cashier-return'), '42501');
    PERFORM set_config('vardaan.identity_id', '62000000-0000-0000-0000-000000000001', true);
    result := vardaan.return_sale(original_id, 'return-key');
    IF result IS NULL OR result IS DISTINCT FROM vardaan.return_sale(original_id, 'return-key')
        OR NOT EXISTS (SELECT FROM vardaan.sales WHERE id = result AND reverses_sale_id = original_id AND total_minor = 252)
        OR NOT EXISTS (SELECT FROM vardaan.invoices WHERE sale_id = result AND document_kind = 'credit_note')
        OR NOT EXISTS (SELECT FROM vardaan.sale_tenders WHERE sale_id = result AND method = 'cash' AND amount_minor = 252)
    THEN RAISE EXCEPTION 'Full return or idempotency failed'; END IF;

    PERFORM pg_temp.expect_pos_error(
        format('SELECT vardaan.return_sale(%L,%L)', original_id, 'different-return-key'), '23505');
    PERFORM pg_temp.expect_pos_error(
        format('SELECT vardaan.return_sale(%L,%L)', result, 'return-of-return'), 'P0002');
END;
$$;

SELECT set_config('vardaan.identity_id', '62000000-0000-0000-0000-000000000003', true);
DO $$
BEGIN
    IF EXISTS (SELECT FROM vardaan.sales) OR EXISTS (SELECT FROM vardaan.invoices) THEN
        RAISE EXCEPTION 'Accountant can see Phase 06 POS rows';
    END IF;
END;
$$;

SELECT set_config('vardaan.identity_id', '62000000-0000-0000-0000-000000000004', true);
SELECT set_config('vardaan.organization_id', '61000000-0000-0000-0000-000000000002', true);
DO $$
BEGIN
    IF EXISTS (SELECT FROM vardaan.sales) OR EXISTS (SELECT FROM vardaan.sale_items)
        OR EXISTS (SELECT FROM vardaan.sale_tenders)
    THEN RAISE EXCEPTION 'Foreign owner can see Phase 06 POS rows'; END IF;
    PERFORM pg_temp.expect_pos_error(
        format('SELECT vardaan.return_sale(%L,%L)', current_setting('vardaan.fixture_original_sale'), 'foreign'), 'P0002');
END;
$$;

RESET ROLE;
DO $$
BEGIN
    IF (SELECT on_hand FROM vardaan.stock_balances
        WHERE branch_id = '64000000-0000-0000-0000-000000000001' AND variant_id = '66000000-0000-0000-0000-000000000001') <> 5
        OR (SELECT on_hand FROM vardaan.stock_balances
        WHERE branch_id = '64000000-0000-0000-0000-000000000001' AND variant_id = '66000000-0000-0000-0000-000000000002') <> 1
        OR (SELECT count(*) FROM vardaan.stock_movements WHERE reason = 'return' AND quantity_delta > 0 AND organization_id = '61000000-0000-0000-0000-000000000001') <> 2
        OR NOT EXISTS (
            SELECT FROM vardaan.ledger_entries AS credit
            JOIN vardaan.ledger_entries AS original ON original.organization_id = credit.organization_id
                AND original.id = credit.reverses_entry_id AND original.amount_minor = -credit.amount_minor
            WHERE credit.amount_minor = -252
        )
        OR (SELECT count(*) FROM vardaan.audit_events WHERE action = 'sale.returned' AND organization_id = '61000000-0000-0000-0000-000000000001') <> 1
        OR (SELECT count(DISTINCT invoice_number) FROM vardaan.invoices WHERE organization_id = '61000000-0000-0000-0000-000000000001') <> 3
        OR NOT EXISTS (SELECT FROM vardaan.branch_memberships
            WHERE membership_id = '63000000-0000-0000-0000-000000000001'
              AND branch_id = '64000000-0000-0000-0000-000000000002' AND revoked_at IS NOT NULL)
    THEN RAISE EXCEPTION 'Return did not restore stock, offset the ledger and audit once'; END IF;
END;
$$;

ROLLBACK;
