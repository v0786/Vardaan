import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { test } from 'node:test';
import { CashfreeError, createCashfree, verifyCashfreeWebhook } from '../server/cashfree.ts';

const secrets = { clientId: 'synthetic-id', clientSecret: 'synthetic-secret' };
const base = 'https://sandbox.cashfree.com/pg';
const requestId = '7e7c2369-94a0-492d-9f1a-7bd856ddd041';
const checkout = {
    subscriptionId: 'vardaan-example', customerName: 'Test Customer',
    email: 'test@example.test', phone: '9900755700', planName: 'Vardaan sandbox',
    amountMinor: '29999', intervalMonths: 1, requestId, returnUrl: 'https://example.test/',
};

test('sandbox checkout, canonical reads, cancel and refunds use documented request shapes', async (context) => {
    const requests = [];
    const subscription = {
        subscription_id: checkout.subscriptionId, subscription_status: 'ACTIVE',
        plan_details: { plan_type: 'PERIODIC', plan_interval_type: 'MONTH', plan_intervals: 1,
            plan_currency: 'INR', plan_recurring_amount: 299.99 },
    };
    const payment = {
        subscription_id: checkout.subscriptionId, payment_id: 'payment-1', cf_payment_id: '3827816',
        payment_status: 'SUCCESS', payment_type: 'CHARGE', payment_amount: '299.99',
        payment_schedule_date: '2026-12-05T18:03:00+05:30',
    };
    const refund = {
        refund_id: 'refund-1', payment_id: 'payment-1', cf_refund_id: 'provider-refund-1',
        refund_status: 'SUCCESS', refund_amount: 149.99,
    };
    const answers = [
        { ...subscription, subscription_session_id: 'synthetic-session' }, subscription, payment,
        { ...subscription, subscription_status: 'CANCELLED' }, refund, refund,
    ];

    context.mock.method(globalThis, 'fetch', async (url, init) => {
        requests.push({ url, ...init });
        return Response.json(answers.shift());
    });
    const provider = createCashfree(secrets);
    assert.deepEqual(await provider.checkout(checkout), { sessionId: 'synthetic-session' });
    assert.deepEqual(await provider.subscription(checkout.subscriptionId), {
        id: checkout.subscriptionId, status: 'ACTIVE', currency: 'INR', amountMinor: '29999', intervalMonths: 1,
    });
    assert.deepEqual(await provider.payment(checkout.subscriptionId, 'payment-1'), {
        id: 'payment-1', providerId: '3827816', kind: 'CHARGE', status: 'SUCCESS', amountMinor: '29999',
        scheduleDate: '2026-12-05T18:03:00+05:30',
    });
    assert.deepEqual(await provider.cancel(checkout.subscriptionId, requestId), { status: 'CANCELLED' });
    const refundInput = {
        subscriptionId: checkout.subscriptionId, paymentId: 'payment-1', refundId: 'refund-1',
        amountMinor: '14999', requestId,
    };
    const refundRead = await provider.refund(refundInput);
    assert.deepEqual(refundRead, { id: 'refund-1', providerId: 'provider-refund-1',
        paymentId: 'payment-1', status: 'SUCCESS', amountMinor: '14999' });
    assert.deepEqual(await provider.fetchRefund(checkout.subscriptionId, 'refund-1'), refundRead);

    assert.deepEqual(requests.map(({ url }) => url), [
        `${base}/subscriptions`,
        `${base}/subscriptions/vardaan-example`,
        `${base}/subscriptions/vardaan-example/payments/payment-1`,
        `${base}/subscriptions/vardaan-example/manage`,
        `${base}/subscriptions/vardaan-example/refunds`,
        `${base}/subscriptions/vardaan-example/refunds/refund-1`,
    ]);
    for (const item of requests) {
        assert.equal(item.headers.get('x-api-version'), '2026-01-01');
        assert.equal(item.headers.get('x-client-id'), secrets.clientId);
        assert.equal(item.headers.get('x-client-secret'), secrets.clientSecret);
        assert.equal(item.headers.get('x-idempotency-key'), item.method === 'POST' ? requestId : null);
        assert.equal(item.redirect, 'error');
    }
    const created = JSON.parse(requests[0].body);
    assert.equal(created.plan_details.plan_amount, 299.99);
    assert.equal(created.plan_details.plan_max_amount, 299.99);
    assert.equal(created.authorization_details.authorization_amount, 1);
    assert.equal(created.authorization_details.authorization_amount_refund, true);
    assert.equal(JSON.parse(requests[3].body).action, 'CANCEL');
    assert.equal(JSON.parse(requests[4].body).refund_amount, 149.99);
});

test('canonical reads fail closed on mismatched identifiers and money precision', async (context) => {
    context.mock.method(globalThis, 'fetch', async () => Response.json({
        subscription_id: checkout.subscriptionId, payment_id: 'payment-other', cf_payment_id: '1',
        payment_status: 'SUCCESS', payment_type: 'CHARGE', payment_amount: '299.999',
    }));
    const provider = createCashfree(secrets);
    await assert.rejects(provider.payment(checkout.subscriptionId, 'payment-1'), CashfreeError);
    await assert.rejects(provider.payment(checkout.subscriptionId, 'payment-other'), CashfreeError);
    await assert.rejects(provider.checkout({ ...checkout, returnUrl: 'http://example.test/' }), (error) => error.status === 400);
    await assert.rejects(provider.cancel(checkout.subscriptionId, 'not-a-uuid'), (error) => error.status === 400);
});

test('provider failures return a safe message without echoing upstream data', async (context) => {
    context.mock.method(globalThis, 'fetch', async () => Response.json({ secret: 'do not echo this' }, { status: 401 }));
    await assert.rejects(createCashfree(secrets).subscription(checkout.subscriptionId), (error) =>
        error.status === 502 && !error.message.includes('do not echo'));
});

const now = 1796509400000;

function signed(raw, timestamp = String(now)) {
    return new Headers({
        'x-webhook-timestamp': timestamp,
        'x-webhook-signature': createHmac('sha256', secrets.clientSecret).update(timestamp).update(raw).digest('base64'),
    });
}

test('webhook accepts valid raw signatures, strips unverified money and dedupes deliveries', () => {
    const raw = Buffer.from('{ "type": "SUBSCRIPTION_PAYMENT_SUCCESS", "data": { "subscription_id":"sub-1","payment_id":"pay-1","payment_amount":299.00 } }');
    const verified = verifyCashfreeWebhook(raw, signed(raw), secrets.clientSecret, now);
    assert.equal(verified.type, 'SUBSCRIPTION_PAYMENT_SUCCESS');
    assert.equal(verified.subscriptionId, 'sub-1');
    assert.equal(verified.paymentId, 'pay-1');
    assert.equal(verified.dedupeKey, createHash('sha256').update(raw).digest('hex'));
    assert.equal(verified.bodyDigest.toString('hex'), verified.dedupeKey);
    assert.equal(verified.amountMinor, undefined);
    assert.equal(verifyCashfreeWebhook(raw, signed(raw, String(now + 1000)), secrets.clientSecret, now).dedupeKey, verified.dedupeKey);
    const changed = Buffer.from(JSON.stringify(JSON.parse(raw)));
    assert.throws(() => verifyCashfreeWebhook(changed, signed(raw), secrets.clientSecret, now), CashfreeError);
    assert.throws(() => verifyCashfreeWebhook(raw, signed(raw, String(now - 8 * 86400000)), secrets.clientSecret, now), CashfreeError);
    assert.throws(() => verifyCashfreeWebhook(raw, signed(raw, String(now + 600000)), secrets.clientSecret, now), CashfreeError);
    assert.throws(() => verifyCashfreeWebhook(raw, new Headers(), secrets.clientSecret, now), CashfreeError);
    const nested = Buffer.from(JSON.stringify({ type: 'SUBSCRIPTION_STATUS_CHANGED',
        data: { subscription_details: { subscription_id: 'nested-1' } } }));
    assert.equal(verifyCashfreeWebhook(nested, signed(nested), secrets.clientSecret, now).subscriptionId, 'nested-1');
    const refund = Buffer.from(JSON.stringify({ type: 'SUBSCRIPTION_REFUND_STATUS', data: { refund_id: 'refund-1', payment_id: 'pay-1' } }));
    assert.equal(verifyCashfreeWebhook(refund, signed(refund), secrets.clientSecret, now).refundId, 'refund-1');
});
