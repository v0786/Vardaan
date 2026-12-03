import type { PoolClient } from 'pg';
import type { AuthIdentity } from './auth.ts';
import { DataError } from './data-error.ts';

type Run = <T>(actor: AuthIdentity, organizationId: string, query: (client: PoolClient) => Promise<T>) => Promise<T>;
type Input = Record<string, unknown>;
type ListOptions = { query: string; after: string | null; branch: string | null; export: boolean };

const resources = {
    contacts: {
        area: 'crm', from: 'vardaan.contacts AS item', branch: 'item.branch_id',
        fields: 'item.id, item.display_name AS name, item.branch_id AS "branchId", item.email, item.phone',
        search: 'concat_ws(\' \', item.display_name, item.email, item.phone)',
        filter: 'item.archived_at IS NULL',
    },
    leads: {
        area: 'crm', from: 'vardaan.leads AS item', branch: 'item.branch_id',
        fields: 'item.id, item.title, item.stage, item.branch_id AS "branchId", item.contact_id AS "contactId"',
        search: 'concat_ws(\' \', item.title, item.stage)', filter: 'true',
    },
    activities: {
        area: 'crm', from: 'vardaan.crm_activities AS item JOIN vardaan.leads AS lead ON (lead.organization_id, lead.id) = (item.organization_id, item.lead_id)',
        branch: 'lead.branch_id', fields: 'item.id, item.title, item.lead_id AS "leadId", lead.title AS "leadTitle", item.due_at AS "dueAt", item.completed_at AS "completedAt"',
        search: 'item.title', filter: 'true',
    },
    employees: {
        area: 'hr', from: 'vardaan.employees AS item', branch: 'item.branch_id',
        fields: 'item.id, item.display_name AS name, item.employee_number AS number, item.branch_id AS "branchId"',
        search: 'concat_ws(\' \', item.display_name, item.employee_number)', filter: 'item.ended_on IS NULL',
    },
    attendance: {
        area: 'hr', from: 'vardaan.attendance AS item JOIN vardaan.employees AS employee ON (employee.organization_id, employee.id) = (item.organization_id, item.employee_id)',
        branch: 'employee.branch_id', fields: 'item.id, item.employee_id AS "employeeId", employee.display_name AS "employeeName", item.started_at AS "startedAt", item.ended_at AS "endedAt"',
        search: 'employee.display_name', filter: 'true',
    },
    leave: {
        area: 'hr', from: 'vardaan.leave_requests AS item JOIN vardaan.employees AS employee ON (employee.organization_id, employee.id) = (item.organization_id, item.employee_id)',
        branch: 'employee.branch_id', fields: 'item.id, item.employee_id AS "employeeId", employee.display_name AS "employeeName", item.starts_on::text AS "startsOn", item.ends_on::text AS "endsOn", item.status',
        search: 'concat_ws(\' \', employee.display_name, item.status)', filter: 'true',
    },
} as const;

type Resource = keyof typeof resources;
export function getResource(area: string, resource: string): Resource | undefined {
    if (!Object.hasOwn(resources, resource)) return;
    const key = resource as Resource;
    return resources[key].area === area ? key : undefined;
}

const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function uuid(input: unknown, name: string) {
    if (typeof input !== 'string' || !uuidPattern.test(input)) throw new DataError(400, `Invalid ${name}.`);
    return input;
}

function text(input: unknown, label: string, maximum = 120) {
    const value = typeof input === 'string' ? input.trim() : '';
    if (!value || value.length > maximum) throw new DataError(400, `Enter a valid ${label}.`);
    return value;
}

function optional(input: unknown, label: string, maximum: number) {
    return input === undefined || input === null || input === '' ? null : text(input, label, maximum);
}

function date(input: unknown, label: string) {
    const value = text(input, label, 10);
    const instant = new Date(value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(+instant) || instant.toISOString().slice(0, 10) !== value) {
        throw new DataError(400, `Enter a valid ${label}.`);
    }
    return value;
}

function instant(input: unknown, label: string) {
    const value = text(input, label, 40);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) || Number.isNaN(Date.parse(value))) {
        throw new DataError(400, `Enter a valid ${label} with its time zone.`);
    }
    return value;
}

function choice(input: unknown, options: string[], label: string) {
    if (typeof input !== 'string' || !options.includes(input)) throw new DataError(400, `Choose a valid ${label}.`);
    return input;
}

async function authorize(client: PoolClient, resource: Resource) {
    const result = await client.query<{ role_code: string }>('SELECT role_code FROM vardaan.active_membership()');
    const allowed = resources[resource].area === 'hr' ? ['owner', 'manager'] : ['owner', 'manager', 'staff'];
    if (!allowed.includes(result.rows[0]?.role_code)) throw new DataError(403, 'You do not have access to this module.');
}

async function insert(client: PoolClient, table: string, fields: string, values: unknown[]) {
    const placeholders = values.map((_, index) => '$' + (index + 1)).join(', ');
    return (await client.query<{ id: string }>(
        `INSERT INTO vardaan.${table} (${fields}) VALUES (${placeholders}) RETURNING id`, values)).rows[0];
}

export function createModules(run: Run) {
    return {
        list: (actor: AuthIdentity, org: string, key: Resource, options: ListOptions) => run(actor, org, async (client) => {
            await authorize(client, key);
            if (options.export) await client.query('SELECT vardaan.audit_module_export($1)', [key]);
            const spec = resources[key];
            const limit = options.export ? 10000 : 25;
            const query = options.query.trim();
            if (query.length > 120) throw new DataError(400, 'Search must contain 120 characters or fewer.');
            const result = await client.query<{ id: string }>(
                `SELECT ${spec.fields} FROM ${spec.from}
                WHERE item.organization_id = $1 AND ${spec.filter}
                  AND ($2::uuid IS NULL OR item.id > $2)
                  AND ($3::uuid IS NULL OR ${spec.branch} = $3)
                  AND (strpos(lower(${spec.search}), lower($4)) > 0 OR $4 = '')
                ORDER BY item.id LIMIT $5`,
                [org, options.after, options.branch, query, limit + 1]);
            if (options.export && result.rows.length > limit) throw new DataError(422, 'Filter the export to 10,000 records or fewer.');
            const items = result.rows.slice(0, limit);
            return { items, nextCursor: result.rows.length > limit ? items.at(-1)?.id ?? null : null };
        }),
        create: (actor: AuthIdentity, org: string, key: Resource, body: Input) => run(actor, org, async (client) => {
            await authorize(client, key);
            switch (key) {
                case 'contacts': {
                    const email = optional(body.email, 'email', 254);
                    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new DataError(400, 'Enter a valid email address.');
                    return insert(client, 'contacts', 'organization_id, branch_id, display_name, email, phone',
                        [org, uuid(body.branchId, 'branch'), text(body.name, 'name'), email, optional(body.phone, 'phone', 40)]);
                }
                case 'leads':
                    return insert(client, 'leads', 'organization_id, branch_id, contact_id, title, stage',
                        [org, uuid(body.branchId, 'branch'), body.contactId ? uuid(body.contactId, 'contact') : null,
                            text(body.title, 'title'), 'new']);
                case 'activities':
                    return insert(client, 'crm_activities', 'organization_id, lead_id, title, due_at',
                        [org, uuid(body.leadId, 'lead'), text(body.title, 'title'), body.dueAt ? instant(body.dueAt, 'due date') : null]);
                case 'employees':
                    return insert(client, 'employees', 'organization_id, branch_id, display_name, employee_number',
                        [org, uuid(body.branchId, 'branch'), text(body.name, 'name'), text(body.number, 'employee number', 40)]);
                case 'attendance': {
                    const startedAt = instant(body.startedAt, 'start time');
                    const endedAt = body.endedAt ? instant(body.endedAt, 'end time') : null;
                    if (endedAt && Date.parse(endedAt) <= Date.parse(startedAt)) throw new DataError(400, 'End time must follow start time.');
                    return insert(client, 'attendance', 'organization_id, employee_id, started_at, ended_at',
                        [org, uuid(body.employeeId, 'employee'), startedAt, endedAt]);
                }
                case 'leave': {
                    const startsOn = date(body.startsOn, 'start date');
                    const endsOn = date(body.endsOn, 'end date');
                    if (endsOn < startsOn) throw new DataError(400, 'End date cannot precede start date.');
                    return insert(client, 'leave_requests', 'organization_id, employee_id, starts_on, ends_on',
                        [org, uuid(body.employeeId, 'employee'), startsOn, endsOn]);
                }
            }
        }),
        action: (actor: AuthIdentity, org: string, key: Resource, id: string, action: string, body: Input) =>
            run(actor, org, async (client) => {
                await authorize(client, key);
                if (key === 'leads' && action === 'convert') {
                    return (await client.query('SELECT vardaan.convert_lead($1) AS "contactId"', [id])).rows[0];
                }
                if (key === 'leave' && action === 'decision') {
                    return (await client.query('SELECT * FROM vardaan.decide_leave($1, $2)',
                        [id, choice(body.decision, ['approved', 'rejected'], 'decision')])).rows[0];
                }
                if (key === 'leads' && action === 'stage') {
                    const row = (await client.query("UPDATE vardaan.leads SET stage = $2 WHERE id = $1 AND stage <> 'won' RETURNING id",
                        [id, choice(body.stage, ['new', 'qualified', 'lost'], 'stage')])).rows[0];
                    if (row) return row;
                } else if (key === 'activities' && action === 'complete') {
                    const row = (await client.query('UPDATE vardaan.crm_activities SET completed_at = coalesce(completed_at, CURRENT_TIMESTAMP) WHERE id = $1 RETURNING id',
                        [id])).rows[0];
                    if (row) return row;
                }
                throw new DataError(404, 'The requested record or action is unavailable.');
            }),
    };
}

const csvColumns: Record<Resource, string[]> = {
    contacts: ['id', 'name', 'branchId', 'email', 'phone'],
    leads: ['id', 'title', 'stage', 'branchId', 'contactId'],
    activities: ['id', 'title', 'leadId', 'leadTitle', 'dueAt', 'completedAt'],
    employees: ['id', 'name', 'number', 'branchId'],
    attendance: ['id', 'employeeId', 'employeeName', 'startedAt', 'endedAt'],
    leave: ['id', 'employeeId', 'employeeName', 'startsOn', 'endsOn', 'status'],
};

export function makeCsv(resource: Resource, items: Record<string, unknown>[]) {
    return makeCsvTable(resource, csvColumns[resource], items);
}

export function makeCsvTable(name: string, columns: string[], items: Record<string, unknown>[]) {
    function cell(value: unknown, column: string) {
        const text = value instanceof Date ? value.toISOString() : String(value ?? '');
        const trustedMinor = column === 'amountMinor' && /^-?\d+$/.test(text);
        const safe = !trustedMinor && /^\s*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
        return '"' + safe.replaceAll('"', '""') + '"';
    }
    const rows = items.map((item) => columns.map((column) => cell(item[column], column)).join(','));
    return new Response([columns.join(','), ...rows].join('\r\n') + '\r\n', {
        headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="${name}.csv"` },
    });
}
