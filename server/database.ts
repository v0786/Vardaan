import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import type { AuthIdentity } from './auth.ts';
import { DataError } from './data-error.ts';
import { createModules } from './modules.ts';
import { createOperations } from './operations.ts';
import { createFinance } from './finance.ts';
import { createBillingStore } from './billing.ts';

type Organization = { id: string; name: string };
type Branch = { id: string; name: string; code: string };

export function createDatabase(pool: Pool) {
    async function useDatabase<T>(actor: AuthIdentity, organizationId: string | undefined,
        execute: (client: PoolClient) => Promise<T>): Promise<T> {
        const client = await pool.connect();
        let discarded = false;
        try {
            await client.query('BEGIN');
            await client.query('SET LOCAL ROLE vardaan_runtime');
            const result = await client.query<{ id: string | null }>(
                'SELECT vardaan.resolve_identity($1, $2) AS id', [actor.issuer, actor.subject]);
            const identity = result.rows[0]?.id;
            if (!identity) throw new DataError(403, 'This account is disabled.');
            await client.query(
                "SELECT set_config('vardaan.identity_id', $1, true), set_config('vardaan.organization_id', $2, true), set_config('vardaan.request_id', $3, true)",
                [identity, organizationId ?? '', randomUUID()]);
            await client.query('SELECT vardaan.record_identity_email($1)', [actor.email]);
            const value = await execute(client);
            await client.query('COMMIT');
            return value;
        } catch (error) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                discarded = true;
                client.release(rollbackError instanceof Error ? rollbackError : true);
                throw error;
            }
            if (error instanceof DataError) throw error;
            const code = typeof error === 'object' && error && 'code' in error ? error.code : undefined;
            if (code === '42501') throw new DataError(403, 'You do not have access to perform this action.');
            if (code === '23505') throw new DataError(409, 'That identifier is already in use.');
            if (code === '55000') throw new DataError(409, 'That record has already been handled.');
            if (code === '23503' || code === '23514') throw new DataError(400, 'Review the selected records and supplied details.');
            if (code === '22023') throw new DataError(400, 'Review the supplied details and try again.');
            if (code === 'P0002') throw new DataError(404, 'The request is invalid, expired, or unavailable.');
            throw error;
        } finally {
            // A connection destroyed after rollback failure is already released.
            if (!discarded) client.release();
        }
    }

    function row<T extends QueryResultRow>(rows: T[], message: string): T {
        const first = rows[0];
        if (!first) throw new DataError(404, message);
        return first;
    }

    return {
        modules: createModules(useDatabase),
        operations: createOperations(useDatabase),
        finance: createFinance(useDatabase),
        billing: createBillingStore(useDatabase),
        members: (actor: AuthIdentity, org: string) => useDatabase(actor, org, async (client) => ({
            items: (await client.query('SELECT id, email, role, branch_ids AS "branchIds" FROM vardaan.organization_members()')).rows,
        })),
        setBranch: (actor: AuthIdentity, org: string, memberId: string, branchId: string, granted: boolean) =>
            useDatabase(actor, org, async (client) => {
                await client.query('SELECT vardaan.set_branch_assignment($1, $2, $3)', [memberId, branchId, granted]);
                return { ok: true };
            }),
        organizations: (actor: AuthIdentity) => useDatabase(actor, undefined, async (client) =>
            (await client.query<Organization>('SELECT * FROM vardaan.list_organizations()')).rows),
        createOrganization: (actor: AuthIdentity, name: string, slug: string, branch: string) =>
            useDatabase(actor, undefined, async (client) => row(
                (await client.query<Organization>('SELECT * FROM vardaan.create_organization($1, $2, $3)',
                    [name, slug, branch])).rows, 'Organization could not be created.')),
        details: (actor: AuthIdentity, id: string) => useDatabase(actor, id, async (client) => {
            const organization = row((await client.query<Organization & { role: string }>(
                'SELECT org.id, org.display_name AS name, member.role_code AS role FROM vardaan.organizations AS org CROSS JOIN vardaan.active_membership() AS member WHERE org.id = $1',
                [id])).rows, 'Organization was not found.');
            const branches = (await client.query<Branch>('SELECT id, name, code FROM vardaan.branches ORDER BY name, id')).rows;
            const features = (await client.query<{ feature_code: string }>('SELECT feature_code FROM vardaan.active_features()')).rows;
            return { ...organization, branches, entitlements: features.map(({ feature_code }) => feature_code) };
        }),
        createBranch: (actor: AuthIdentity, id: string, name: string, code: string) =>
            useDatabase(actor, id, async (client) => row(
                (await client.query<Branch>(`INSERT INTO vardaan.branches (organization_id, code, name, time_zone)
                    VALUES ($1, $2, $3, 'Asia/Kolkata') RETURNING id, name, code`, [id, code, name])).rows,
                'Branch could not be created.')),
        invite: (actor: AuthIdentity, id: string, email: string, role: string) =>
            useDatabase(actor, id, async (client) => {
                const token = randomBytes(32).toString('base64url');
                const digest = createHash('sha256').update(token).digest();
                const invitation = row((await client.query<{ expires_at: Date }>(
                    'SELECT expires_at FROM vardaan.create_invitation($1, $2, $3)', [digest, email, role])).rows,
                    'Invitation could not be created.');
                return { token, expiresAt: invitation.expires_at.toISOString() };
            }),
        acceptInvitation: (actor: AuthIdentity, token: string) =>
            useDatabase(actor, undefined, async (client) => row(
                (await client.query<Organization>('SELECT * FROM vardaan.accept_invitation($1, $2)',
                    [createHash('sha256').update(token).digest(), actor.email])).rows,
                'Invitation is invalid or expired.')),
    };
}

export type AppDatabase = ReturnType<typeof createDatabase>;
