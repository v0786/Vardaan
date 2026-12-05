import { AuthError } from './auth.ts';
import type { AuthSession, createSupabaseAuth } from './auth.ts';
import { DataError } from './data-error.ts';
import { getResource, makeCsv, makeCsvTable, uuid } from './modules.ts';
import { ledgerColumns } from './finance.ts';
import { createBillingActions, createBillingWebhook } from './billing.ts';
import { CashfreeError } from './cashfree.ts';
import { readRequestBytes } from './request-body.ts';
import type { AppDatabase } from './database.ts';

const api = '/api/v1';
const accessCookie = 'vardaan_access';
const refreshCookie = 'vardaan_refresh';
const maxBody = 8192;

function json(data: unknown, status = 200) {
    return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

function textField(body: Record<string, unknown>, key: string, max: number, trim = true) {
    const input = body[key];
    const value = typeof input === 'string' ? (trim ? input.trim() : input) : '';
    if (!value || value.length > max) throw new DataError(400, `Enter a valid ${key}.`);
    return value;
}

function emailField(body: Record<string, unknown>) {
    const email = textField(body, 'email', 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new DataError(400, 'Enter a valid email address.');
    return email;
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
        throw new DataError(415, 'Send a JSON request.');
    }
    const body = (await readRequestBytes(request, maxBody)).toString('utf8');
    try {
        const value: unknown = JSON.parse(body);
        if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('Expected object');
        return value as Record<string, unknown>;
    } catch {
        throw new DataError(400, 'Send a valid JSON object.');
    }
}

function readCookie(request: Request, name: string): string | undefined {
    const raw = request.headers.get('cookie')?.split(';').map((value) => value.trim())
        .find((value) => value.startsWith(`${name}=`))?.slice(name.length + 1);
    try { return raw ? decodeURIComponent(raw) : undefined; } catch { return undefined; }
}

export function createApp({ auth, db, appOrigin, billing }: {
    auth: ReturnType<typeof createSupabaseAuth>; db: AppDatabase; appOrigin: string;
    billing?: Parameters<typeof createBillingWebhook>[0];
}) {
    const origin = new URL(appOrigin).origin;
    const secure = origin.startsWith('https:');
    const billingActions = createBillingActions(db.billing, billing, origin);
    const cashfreeWebhook = createBillingWebhook(billing);

    function sessionCookies(response: Response, session?: AuthSession) {
        const attributes = `Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
        response.headers.append('Set-Cookie',
            `${accessCookie}=${encodeURIComponent(session?.accessToken ?? '')}; ${attributes}; Max-Age=${session?.expiresIn ?? 0}`);
        response.headers.append('Set-Cookie',
            `${refreshCookie}=${encodeURIComponent(session?.refreshToken ?? '')}; ${attributes}; Max-Age=${session ? 604800 : 0}`);
        return response;
    }

    return async function handle(request: Request): Promise<Response> {
        const url = new URL(request.url);
        const path = url.pathname;
        let refreshed: AuthSession | undefined;
        try {
            if (request.method !== 'GET' && request.method !== 'POST') return json({ error: { message: 'Method is unsupported.' } }, 405);
            if (request.method === 'POST' && path === `${api}/webhooks/cashfree`) {
                return json(await cashfreeWebhook(request));
            }
            if (request.method === 'POST' && request.headers.get('origin') !== origin) {
                throw new DataError(403, 'The request origin is not permitted.');
            }
            const access = readCookie(request, accessCookie);
            const refresh = readCookie(request, refreshCookie);
            if (request.method === 'POST' && path === `${api}/auth/signout`) {
                try {
                    const sessionToken = access ?? (refresh ? (await auth.refresh(refresh)).accessToken : undefined);
                    if (sessionToken) await auth.signOut(sessionToken);
                } catch (error) {
                    if (!(error instanceof AuthError) || error.status !== 401) throw error;
                }
                return sessionCookies(json({ ok: true }));
            }
            if (request.method === 'POST' && (path === `${api}/auth/signup` || path === `${api}/auth/signin`)) {
                const body = await readBody(request);
                const email = emailField(body);
                const password = textField(body, 'password', 256, false);
                if (path.endsWith('/signup')) {
                    if (password.length < 8) throw new DataError(400, 'Use at least eight characters for your password.');
                    const { session } = await auth.signUp(email, password);
                    const result = json({ confirmationRequired: !session }, 201);
                    return session ? sessionCookies(result, session) : result;
                }
                return sessionCookies(json({ ok: true }), await auth.signIn(email, password));
            }
            const organizationRoute = path.match(/^\/api\/v1\/organizations\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:\/(branches|invitations))?$/i);
            const moduleRoute = path.match(/^\/api\/v1\/organizations\/([^/]+)\/(crm|hr)\/([^/]+)(?:\/([^/]+)\/([^/]+))?$/);
            const memberRoute = path.match(/^\/api\/v1\/organizations\/([^/]+)\/members(?:\/([^/]+)\/branches)?$/);
            const operationsRoute = path.match(/^\/api\/v1\/organizations\/([^/]+)\/(inventory|pos)\/([^/]+)(?:\/([^/]+)(?:\/([^/]+))?)?$/);
            const financeRoute = path.match(/^\/api\/v1\/organizations\/([^/]+)\/finance\/([^/]+)$/);
            const billingRoute = path.match(/^\/api\/v1\/organizations\/([^/]+)\/billing\/(status|checkout|cancel|refund)$/);
            if (!organizationRoute && !moduleRoute && !memberRoute && !operationsRoute && !financeRoute && !billingRoute && ![`${api}/session`, `${api}/organizations`, `${api}/invitations/accept`].includes(path)) {
                throw new DataError(404, 'This endpoint was not found.');
            }

            let actor;
            if (access) {
                try { actor = await auth.verify(access); } catch (error) {
                    if (!(error instanceof AuthError) || error.status !== 401) throw error;
                }
            }
            if (!actor && refresh) {
                refreshed = await auth.refresh(refresh);
                actor = await auth.verify(refreshed.accessToken);
            }
            if (!actor) throw new DataError(401, 'Sign in to continue.');

            let result;
            let status = 200;
            if (request.method === 'GET' && path === `${api}/session`) {
                result = { email: actor.email, organizations: await db.organizations(actor) };
            } else if (request.method === 'POST' && path === `${api}/organizations`) {
                const body = await readBody(request);
                const slug = textField(body, 'slug', 63);
                if (slug.length < 3 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new DataError(400, 'Use lowercase letters, numbers and single hyphens in the slug.');
                result = await db.createOrganization(actor, textField(body, 'name', 120), slug, textField(body, 'branchName', 120));
                status = 201;
            } else if (request.method === 'POST' && path === `${api}/invitations/accept`) {
                const token = textField(await readBody(request), 'token', 43);
                if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new DataError(400, 'Enter a valid invitation token.');
                result = await db.acceptInvitation(actor, token);
            } else if (billingRoute) {
                const [, rawOrg, action] = billingRoute;
                const input = request.method === 'POST' ? await readBody(request) : undefined;
                result = await billingActions(actor, uuid(rawOrg, 'organization'), action, input);
            } else if (financeRoute) {
                const [, rawOrg, resource] = financeRoute;
                const org = uuid(rawOrg, 'organization');
                if (request.method === 'GET') {
                    const report = await db.finance.report(actor, org, resource, url.searchParams);
                    if (resource === 'entries' && url.searchParams.get('format') === 'csv') {
                        const response = makeCsvTable('ledger', ledgerColumns, report.items);
                        return refreshed ? sessionCookies(response, refreshed) : response;
                    }
                    result = report;
                } else {
                    result = await db.finance.post(actor, org, resource, await readBody(request));
                    status = 201;
                }
            } else if (operationsRoute) {
                const [, rawOrg, area, resource, rawRecord, action] = operationsRoute;
                const record = rawRecord ? uuid(rawRecord, 'record') : undefined;
                const body = request.method === 'POST' ? await readBody(request) : undefined;
                result = await db.operations(actor, uuid(rawOrg, 'organization'), {
                    area, resource, record, action, branch: url.searchParams.get('branch'),
                }, body);
                if (body && !action) status = 201;
            } else if (memberRoute) {
                const [, rawOrg, rawMember] = memberRoute;
                const org = uuid(rawOrg, 'organization');
                if (request.method === 'GET' && !rawMember) result = await db.members(actor, org);
                if (request.method === 'POST' && rawMember) {
                    const body = await readBody(request);
                    if (typeof body.granted !== 'boolean') throw new DataError(400, 'Choose whether to grant branch access.');
                    result = await db.setBranch(actor, org, uuid(rawMember, 'member'), uuid(body.branchId, 'branch'), body.granted);
                }
            } else if (moduleRoute) {
                const [, rawOrg, area, rawResource, rawId, action] = moduleRoute;
                const resource = getResource(area, rawResource);
                if (!resource) throw new DataError(404, 'This module resource was not found.');
                const org = uuid(rawOrg, 'organization');
                if (request.method === 'GET' && !rawId) {
                    const exportFile = url.searchParams.get('format') === 'csv';
                    const optionalUuid = (key: string) => {
                        const value = url.searchParams.get(key);
                        return value ? uuid(value, key) : null;
                    };
                    const page = await db.modules.list(actor, org, resource, {
                        query: url.searchParams.get('q') ?? '',
                        branch: optionalUuid('branch'), after: optionalUuid('after'), export: exportFile,
                    });
                    if (exportFile) {
                        const response = makeCsv(resource, page.items);
                        return refreshed ? sessionCookies(response, refreshed) : response;
                    }
                    result = page;
                } else if (request.method === 'POST') {
                    const body = await readBody(request);
                    if (rawId) result = await db.modules.action(actor, org, resource, uuid(rawId, 'record'), action, body);
                    else {
                        result = await db.modules.create(actor, org, resource, body);
                        status = 201;
                    }
                }
            } else if (organizationRoute) {
                const [, id, action] = organizationRoute;
                if (request.method === 'GET' && !action) {
                    result = await db.details(actor, id);
                } else if (request.method === 'POST' && action === 'branches') {
                    const body = await readBody(request);
                    const code = textField(body, 'code', 32).toLowerCase();
                    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code)) throw new DataError(400, 'Use letters, numbers and single hyphens in the branch code.');
                    result = await db.createBranch(actor, id, textField(body, 'name', 120), code);
                    status = 201;
                } else if (request.method === 'POST' && action === 'invitations') {
                    const body = await readBody(request);
                    const role = textField(body, 'role', 24);
                    if (!['manager', 'cashier', 'accountant', 'staff'].includes(role)) throw new DataError(400, 'Choose an invitation role.');
                    result = await db.invite(actor, id, emailField(body), role);
                    status = 201;
                }
            }
            const response = result === undefined ? json({ error: { message: 'Method is unsupported.' } }, 405) : json(result, status);
            return refreshed ? sessionCookies(response, refreshed) : response;
        } catch (error) {
            if (error instanceof CashfreeError) {
                return json({ error: { message: error.message } }, error.status);
            }
            if (error instanceof DataError || error instanceof AuthError) {
                const response = json({ error: { message: error.message } }, error.status);
                if (error.status === 401) return sessionCookies(response);
                return refreshed ? sessionCookies(response, refreshed) : response;
            }
            console.error('Vardaan API request failed', { name: error instanceof Error ? error.name : typeof error, code: typeof error === 'object' && error && 'code' in error ? String(error.code).replace(/[^A-Za-z0-9_]/g, '').slice(0, 64) : 'unknown' });
            return json({ error: { message: 'Something went wrong. Please try again.' } }, 500);
        }
    };
}
