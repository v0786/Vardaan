CREATE ROLE vardaan_insight NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT vardaan_insight TO CURRENT_USER;
GRANT USAGE, CREATE ON SCHEMA vardaan TO vardaan_insight;
GRANT EXECUTE ON FUNCTION vardaan.context_uuid(text), vardaan.active_membership(),
    vardaan.finance_branch_access(uuid, uuid) TO vardaan_insight;

GRANT SELECT (organization_id, id, time_zone, archived_at) ON vardaan.branches TO vardaan_insight;
GRANT SELECT (organization_id, id, branch_id, currency, contact_id, reverses_sale_id, subtotal_minor, tax_minor, sold_at)
    ON vardaan.sales TO vardaan_insight;
GRANT SELECT (organization_id, id, sale_id, branch_id, currency, cost_minor) ON vardaan.sale_items TO vardaan_insight;
GRANT SELECT (organization_id, branch_id, currency, amount_minor, spent_on) ON vardaan.expenses TO vardaan_insight;
GRANT SELECT (organization_id, branch_id, currency, amount_minor, business_date, posted_at, posting_kind)
    ON vardaan.ledger_entries TO vardaan_insight;
GRANT SELECT (organization_id, branch_id, variant_id, on_hand) ON vardaan.stock_balances TO vardaan_insight;
GRANT SELECT (organization_id, id, product_id, archived_at, currency) ON vardaan.variants TO vardaan_insight;
GRANT SELECT (organization_id, id, archived_at) ON vardaan.products TO vardaan_insight;

CREATE POLICY insight_branch_read ON vardaan.branches FOR SELECT TO vardaan_insight
    USING (vardaan.finance_branch_access(organization_id, id));
CREATE POLICY insight_sale_read ON vardaan.sales FOR SELECT TO vardaan_insight
    USING (vardaan.finance_branch_access(organization_id, branch_id));
CREATE POLICY insight_sale_item_read ON vardaan.sale_items FOR SELECT TO vardaan_insight
    USING (vardaan.finance_branch_access(organization_id, branch_id));
CREATE POLICY insight_expense_read ON vardaan.expenses FOR SELECT TO vardaan_insight
    USING (vardaan.finance_branch_access(organization_id, branch_id));
CREATE POLICY insight_ledger_read ON vardaan.ledger_entries FOR SELECT TO vardaan_insight
    USING (vardaan.finance_branch_access(organization_id, branch_id));
CREATE POLICY insight_balance_read ON vardaan.stock_balances FOR SELECT TO vardaan_insight
    USING (vardaan.finance_branch_access(organization_id, branch_id));
CREATE POLICY insight_variant_read ON vardaan.variants FOR SELECT TO vardaan_insight
    USING (organization_id = vardaan.context_uuid('vardaan.organization_id') AND archived_at IS NULL);
CREATE POLICY insight_product_read ON vardaan.products FOR SELECT TO vardaan_insight
    USING (organization_id = vardaan.context_uuid('vardaan.organization_id') AND archived_at IS NULL);

CREATE FUNCTION vardaan.business_report(branch_id uuid, start_on date, end_on date, currency text)
RETURNS TABLE (
    net_revenue_minor numeric, tax_minor numeric, cogs_minor numeric, gross_margin_minor numeric,
    expense_minor numeric, other_income_minor numeric, net_cash_minor numeric, sale_count bigint,
    return_count bigint, customers_seen bigint, repeat_customers bigint, low_stock_skus bigint
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    tenant_id uuid := vardaan.context_uuid('vardaan.organization_id');
    requested_branch ALIAS FOR $1;
    report_currency ALIAS FOR $4;
    actor_role text;
BEGIN
    IF start_on IS NULL OR end_on IS NULL OR start_on > end_on
        OR start_on < date '0001-01-01' OR end_on > date '9999-12-31'
        OR report_currency IS NULL OR report_currency !~ '^[A-Z]{3}$'
    THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Use a valid business date range and currency';
    END IF;

    SELECT member.role_code INTO actor_role FROM vardaan.active_membership() AS member;
    IF actor_role IS NULL OR actor_role NOT IN ('owner', 'manager', 'accountant')
        OR (requested_branch IS NOT NULL
            AND vardaan.finance_branch_access(tenant_id, requested_branch) IS DISTINCT FROM true)
        OR (actor_role <> 'owner' AND NOT EXISTS (SELECT FROM vardaan.branches AS branch WHERE branch.organization_id = tenant_id))
    THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An active finance branch assignment is required';
    END IF;

    RETURN QUERY
    WITH branch_dates AS MATERIALIZED (
        SELECT branch.id,
            start_on::timestamp AT TIME ZONE branch.time_zone AS first_instant,
            (end_on + 1)::timestamp AT TIME ZONE branch.time_zone AS last_instant
        FROM vardaan.branches AS branch
        WHERE branch.organization_id = tenant_id AND branch.archived_at IS NULL
          AND (requested_branch IS NULL OR branch.id = requested_branch)
    ),
    scoped_sales AS MATERIALIZED (
        SELECT sale.id, sale.branch_id, sale.contact_id, sale.subtotal_minor, sale.tax_minor,
            CASE WHEN sale.reverses_sale_id IS NULL THEN 1 ELSE -1 END AS direction
        FROM vardaan.sales AS sale
        JOIN branch_dates AS branch ON branch.id = sale.branch_id
        WHERE sale.organization_id = tenant_id AND sale.currency = report_currency
          AND sale.sold_at >= branch.first_instant AND sale.sold_at < branch.last_instant
    ),
    sold AS (
        SELECT coalesce(sum(sale.direction * sale.subtotal_minor::numeric), 0) AS revenue,
            coalesce(sum(sale.direction * sale.tax_minor::numeric), 0) AS taxes,
            count(*) FILTER (WHERE sale.direction = 1) AS sales,
            count(*) FILTER (WHERE sale.direction = -1) AS returns
        FROM scoped_sales AS sale
    ),
    costed AS (
        SELECT CASE WHEN count(*) FILTER (WHERE line.id IS NOT NULL AND line.cost_minor IS NULL) > 0
            THEN NULL ELSE coalesce(sum(sale.direction * line.cost_minor::numeric), 0) END AS cogs
        FROM scoped_sales AS sale
        JOIN vardaan.sale_items AS line ON line.organization_id = tenant_id AND line.sale_id = sale.id
            AND line.branch_id = sale.branch_id AND line.currency = report_currency
    ),
    spent AS (
        SELECT coalesce(sum(expense.amount_minor), 0) AS total
        FROM vardaan.expenses AS expense
        JOIN branch_dates AS branch ON branch.id = expense.branch_id
        WHERE expense.organization_id = tenant_id AND expense.currency = report_currency
          AND expense.spent_on BETWEEN start_on AND end_on
    ),
    cash AS (
        SELECT coalesce(sum(entry.amount_minor), 0) AS total,
            coalesce(sum(entry.amount_minor) FILTER (WHERE entry.posting_kind = 'manual_income'), 0) AS other_income
        FROM vardaan.ledger_entries AS entry
        JOIN branch_dates AS branch ON branch.id = entry.branch_id
        WHERE entry.organization_id = tenant_id AND entry.currency = report_currency
          AND (entry.business_date BETWEEN start_on AND end_on
            OR (entry.business_date IS NULL AND entry.posted_at >= branch.first_instant AND entry.posted_at < branch.last_instant))
    ),
    counts_by_customer AS (
        SELECT count(*) AS visits
        FROM scoped_sales AS sale WHERE sale.direction = 1 AND sale.contact_id IS NOT NULL
        GROUP BY sale.contact_id
    ),
    customers AS (
        SELECT count(*) AS seen, count(*) FILTER (WHERE visits > 1) AS repeats FROM counts_by_customer
    ),
    stock AS (
        SELECT count(*) AS low
        FROM vardaan.stock_balances AS balance
        JOIN branch_dates AS branch ON branch.id = balance.branch_id
        JOIN vardaan.variants AS variant ON variant.organization_id = balance.organization_id
            AND variant.id = balance.variant_id AND variant.currency = report_currency AND variant.archived_at IS NULL
        JOIN vardaan.products AS product ON product.organization_id = variant.organization_id
            AND product.id = variant.product_id AND product.archived_at IS NULL
        WHERE balance.organization_id = tenant_id AND balance.on_hand <= 0
    )
    SELECT sold.revenue, sold.taxes, costed.cogs, sold.revenue - costed.cogs,
        spent.total, cash.other_income, cash.total, sold.sales, sold.returns,
        customers.seen, customers.repeats, stock.low
    FROM sold CROSS JOIN costed CROSS JOIN spent CROSS JOIN cash CROSS JOIN customers CROSS JOIN stock;
END;
$$;

REVOKE ALL ON FUNCTION vardaan.business_report(uuid, date, date, text) FROM PUBLIC;
ALTER FUNCTION vardaan.business_report(uuid, date, date, text) OWNER TO vardaan_insight;
REVOKE CREATE ON SCHEMA vardaan FROM vardaan_insight;
GRANT EXECUTE ON FUNCTION vardaan.business_report(uuid, date, date, text) TO vardaan_runtime;
