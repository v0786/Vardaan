import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import pg from 'pg';
import { createApp } from '../server/app.ts';
import { createSupabaseAuth } from '../server/auth.ts';
import { createDatabase } from '../server/database.ts';

const origin = 'http://localhost:5173';

test('signup, confirmed sign-in, organization onboarding and invitation across separate sessions', async (t) => {
    const accounts = new Map();
    const provider = createServer(async (request, response) => {
        const path = new URL(request.url, 'http://localhost');
        const send = (status, value) => {
            response.writeHead(status, { 'content-type': 'application/json' });
            response.end(JSON.stringify(value));
        };
        if (path.pathname === '/auth/v1/user') {
            const email = request.headers.authorization?.slice('Bearer '.length);
            return accounts.has(email)
                ? send(200, { email, id: email, email_confirmed_at: '2026-12-03T00:00:00Z' })
                : send(401, {});
        }
        if (path.pathname === '/auth/v1/logout') return send(200, {});
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        const body = JSON.parse(Buffer.concat(chunks).toString());
        if (path.pathname === '/auth/v1/signup') {
            accounts.set(body.email, body.password);
            return send(200, { id: body.email });
        }
        if (path.pathname === '/auth/v1/token' && accounts.get(body.email) === body.password) {
            return send(200, { access_token: body.email, refresh_token: 'synthetic-refresh', expires_in: 3600 });
        }
        return send(401, {});
    });
    provider.listen(0, '127.0.0.1');
    await once(provider, 'listening');
    t.after(() => provider.close());

    const pool = new pg.Pool();
    t.after(() => pool.end());
    const app = createApp({ appOrigin: origin, db: createDatabase(pool), auth: createSupabaseAuth({
        url: `http://127.0.0.1:${provider.address().port}`, publishableKey: 'synthetic',
    }) });
    function browser() {
        let cookie = '';
        return async function request(path, method = 'GET', body, expected = 200, requestOrigin = origin) {
            const response = await app(new Request(`${origin}/api/v1${path}`, {
                method, headers: { origin: requestOrigin, cookie, 'content-type': 'application/json' },
                body: body === undefined ? undefined : JSON.stringify(body),
            }));
            const cookies = response.headers.getSetCookie();
            if (cookies.length) {
                assert.ok(cookies.every((header) => header.includes('HttpOnly') && header.includes('SameSite=Lax')));
                cookie = cookies.map((header) => header.split(';')[0]).join('; ');
            }
            const data = await response.json();
            assert.equal(response.status, expected, JSON.stringify(data));
            return data;
        };
    }

    const owner = browser();
    const staff = browser();
    const outsider = browser();
    const password = 'synthetic-password';
    async function signUpAndSignIn(session, email) {
        const signup = await session('/auth/signup', 'POST', { email, password }, 201);
        assert.equal(signup.confirmationRequired, true);
        await session('/auth/signin', 'POST', { email, password });
    }
    await owner('/session', 'GET', undefined, 401);
    await signUpAndSignIn(owner, 'owner@foundation.example');
    assert.deepEqual((await owner('/session')).organizations, []);
    await owner('/organizations', 'POST', {}, 403, 'https://outside.example');
    const { id } = await owner('/organizations', 'POST',
        { name: 'Synthetic Shop', slug: 'foundation-integration', branchName: 'Main shop' }, 201);
    const org = await owner(`/organizations/${id}`);
    assert.equal(org.role, 'owner');
    assert.equal(org.branches[0].name, 'Main shop');
    assert.deepEqual(org.entitlements, []);
    await owner(`/organizations/${id}/branches`, 'POST', { name: 'Second shop', code: 'second' }, 201);
    const invite = await owner(`/organizations/${id}/invitations`, 'POST',
        { email: 'staff@foundation.example', role: 'staff' }, 201);
    await signUpAndSignIn(outsider, 'outsider@foundation.example');
    await outsider(`/organizations/${id}`, 'GET', undefined, 404);
    await outsider('/invitations/accept', 'POST', { token: invite.token }, 404);
    await signUpAndSignIn(staff, 'staff@foundation.example');
    await staff('/invitations/accept', 'POST', { token: invite.token });
    await staff('/invitations/accept', 'POST', { token: invite.token }, 404);
    const staffOrg = await staff(`/organizations/${id}`);
    assert.equal(staffOrg.role, 'staff');
    assert.deepEqual(staffOrg.branches, []);
    await staff(`/organizations/${id}/branches`, 'POST', { name: 'Denied', code: 'denied' }, 403);
    await owner('/auth/signout', 'POST', {});
    await owner('/session', 'GET', undefined, 401);
});
