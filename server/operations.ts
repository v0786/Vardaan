import type { PoolClient } from 'pg';
import type { AuthIdentity } from './auth.ts';
import { DataError } from './data-error.ts';
import { uuid } from './modules.ts';

type Run = <T>(actor: AuthIdentity, organizationId: string, query: (client: PoolClient) => Promise<T>) => Promise<T>;
type Input = Record<string, unknown>;
type Operation = { area: string; resource: string; record?: string; action?: string; branch?: string | null };

function text(value: unknown, name: string, max = 120) {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
        throw new DataError(400, `Enter a valid ${name}.`);
    }
    return value.trim();
}

function quantity(value: unknown, signed = false) {
    const units = text(value, 'quantity', 21);
    const pattern = signed ? /^-?\d{1,12}(?:\.\d{1,6})?$/ : /^\d{1,12}(?:\.\d{1,6})?$/;
    if (!pattern.test(units) || Number(units) === 0) throw new DataError(400, 'Enter a nonzero decimal quantity with up to six fractional digits.');
    return units;
}

function minor(value: unknown, optional = false) {
    if (optional && (value === null || value === undefined || value === '')) return null;
    const amount = text(value, 'amount', 18);
    if (!/^\d{1,18}$/.test(amount)) throw new DataError(400, 'Enter a nonnegative integer amount in minor units.');
    return amount;
}

function currency(value: unknown) {
    if (value !== 'INR') throw new DataError(400, 'Choose INR for this workspace.');
    return value;
}

function key(value: unknown) {
    const requestKey = text(value, 'request key', 120);
    if (!/^[a-zA-Z0-9:_-]+$/.test(requestKey)) throw new DataError(400, 'Invalid request key.');
    return requestKey;
}

function itemInputs(value: unknown, limit = 100) {
    if (!Array.isArray(value) || value.length === 0 || value.length > limit) {
        throw new DataError(400, `Choose between 1 and ${limit} items.`);
    }
    return value.map((item) => {
        if (typeof item !== 'object' || !item || Array.isArray(item)) throw new DataError(400, 'Invalid line item.');
        return item as Input;
    });
}

async function queryId(client: PoolClient, statement: string, args: unknown[]) {
    const result = await client.query<{ id: string }>(statement, args);
    if (!result.rows[0]?.id) throw new DataError(404, 'The record is unavailable.');
    return result.rows[0];
}

function branch(op: Operation) {
    return uuid(op.branch, 'branch');
}

const saleFields = `sale.id, invoice.invoice_number AS number, sale.total_minor::text AS "totalMinor",
    sale.currency, sale.sold_at AS "soldAt", sale.reverses_sale_id AS "reversesSaleId"`;

async function readOperation(client: PoolClient, op: Operation, role: string) {
    if (op.area === 'inventory') {
        if (op.record) throw new DataError(404, 'This inventory endpoint was not found.');
        if (op.resource === 'catalog') {
            const cost = role === 'cashier' ? 'NULL::text' : 'cost.unit_cost_minor::text';
            const joinCost = role === 'cashier' ? '' : 'LEFT JOIN vardaan.inventory_catalog($1) AS cost ON cost.id = variant.id';
            const items = (await client.query(`
                SELECT variant.id, product.name, variant.sku, variant.unit_code AS unit, variant.currency,
                       variant.unit_price_minor::text AS "unitPriceMinor", ${cost} AS "unitCostMinor",
                       coalesce(balance.on_hand, 0)::text AS "onHand"
                FROM vardaan.variants AS variant
                JOIN vardaan.products AS product ON (product.organization_id, product.id) = (variant.organization_id, variant.product_id)
                LEFT JOIN vardaan.stock_balances AS balance
                    ON (balance.organization_id, balance.variant_id) = (variant.organization_id, variant.id)
                    AND balance.branch_id = $1
                ${joinCost}
                WHERE variant.archived_at IS NULL AND product.archived_at IS NULL
                ORDER BY product.name, variant.sku, variant.id LIMIT 500
            `, [branch(op)])).rows;
            return { items };
        }
        if (op.resource === 'movements') return { items: (await client.query(`
            SELECT move.id, variant.sku, move.quantity_delta::text AS "quantityDelta", move.reason, move.occurred_at AS "occurredAt"
            FROM vardaan.stock_movements AS move
            JOIN vardaan.variants AS variant ON (variant.organization_id, variant.id) = (move.organization_id, move.variant_id)
            WHERE move.branch_id = $1 ORDER BY move.occurred_at DESC, move.id LIMIT 250
        `, [branch(op)])).rows };
        if (op.resource === 'suppliers') return { items: (await client.query(`
            SELECT id, name, email FROM vardaan.suppliers WHERE archived_at IS NULL ORDER BY name, id LIMIT 500
        `)).rows };
        if (op.resource === 'orders') return { items: (await client.query(`
            SELECT purchase.id, purchase.order_number AS number, supplier.name AS "supplierName", purchase.status, purchase.currency
            FROM vardaan.purchase_orders AS purchase
            JOIN vardaan.suppliers AS supplier ON (supplier.organization_id, supplier.id) = (purchase.organization_id, purchase.supplier_id)
            WHERE purchase.branch_id = $1 ORDER BY purchase.created_at DESC, purchase.id LIMIT 250
        `, [branch(op)])).rows };
    }
    if (op.area === 'pos' && op.resource === 'sales' && !op.action) {
        const base = `FROM vardaan.sales AS sale
            JOIN vardaan.invoices AS invoice ON (invoice.organization_id, invoice.sale_id) = (sale.organization_id, sale.id)`;
        if (!op.record) return { items: (await client.query(`
            SELECT ${saleFields} ${base} WHERE sale.branch_id = $1
            ORDER BY sale.sold_at DESC, sale.id LIMIT 250
        `, [branch(op)])).rows };
        const sale = (await client.query(`SELECT ${saleFields} ${base} WHERE sale.id = $1`, [op.record])).rows[0];
        if (!sale) throw new DataError(404, 'The sale was not found.');
        const items = (await client.query(`
            SELECT item_name AS name, quantity::text, net_minor::text AS "netMinor"
            FROM vardaan.sale_items WHERE sale_id = $1 ORDER BY id`, [op.record])).rows;
        const method = (await client.query('SELECT method FROM vardaan.sale_tenders WHERE sale_id = $1 ORDER BY id LIMIT 1',
            [op.record])).rows[0]?.method ?? null;
        return { ...sale, items, method };
    }
    throw new DataError(404, 'This operations endpoint was not found.');
}

async function writeOperation(client: PoolClient, op: Operation, body: Input) {
    if (op.area === 'inventory' && op.resource === 'catalog' && !op.record) {
        return queryId(client, 'SELECT vardaan.create_catalog_item($1,$2,$3,$4,$5,$6) AS id', [
            text(body.name, 'name'), text(body.sku, 'SKU', 64), text(body.unit, 'unit', 24), currency(body.currency),
            minor(body.unitPriceMinor), minor(body.unitCostMinor, true),
        ]);
    }
    if (op.area === 'inventory' && op.resource === 'adjust' && !op.record) {
        return queryId(client, 'SELECT vardaan.adjust_stock($1,$2,$3,$4,$5) AS id', [
            uuid(body.branchId, 'branch'), uuid(body.variantId, 'variant'), quantity(body.delta, true),
            'adjustment', key(body.requestKey),
        ]);
    }
    if (op.area === 'inventory' && op.resource === 'suppliers' && !op.record) {
        const email = body.email ? text(body.email, 'email', 254) : null;
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new DataError(400, 'Enter a valid supplier email.');
        return queryId(client, 'SELECT vardaan.create_supplier($1,$2) AS id', [text(body.name, 'name'), email]);
    }
    if (op.area === 'inventory' && op.resource === 'orders') {
        if (op.record && op.action === 'receive') return queryId(client,
            'SELECT vardaan.receive_purchase_order($1,$2) AS id', [op.record, `purchase:${op.record}`]);
        if (!op.record) {
            const items = itemInputs(body.items).map((item) => ({
                variant_id: uuid(item.variantId, 'variant'), quantity: quantity(item.quantity),
                unit_cost_minor: minor(item.unitCostMinor),
            }));
            return queryId(client, 'SELECT vardaan.create_purchase_order($1,$2,$3,$4,$5::jsonb) AS id', [
                uuid(body.branchId, 'branch'), uuid(body.supplierId, 'supplier'), text(body.number, 'order number', 64),
                currency(body.currency), JSON.stringify(items),
            ]);
        }
    }
    if (op.area === 'pos' && op.resource === 'sales') {
        if (op.record && op.action === 'return') return queryId(client,
            'SELECT vardaan.return_sale($1,$2) AS id', [op.record, key(body.requestKey)]);
        if (!op.record) {
            const method = text(body.method, 'payment method', 20);
            if (!['cash', 'card', 'upi', 'bank', 'other'].includes(method)) throw new DataError(400, 'Choose a valid payment method.');
            const items = itemInputs(body.items, 50).map((item) => ({
                variantId: uuid(item.variantId, 'variant'), quantity: quantity(item.quantity),
            }));
            return queryId(client, 'SELECT vardaan.post_sale($1,$2,$3::jsonb,$4) AS id', [
                uuid(body.branchId, 'branch'), key(body.requestKey), JSON.stringify(items), method,
            ]);
        }
    }
    throw new DataError(404, 'This operations endpoint was not found.');
}

export function createOperations(run: Run) {
    return (actor: AuthIdentity, org: string, op: Operation, body?: Input) => run(actor, org, async (client) => {
        const role = (await client.query<{ role_code: string }>('SELECT role_code FROM vardaan.active_membership()')).rows[0]?.role_code;
        const cashierAllowed = (op.area === 'pos' && op.action !== 'return')
            || (op.area === 'inventory' && op.resource === 'catalog' && body === undefined);
        const allowed = cashierAllowed ? ['owner', 'manager', 'cashier'] : ['owner', 'manager'];
        if (!allowed.includes(role)) throw new DataError(403, 'You do not have access to this operation.');
        if (body === undefined && op.branch) {
            const result = await client.query('SELECT 1 FROM vardaan.branches WHERE id = $1', [branch(op)]);
            if (result.rowCount === 0) throw new DataError(404, 'The branch was not found.');
        }
        return body === undefined ? readOperation(client, op, role) : writeOperation(client, op, body);
    });
}
