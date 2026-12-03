import type { PoolClient } from 'pg';
import type { AuthIdentity } from './auth.ts';
import { DataError } from './data-error.ts';
import { uuid } from './modules.ts';

type Run = <T>(actor: AuthIdentity, organizationId: string, query: (client: PoolClient) => Promise<T>) => Promise<T>;

export function businessDate(input: unknown) {
    if (typeof input !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input) || input.startsWith('0000')) {
        throw new DataError(400, 'Enter a valid business date.');
    }
    const date = new Date(input);
    if (Number.isNaN(+date) || date.toISOString().slice(0, 10) !== input) {
        throw new DataError(400, 'Enter a valid business date.');
    }
    return input;
}

function inr(value: unknown) {
    if (value !== 'INR') throw new DataError(400, 'Select INR for this workspace.');
    return value;
}

export function createFinance(run: Run) {
    return {
        report: (actor: AuthIdentity, org: string, resource: string, search: URLSearchParams) => run(actor, org, async (client) => {
            const start = businessDate(search.get('start'));
            const end = businessDate(search.get('end'));
            const currency = inr(search.get('currency'));
            const candidate = search.get('branch');
            const branch = candidate ? uuid(candidate, 'branch') : null;
            const days = (Date.parse(end) - Date.parse(start)) / 86400000 + 1;
            if (days < 1 || days > 366) throw new DataError(400, 'Use an inclusive range of 1 to 366 days.');
            if (resource === 'summary') {
                return (await client.query(`
                    SELECT net_revenue_minor::text AS "netRevenueMinor", tax_minor::text AS "taxMinor", cogs_minor::text AS "cogsMinor",
                        gross_margin_minor::text AS "grossMarginMinor", expense_minor::text AS "expenseMinor",
                        other_income_minor::text AS "otherIncomeMinor", net_cash_minor::text AS "netCashMinor",
                        sale_count::text AS "saleCount", return_count::text AS "returnCount", customers_seen::text AS "customersSeen",
                        repeat_customers::text AS "repeatCustomers", low_stock_skus::text AS "lowStockSkus"
                    FROM vardaan.business_report($1,$2,$3,$4)`, [branch, start, end, currency])).rows[0];
            }
            if (resource !== 'entries') throw new DataError(404, 'This finance report was not found.');
            const current = await client.query<{ role: string; allowed: boolean }>(
                `SELECT role_code AS role, CASE WHEN $2::uuid IS NULL THEN true
                    ELSE vardaan.finance_branch_access($1, $2) END AS allowed FROM vardaan.active_membership()`, [org, branch]);
            const access = current.rows[0];
            if (!access?.allowed || !['owner', 'manager', 'accountant'].includes(access.role)) {
                throw new DataError(403, 'You do not have finance access to these branches.');
            }
            const exportFile = search.get('format') === 'csv';
            if (exportFile) await client.query('SELECT vardaan.audit_finance_export($1)', [branch]);
            const limit = exportFile ? 10000 : 250;
            const items = (await client.query(`
                SELECT entry.id, entry.branch_id AS "branchId", branch.name AS "branchName",
                       coalesce(entry.business_date, (entry.posted_at AT TIME ZONE branch.time_zone)::date)::text AS day,
                       entry.memo AS description, entry.amount_minor::text AS "amountMinor", entry.currency,
                       CASE WHEN entry.reverses_entry_id IS NOT NULL THEN 'return'
                            WHEN entry.sale_id IS NOT NULL THEN 'sale'
                            WHEN entry.expense_id IS NOT NULL THEN 'expense' ELSE 'income' END AS kind
                FROM vardaan.ledger_entries AS entry
                JOIN vardaan.branches AS branch ON (branch.organization_id, branch.id) = (entry.organization_id, entry.branch_id)
                WHERE entry.organization_id = $1 AND ($2::uuid IS NULL OR entry.branch_id = $2)
                  AND coalesce(entry.business_date, (entry.posted_at AT TIME ZONE branch.time_zone)::date) BETWEEN $3 AND $4
                  AND entry.currency = $5
                ORDER BY day DESC, entry.posted_at DESC, entry.id LIMIT $6
            `, [org, branch, start, end, currency, limit + 1])).rows;
            if (items.length > limit && exportFile) throw new DataError(422, 'Filter the export to 10,000 entries or fewer.');
            return { items: items.slice(0, limit), truncated: items.length > limit };
        }),
        post: (actor: AuthIdentity, org: string, resource: string, body: Record<string, unknown>) => run(actor, org, async (client) => {
            const description = typeof body.description === 'string' ? body.description.trim() : '';
            const amount = body.amountMinor;
            const key = body.requestKey;
            if (!description || description.length > 240) throw new DataError(400, 'Enter a description of up to 240 characters.');
            if (typeof amount !== 'string' || !/^[1-9]\d{0,17}$/.test(amount)) throw new DataError(400, 'Enter a positive integer amount in minor units.');
            if (typeof key !== 'string' || !/^[A-Za-z0-9:_-]{1,80}$/.test(key)) throw new DataError(400, 'Enter a valid request key.');
            const procedure = resource === 'expenses' ? 'record_expense' : resource === 'income' ? 'record_income' : null;
            if (!procedure) throw new DataError(404, 'This finance action was not found.');
            return (await client.query(`SELECT vardaan.${procedure}($1,$2,$3,$4,$5,$6) AS id`, [
                uuid(body.branchId, 'branch'), description, inr(body.currency), amount, businessDate(body.businessDate), key,
            ])).rows[0];
        }),
    };
}

export const ledgerColumns = ['id', 'branchId', 'branchName', 'day', 'description', 'amountMinor', 'currency', 'kind'];
