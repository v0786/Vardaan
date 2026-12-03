-- Reconciles report snapshots against synthetic cross-branch figures.
BEGIN;

INSERT INTO vardaan.organizations (id, slug, display_name, country_code, time_zone, default_currency) VALUES
    ('71000000-0000-0000-0000-000000000001', 'report-fixture-a', 'Synthetic shop A', 'IN', 'Asia/Kolkata', 'INR'),
    ('71000000-0000-0000-0000-000000000002', 'report-fixture-b', 'Synthetic shop B', 'IN', 'Asia/Kolkata', 'INR');
INSERT INTO vardaan.identities (id, issuer, subject) VALUES
    ('72000000-0000-0000-0000-000000000001', 'urn:vardaan:report-test', 'owner'),
    ('72000000-0000-0000-0000-000000000002', 'urn:vardaan:report-test', 'manager'),
    ('72000000-0000-0000-0000-000000000003', 'urn:vardaan:report-test', 'accountant'),
    ('72000000-0000-0000-0000-000000000004', 'urn:vardaan:report-test', 'cashier'),
    ('72000000-0000-0000-0000-000000000005', 'urn:vardaan:report-test', 'foreign-owner'),
    ('72000000-0000-0000-0000-000000000006', 'urn:vardaan:report-test', 'manager-no-branch');
INSERT INTO vardaan.memberships (organization_id, id, identity_id, role_code) VALUES
    ('71000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', 'owner'),
    ('71000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000002', '72000000-0000-0000-0000-000000000002', 'manager'),
    ('71000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000003', '72000000-0000-0000-0000-000000000003', 'accountant'),
    ('71000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000004', '72000000-0000-0000-0000-000000000004', 'cashier'),
    ('71000000-0000-0000-0000-000000000002', '73000000-0000-0000-0000-000000000005', '72000000-0000-0000-0000-000000000005', 'owner'),
    ('71000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000006', '72000000-0000-0000-0000-000000000006', 'manager');
INSERT INTO vardaan.branches (organization_id, id, code, name, time_zone, archived_at) VALUES
    ('71000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001', 'india', 'India', 'Asia/Kolkata', NULL),
    ('71000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000002', 'utc', 'UTC', 'UTC', NULL),
    ('71000000-0000-0000-0000-000000000002', '74000000-0000-0000-0000-000000000003', 'external', 'External', 'Asia/Kolkata', NULL),
    ('71000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000004', 'archived', 'Archived', 'UTC', CURRENT_TIMESTAMP);
INSERT INTO vardaan.branch_memberships (organization_id, membership_id, branch_id) VALUES
    ('71000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001'),
    ('71000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000002'),
    ('71000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000002', '74000000-0000-0000-0000-000000000001'),
    ('71000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000003', '74000000-0000-0000-0000-000000000002'),
    ('71000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000004', '74000000-0000-0000-0000-000000000001');
INSERT INTO vardaan.contacts (organization_id, id, branch_id, display_name) VALUES
    ('71000000-0000-0000-0000-000000000001', '75000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001', 'Synthetic contact');
INSERT INTO vardaan.products (organization_id, id, name) VALUES
    ('71000000-0000-0000-0000-000000000001', '76000000-0000-0000-0000-000000000001', 'Synthetic product');
INSERT INTO vardaan.variants (organization_id, id, product_id, sku, unit_code, currency, archived_at) VALUES
    ('71000000-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000001', '76000000-0000-0000-0000-000000000001', 'REPORT-A', 'kg', 'INR', NULL),
    ('71000000-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000002', '76000000-0000-0000-0000-000000000001', 'REPORT-B', 'unit', 'INR', NULL),
    ('71000000-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000003', '76000000-0000-0000-0000-000000000001', 'REPORT-USD', 'unit', 'USD', NULL),
    ('71000000-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000004', '76000000-0000-0000-0000-000000000001', 'REPORT-ARCHIVED', 'unit', 'INR', CURRENT_TIMESTAMP);
INSERT INTO vardaan.stock_balances (organization_id, branch_id, variant_id, on_hand) VALUES
    ('71000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000001', 3),
    ('71000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000002', 0),
    ('71000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000002', '77000000-0000-0000-0000-000000000001', 0),
    ('71000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000003', 0),
    ('71000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000004', 0),
    ('71000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000004', '77000000-0000-0000-0000-000000000001', 0);

INSERT INTO vardaan.sales (
    organization_id, id, branch_id, posted_by, contact_id, reverses_sale_id, request_key, currency,
    subtotal_minor, tax_minor, total_minor, sold_at
)
SELECT '71000000-0000-0000-0000-000000000001', ('78000000-0000-0000-0000-00000000000' || sale.n)::uuid,
    ('74000000-0000-0000-0000-00000000000' || sale.branch)::uuid, '73000000-0000-0000-0000-000000000001',
    CASE WHEN sale.n IN (2, 3) THEN '75000000-0000-0000-0000-000000000001'::uuid END,
    CASE WHEN sale.n = 4 THEN '78000000-0000-0000-0000-000000000003'::uuid END,
    'report-fixture-' || sale.n, sale.currency, sale.subtotal, sale.tax, sale.subtotal + sale.tax, sale.sold_at::timestamptz
FROM (VALUES
    (1, 1, 'INR', 777, 0, '2026-12-01 18:29:59+00'),
    (2, 1, 'INR', 152, 7, '2026-12-01 18:30:00+00'),
    (3, 1, 'INR', 100, 3, '2026-12-02 12:00:00+00'),
    (4, 1, 'INR', 100, 3, '2026-12-02 12:01:00+00'),
    (5, 1, 'INR', 150, 0, '2026-12-02 18:30:00+00'),
    (6, 1, 'USD', 1000, 0, '2026-12-02 12:00:00+00'),
    (7, 2, 'INR', 64, 1, '2026-12-02 20:00:00+00')
) AS sale(n, branch, currency, subtotal, tax, sold_at);

INSERT INTO vardaan.sale_items (
    organization_id, sale_id, branch_id, currency, variant_id, item_name, quantity,
    unit_price_minor, net_minor, tax_minor, cost_minor
)
SELECT sale.organization_id, sale.id, sale.branch_id, sale.currency,
    ('77000000-0000-0000-0000-00000000000' || line.variant)::uuid, 'Synthetic product',
    line.quantity, line.price, sale.subtotal_minor, sale.tax_minor, line.cost
FROM (VALUES
    (1, 1, 1::numeric, 777, NULL),
    (2, 1, 1.5::numeric, 101, 77),
    (3, 2, 1::numeric, 100, 50),
    (4, 2, 1::numeric, 100, 50),
    (5, 1, 1::numeric, 150, NULL),
    (6, 3, 1::numeric, 1000, 400),
    (7, 1, 1::numeric, 64, 20)
) AS line(n, variant, quantity, price, cost)
JOIN vardaan.sales AS sale ON sale.id = ('78000000-0000-0000-0000-00000000000' || line.n)::uuid;

INSERT INTO vardaan.expenses (organization_id, id, branch_id, recorded_by, description, currency, amount_minor, spent_on)
VALUES ('71000000-0000-0000-0000-000000000001', '79000000-0000-0000-0000-000000000001',
    '74000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000001', 'Synthetic expense', 'INR', 45, '2026-12-02');

INSERT INTO vardaan.ledger_entries (organization_id, id, branch_id, sale_id, request_key, currency, amount_minor, posted_at, memo)
SELECT sale.organization_id, ('7a000000-0000-0000-0000-00000000000' || line.n)::uuid,
    sale.branch_id, sale.id, 'pos-report-fixture-' || line.n, sale.currency, sale.total_minor, sale.sold_at, 'Synthetic POS'
FROM (VALUES (1), (2), (3), (5), (6), (7)) AS line(n)
JOIN vardaan.sales AS sale ON sale.id = ('78000000-0000-0000-0000-00000000000' || line.n)::uuid;
INSERT INTO vardaan.ledger_entries (
    organization_id, branch_id, reverses_entry_id, request_key, currency, amount_minor, posted_at, memo
) VALUES (
    '71000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001',
    '7a000000-0000-0000-0000-000000000003', 'pos-report-fixture-return', 'INR', -103, '2026-12-02 12:01:00+00', 'Synthetic POS return'
);

INSERT INTO vardaan.ledger_entries (
    organization_id, branch_id, expense_id, request_key, currency, amount_minor, posted_at, business_date, posting_kind, memo
) VALUES
    ('71000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001',
        '79000000-0000-0000-0000-000000000001', 'report-fixture-expense', 'INR', -45, '2026-12-20 12:00:00+00', '2026-12-02', 'manual_expense', 'Synthetic expense'),
    ('71000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001',
        NULL, 'report-fixture-income', 'INR', 13, '2026-12-20 12:00:00+00', '2026-12-02', 'manual_income', 'Synthetic other income');

CREATE FUNCTION pg_temp.expect_report_error(statement text, expected_state text)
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

SET LOCAL ROLE vardaan_runtime;
SELECT set_config('vardaan.organization_id', '71000000-0000-0000-0000-000000000001', true);
SELECT set_config('vardaan.identity_id', '72000000-0000-0000-0000-000000000001', true);

DO $$
DECLARE
    report record;
BEGIN
    SELECT * INTO STRICT report FROM vardaan.business_report(NULL, '2026-12-02', '2026-12-02', 'INR');
    IF (report.net_revenue_minor, report.tax_minor, report.cogs_minor, report.gross_margin_minor,
        report.expense_minor, report.other_income_minor, report.net_cash_minor, report.sale_count,
        report.return_count, report.customers_seen, report.repeat_customers, report.low_stock_skus)
        IS DISTINCT FROM (216, 8, 97, 119, 45, 13, 192, 3, 1, 1, 1, 2)
    THEN RAISE EXCEPTION 'Unexpected all-branch report %', report; END IF;

    SELECT * INTO STRICT report FROM vardaan.business_report('74000000-0000-0000-0000-000000000001', '2026-12-02', '2026-12-02', 'INR');
    IF (report.net_revenue_minor, report.tax_minor, report.cogs_minor, report.gross_margin_minor, report.net_cash_minor, report.low_stock_skus)
        IS DISTINCT FROM (152, 7, 77, 75, 127, 1)
    THEN RAISE EXCEPTION 'Local date boundary or rounded cost snapshot failed: %', report; END IF;

    SELECT * INTO STRICT report FROM vardaan.business_report(NULL, '2026-12-03', '2026-12-03', 'INR');
    IF (report.net_revenue_minor, report.cogs_minor, report.gross_margin_minor, report.sale_count)
        IS DISTINCT FROM (150, NULL::numeric, NULL::numeric, 1)
    THEN RAISE EXCEPTION 'Missing COGS must remain unknown only when affected: %', report; END IF;

    SELECT * INTO STRICT report FROM vardaan.business_report(NULL, '2026-12-04', '2026-12-04', 'INR');
    IF (report.net_revenue_minor, report.cogs_minor, report.gross_margin_minor, report.sale_count, report.net_cash_minor)
        IS DISTINCT FROM (0, 0, 0, 0, 0)
    THEN RAISE EXCEPTION 'Empty report must return zero values: %', report; END IF;

    SELECT * INTO STRICT report FROM vardaan.business_report(NULL, '2026-12-02', '2026-12-02', 'USD');
    IF (report.net_revenue_minor, report.cogs_minor, report.gross_margin_minor, report.expense_minor,
        report.net_cash_minor, report.low_stock_skus) IS DISTINCT FROM (1000, 400, 600, 0, 1000, 1)
    THEN RAISE EXCEPTION 'Currencies were mixed: %', report; END IF;

    PERFORM pg_temp.expect_report_error(
        $statement$SELECT FROM vardaan.business_report(NULL, '2026-12-03', '2026-12-02', 'INR')$statement$, '22023');
    PERFORM pg_temp.expect_report_error(
        $statement$SELECT FROM vardaan.business_report(NULL, '2026-12-02', 'infinity', 'INR')$statement$, '22023');
    PERFORM pg_temp.expect_report_error(
        $statement$SELECT FROM vardaan.business_report(NULL, '2026-12-02', '2026-12-02', 'rs')$statement$, '22023');
    PERFORM pg_temp.expect_report_error(
        $statement$SELECT FROM vardaan.business_report('74000000-0000-0000-0000-000000000004', '2026-12-02', '2026-12-02', 'INR')$statement$, '42501');
END;
$$;

SELECT set_config('vardaan.identity_id', '72000000-0000-0000-0000-000000000002', true);
DO $$
BEGIN
    IF (SELECT net_revenue_minor FROM vardaan.business_report(NULL, '2026-12-02', '2026-12-02', 'INR')) <> 152 THEN
        RAISE EXCEPTION 'All-branch report exceeded manager branch assignments';
    END IF;
    PERFORM pg_temp.expect_report_error(
        $statement$SELECT FROM vardaan.business_report('74000000-0000-0000-0000-000000000002', '2026-12-02', '2026-12-02', 'INR')$statement$, '42501');
END;
$$;

SELECT set_config('vardaan.identity_id', '72000000-0000-0000-0000-000000000003', true);
DO $$
BEGIN
    IF (SELECT net_revenue_minor FROM vardaan.business_report(NULL, '2026-12-02', '2026-12-02', 'INR')) <> 64 THEN
        RAISE EXCEPTION 'Accountant report missed its assigned branch';
    END IF;
    PERFORM pg_temp.expect_report_error('SELECT cost_minor FROM vardaan.sale_items', '42501');
END;
$$;

DO $$
DECLARE
    actor_id text;
BEGIN
    FOREACH actor_id IN ARRAY ARRAY[
        '72000000-0000-0000-0000-000000000004',
        '72000000-0000-0000-0000-000000000005',
        '72000000-0000-0000-0000-000000000006'
    ] LOOP
        PERFORM set_config('vardaan.identity_id', actor_id, true);
        PERFORM pg_temp.expect_report_error(
            $statement$SELECT FROM vardaan.business_report(NULL, '2026-12-02', '2026-12-02', 'INR')$statement$, '42501');
    END LOOP;
END;
$$;

ROLLBACK;
