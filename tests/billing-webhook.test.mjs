import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { createBillingWebhook } from '../server/billing.ts';

const secret = 'synthetic-webhook-key';
function webhook(type, data, signed = true) {
    const raw = JSON.stringify({ type, data });
    const timestamp = String(Date.now());
    const signature = createHmac('sha256', signed ? secret : 'other-key').update(timestamp).update(raw).digest('base64');
    return new Request('https://vardaan.example/api/v1/webhooks/cashfree', {
        method: 'POST', body: raw, headers: { 'x-webhook-timestamp': timestamp, 'x-webhook-signature': signature },
    });
}

test('signed sandbox webhooks re-fetch canonical status and only pass recurring charges to the worker', async () => {
    let kind = 'AUTH';
    let status = 'SUCCESS';
    const executions = [];
    let networkCalls = 0;
    const workerPool = {
        async connect() {
            return {
                async query(sql, args) {
                    executions.push({ sql, args });
                    return { rows: sql.includes('billing_refund_subscription') ? [{ id: 'subscription-test' }] : [] };
                },
                release() {},
            };
        },
    };
    const provider = {
        async subscription(id) {
            networkCalls += 1;
            return { id, currency: 'INR', status: 'ACTIVE', amountMinor: '29900', intervalMonths: 1 };
        },
        async payment(_, id) {
            networkCalls += 1;
            return { id, providerId: 'canonical-payment', kind, status, amountMinor: '29900',
                scheduleDate: '2026-12-03T03:30:00Z' };
        },
        async fetchRefund() {
            networkCalls += 1;
            return { id: 'provider-refund', paymentId: 'merchant-payment', status: 'SUCCESS', amountMinor: '100' };
        },
    };
    const handle = createBillingWebhook({ provider, workerPool, webhookSecret: secret });
    const data = { subscription_id: 'subscription-test', payment_id: 'merchant-payment', payment_amount: 1 };
    await assert.rejects(handle(webhook('SUBSCRIPTION_PAYMENT_SUCCESS', data, false)), /Invalid Cashfree webhook/);
    assert.equal(networkCalls, 0);
    await handle(webhook('SUBSCRIPTION_PAYMENT_SUCCESS', data));
    let applied = executions.findLast(({ sql }) => sql.includes('billing_apply_verified'));
    assert.deepEqual(applied.args.slice(4), [null, null, null, null, null, 'authorized', '29900', 1]);

    kind = 'CHARGE';
    status = 'PENDING';
    await assert.rejects(handle(webhook('SUBSCRIPTION_PAYMENT_SUCCESS', data)), /not yet confirmed/);
    assert.equal(executions.filter(({ sql }) => sql.includes('billing_apply_verified')).length, 1);

    status = 'SUCCESS';
    await handle(webhook('SUBSCRIPTION_PAYMENT_SUCCESS', data));
    applied = executions.findLast(({ sql }) => sql.includes('billing_apply_verified'));
    assert.deepEqual(applied.args.slice(4), ['merchant-payment', 'canonical-payment', 'paid', '29900',
        '2026-12-03T03:30:00Z', 'authorized', '29900', 1]);

    await handle(webhook('SUBSCRIPTION_REFUND_STATUS', { refund_id: 'provider-refund', payment_id: 'merchant-payment' }));
    assert.deepEqual(executions.findLast(({ sql }) => sql.includes('billing_refund_subscription')).args,
        ['provider-refund', 'merchant-payment']);
    assert.deepEqual(executions.findLast(({ sql }) => sql.includes('billing_apply_refund')).args.slice(3),
        ['subscription-test', 'provider-refund', 'succeeded', '100']);
});
