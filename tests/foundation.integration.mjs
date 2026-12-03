import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import pg from 'pg';
import { createApp } from '../server/app.ts';
import { createSupabaseAuth } from '../server/auth.ts';
import { createDatabase } from '../server/database.ts';

const origin = 'https://vardaan.example';

test('onboarding, CRM, HR, purchasing, concurrent POS, financial reconciliation and sandbox billing across isolated sessions', async (t) => {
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
    const webhookSecret = 'synthetic-billing-integration-secret';
    let checkoutInput;
    let refundInput;
    let mandateStatus = 'ACTIVE';
    let chargeKind = 'AUTH';
    let providerPaymentStatus = 'SUCCESS';
    const billingProvider = {
        async checkout(input) { checkoutInput = input; return { sessionId: 'synthetic-provider-session' }; },
        async subscription(id) { return { id, status: mandateStatus, currency: 'INR', amountMinor: '29900', intervalMonths: 1 }; },
        async payment(_, id) { return { id, providerId: 'provider-canonical-test', kind: chargeKind, status: providerPaymentStatus,
            amountMinor: '29900', scheduleDate: new Date().toISOString() }; },
        async cancel() { mandateStatus = 'CANCELLED'; return { status: mandateStatus }; },
        async refund(input) { refundInput = input; return { status: 'INITIALIZED' }; },
        async fetchRefund() { return { id: refundInput.refundId, paymentId: refundInput.paymentId,
            status: 'SUCCESS', amountMinor: refundInput.amountMinor }; },
    };
    const app = createApp({ appOrigin: origin, db: createDatabase(pool), billing: {
        provider: billingProvider, workerPool: pool, webhookSecret,
    }, auth: createSupabaseAuth({
        url: `http://127.0.0.1:${provider.address().port}`, publishableKey: 'synthetic',
    }) });
    async function providerWebhook(type, data, expected = 200) {
        const raw = JSON.stringify({ type, data });
        const timestamp = String(Date.now());
        const signature = createHmac('sha256', webhookSecret).update(timestamp).update(raw).digest('base64');
        const response = await app(new Request(`${origin}/api/v1/webhooks/cashfree`, {
            method: 'POST', body: raw, headers: { 'x-webhook-timestamp': timestamp, 'x-webhook-signature': signature },
        }));
        assert.equal(response.status, expected, await response.text());
    }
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
            const data = response.headers.get('content-type')?.startsWith('text/csv')
                ? await response.text() : await response.json();
            if (Array.isArray(expected)) {
                assert.ok(expected.includes(response.status), JSON.stringify(data));
                return { status: response.status, data };
            }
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
    const memberList = await owner(`/organizations/${id}/members`);
    const staffMember = memberList.items.find((member) => member.email === 'staff@foundation.example');
    assert.equal(staffMember.role, 'staff');
    const branchId = org.branches[0].id;
    const accessPath = `/organizations/${id}/members/${staffMember.id}/branches`;
    const crm = `/organizations/${id}/crm`;
    const hr = `/organizations/${id}/hr`;
    await staff(`${crm}/contacts`, 'POST', { name: 'Denied', branchId }, 403);
    await owner(accessPath, 'POST', { branchId, granted: true });
    assert.equal((await staff(`/organizations/${id}`)).branches[0].id, branchId);
    await outsider(`${crm}/contacts`, 'GET', undefined, 403);
    const { id: contactId } = await staff(`${crm}/contacts`, 'POST', { name: 'Synthetic buyer', branchId }, 201);
    const { id: leadId } = await staff(`${crm}/leads`, 'POST', { title: 'Synthetic lead', contactId, branchId }, 201);
    await staff(`${crm}/leads/${leadId}/stage`, 'POST', { stage: 'qualified' });
    const converted = await staff(`${crm}/leads/${leadId}/convert`, 'POST', {});
    assert.equal(converted.contactId, contactId);
    assert.equal((await staff(`${crm}/leads/${leadId}/convert`, 'POST', {})).contactId, contactId);
    const leads = await staff(`${crm}/leads?q=synthetic&branch=${branchId}`);
    assert.equal(leads.items[0].stage, 'won');
    const { id: activityId } = await staff(`${crm}/activities`, 'POST', { title: 'Follow up', leadId }, 201);
    await staff(`${crm}/activities/${activityId}/complete`, 'POST', {});
    assert.ok((await staff(`${crm}/activities`)).items[0].completedAt);
    await staff(`${crm}/contacts?format=csv`, 'GET', undefined, 403);
    const csv = await owner(`${crm}/contacts?format=csv`);
    assert.match(csv, /Synthetic buyer/);
    await owner(accessPath, 'POST', { branchId, granted: false });
    assert.deepEqual((await staff(`${crm}/contacts`)).items, []);
    await staff(`${hr}/employees`, 'GET', undefined, 403);
    const { id: employeeId } = await owner(`${hr}/employees`, 'POST',
        { name: 'Synthetic employee', number: 'TEST01', branchId }, 201);
    await owner(`${hr}/attendance`, 'POST', {
        employeeId, startedAt: '2026-12-03T09:00:00+05:30', endedAt: '2026-12-03T17:00:00+05:30',
    }, 201);
    await owner(`${hr}/leave`, 'POST', { employeeId, startsOn: '2026-12-06', endsOn: '2026-12-05' }, 400);
    const { id: leaveId } = await owner(`${hr}/leave`, 'POST',
        { employeeId, startsOn: '2026-12-05', endsOn: '2026-12-06' }, 201);
    await owner(`${hr}/leave/${leaveId}/decision`, 'POST', { decision: 'approved' });
    await owner(`${hr}/leave/${leaveId}/decision`, 'POST', { decision: 'rejected' }, 409);
    assert.equal((await owner(`${hr}/leave`)).items[0].status, 'approved');
    const inventory = `/organizations/${id}/inventory`;
    const pos = `/organizations/${id}/pos`;
    await staff(`${inventory}/catalog?branch=${branchId}`, 'GET', undefined, 403);
    const { id: variantId } = await owner(`${inventory}/catalog`, 'POST', {
        name: 'Rice', sku: 'TEST-RICE', unit: 'kg', currency: 'INR', unitPriceMinor: '8000', unitCostMinor: '5000',
    }, 201);
    const { id: supplierId } = await owner(`${inventory}/suppliers`, 'POST', { name: 'Synthetic supplier' }, 201);
    const { id: orderId } = await owner(`${inventory}/orders`, 'POST', {
        branchId, supplierId, number: 'PO-TEST01', currency: 'INR',
        items: [{ variantId, quantity: '1.5', unitCostMinor: '5000' }],
    }, 201);
    await owner(`${inventory}/orders/${orderId}/receive`, 'POST', {});
    await owner(`${inventory}/orders/${orderId}/receive`, 'POST', {});
    async function onHand() {
        const catalog = await owner(`${inventory}/catalog?branch=${branchId}`);
        return Number(catalog.items.find((item) => item.id === variantId)?.onHand);
    }
    assert.equal(await onHand(), 1.5);
    await owner(`${inventory}/adjust`, 'POST', { branchId, variantId, delta: '0.5', requestKey: 'adjust-once' }, 201);
    assert.equal(await onHand(), 2);
    const sale = { branchId, requestKey: 'sale-once', method: 'cash', items: [{ variantId, quantity: '1' }] };
    const duplicateCalls = await Promise.all([
        owner(`${pos}/sales`, 'POST', sale, 201),
        owner(`${pos}/sales`, 'POST', sale, 201),
    ]);
    assert.equal(duplicateCalls[0].id, duplicateCalls[1].id);
    assert.equal(await onHand(), 1);
    const saleDetails = await owner(`${pos}/sales/${duplicateCalls[0].id}`);
    assert.ok(saleDetails.number);
    assert.equal(saleDetails.totalMinor, '8000');
    await owner(`${pos}/sales`, 'POST', { ...sale, method: 'card' }, 409);
    const competingSales = await Promise.all([
        owner(`${pos}/sales`, 'POST', { ...sale, requestKey: 'compete-1' }, [201, 400, 409]),
        owner(`${pos}/sales`, 'POST', { ...sale, requestKey: 'compete-2' }, [201, 400, 409]),
    ]);
    assert.equal(competingSales.filter(({ status }) => status === 201).length, 1);
    assert.equal(await onHand(), 0);
    const listed = await owner(`${pos}/sales?branch=${branchId}`);
    assert.equal(listed.items.length, 2);
    assert.equal(new Set(listed.items.map(({ number }) => number)).size, 2);
    const returnRoute = `${pos}/sales/${duplicateCalls[0].id}/return`;
    const credit = await owner(returnRoute, 'POST', { requestKey: 'return-once' });
    assert.equal((await owner(returnRoute, 'POST', { requestKey: 'return-once' })).id, credit.id);
    assert.equal(await onHand(), 1);
    assert.equal((await owner(`${pos}/sales/${credit.id}`)).reversesSaleId, duplicateCalls[0].id);
    const finance = `/organizations/${id}/finance`;
    const parts = new Intl.DateTimeFormat('en', {
        timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date(saleDetails.soldAt));
    const businessDay = ['year', 'month', 'day'].map((type) => parts.find((part) => part.type === type).value).join('-');
    const query = `start=${businessDay}&end=${businessDay}&branch=${branchId}&currency=INR`;
    await staff(`${finance}/summary?${query}`, 'GET', undefined, 403);
    const posting = { branchId, currency: 'INR', businessDate: businessDay };
    const expense = { ...posting, description: 'Paper', amountMinor: '300', requestKey: 'finance-expense' };
    const expenseRecord = await owner(`${finance}/expenses`, 'POST', expense, 201);
    assert.equal((await owner(`${finance}/expenses`, 'POST', expense, 201)).id, expenseRecord.id);
    await owner(`${finance}/expenses`, 'POST', { ...expense, amountMinor: '301' }, 409);
    await owner(`${finance}/income`, 'POST',
        { ...posting, description: 'Packing service', amountMinor: '1200', requestKey: 'finance-income' }, 201);
    const summary = await owner(`${finance}/summary?${query}`);
    assert.deepEqual(
        [summary.netRevenueMinor, summary.cogsMinor, summary.grossMarginMinor, summary.expenseMinor,
            summary.otherIncomeMinor, summary.netCashMinor, summary.saleCount, summary.returnCount],
        ['8000', '5000', '3000', '300', '1200', '8900', '2', '1'],
    );
    await owner(`${finance}/summary?${query.replace('currency=INR', 'currency=USD')}`, 'GET', undefined, 400);
    const ledger = await owner(`${finance}/entries?${query}`);
    assert.equal(ledger.items.length, 5);
    const financialCsv = await owner(`${finance}/entries?${query}&format=csv`);
    assert.match(financialCsv, /Packing service/);
    const audit = await pool.query(`SELECT action FROM vardaan.audit_events
        WHERE organization_id = $1 AND action LIKE 'finance.%' ORDER BY action`, [id]);
    assert.equal(audit.rows.length, 3);
    const billing = `/organizations/${id}/billing`;
    const plan = (await pool.query("INSERT INTO vardaan.plans (code, name) VALUES ('synthetic-integration','Synthetic billing') RETURNING id")).rows[0].id;
    const version = (await pool.query(`INSERT INTO vardaan.plan_versions (plan_id, version, price_minor, currency, interval_months)
        VALUES ($1,1,29900,'INR',1) RETURNING id`, [plan])).rows[0].id;
    await pool.query('INSERT INTO vardaan.plan_features (plan_version_id,feature_code) VALUES ($1,$2)', [version, 'synthetic-feature']);
    await pool.query('INSERT INTO vardaan.sandbox_billing_offers (plan_version_id) VALUES ($1)', [version]);
    assert.equal((await owner(`${billing}/status`)).plans[0].amountMinor, '29900');
    await staff(`${billing}/status`, 'GET', undefined, 403);
    const session = await owner(`${billing}/checkout`, 'POST', {
        planId: version, name: 'Owner', phone: '9876543210', requestKey: randomUUID(),
    });
    assert.equal(session.sessionId, 'synthetic-provider-session');
    assert.equal(new URL(checkoutInput.returnUrl).searchParams.get('billingOrg'), id);
    assert.equal(checkoutInput.amountMinor, '29900');
    assert.deepEqual((await owner(`/organizations/${id}`)).entitlements, []);
    const charge = { subscription_id: checkoutInput.subscriptionId, payment_id: 'merchant-charge-1', payment_amount: 1 };
    await providerWebhook('SUBSCRIPTION_PAYMENT_SUCCESS', charge);
    assert.deepEqual((await owner(`/organizations/${id}`)).entitlements, []);
    chargeKind = 'CHARGE';
    providerPaymentStatus = 'FAILED';
    await providerWebhook('SUBSCRIPTION_PAYMENT_FAILED', charge);
    assert.deepEqual((await owner(`/organizations/${id}`)).entitlements, []);
    providerPaymentStatus = 'SUCCESS';
    await providerWebhook('SUBSCRIPTION_PAYMENT_SUCCESS', { ...charge, payment_amount: 2 });
    await providerWebhook('SUBSCRIPTION_PAYMENT_SUCCESS', { ...charge, payment_amount: 2 });
    assert.deepEqual((await owner(`/organizations/${id}`)).entitlements, ['synthetic-feature']);
    const paid = (await owner(`${billing}/status`)).payments.find((payment) => payment.status === 'paid');
    assert.equal(paid.refundableMinor, '29900');
    await owner(`${billing}/cancel`, 'POST', {});
    assert.deepEqual((await owner(`/organizations/${id}`)).entitlements, ['synthetic-feature']);
    await owner(`${billing}/refund`, 'POST', { paymentId: paid.id, amountMinor: '29900', requestKey: randomUUID() });
    await providerWebhook('SUBSCRIPTION_REFUND_STATUS', { refund_id: refundInput.refundId, payment_id: refundInput.paymentId });
    assert.deepEqual((await owner(`/organizations/${id}`)).entitlements, []);
    await owner('/auth/signout', 'POST', {});
    await owner('/session', 'GET', undefined, 401);
});
