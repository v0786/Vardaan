import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const base = 'https://sandbox.cashfree.com/pg';
const version = '2026-01-01';
const maxMinor = 1_000_000_000_000n;
const idPattern = /^[A-Za-z0-9_.:-]{1,250}$/;
const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export class CashfreeError extends Error {
    readonly status: number;

    constructor(status: number, message: string) {
        super(message);
        this.name = 'CashfreeError';
        this.status = status;
    }
}

function unavailable() {
    return new CashfreeError(502, 'The Cashfree sandbox returned an unexpected response.');
}

function object(value: unknown): Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw unavailable();
    return value as Record<string, unknown>;
}

function identifier(value: unknown) {
    if (typeof value !== 'string' || !idPattern.test(value)) throw unavailable();
    return value;
}

function providerIdentifier(value: unknown) {
    return identifier(typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value);
}

function inputId(value: string) {
    if (!idPattern.test(value)) throw new CashfreeError(400, 'Invalid sandbox reference.');
    return value;
}

function requiredText(value: unknown, max = 250) {
    if (typeof value !== 'string' || !value.trim() || value.length > max) throw unavailable();
    return value;
}

function minorUnits(value: unknown) {
    const decimal = typeof value === 'number' && Number.isFinite(value) ? String(value) : value;
    if (typeof decimal !== 'string' || !/^\d{1,12}(\.\d{1,2})?$/.test(decimal)) throw unavailable();
    const [whole, fraction = ''] = decimal.split('.');
    const minor = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
    if (minor > maxMinor) throw unavailable();
    return minor.toString();
}

function toProviderAmount(value: string) {
    if (!/^[1-9]\d{0,12}$/.test(value) || BigInt(value) > maxMinor) {
        throw new CashfreeError(400, 'Invalid INR amount in minor units.');
    }
    return Number(value) / 100;
}

function state(value: unknown) {
    const word = requiredText(value, 64);
    if (!/^[A-Z_]+$/.test(word)) throw unavailable();
    return word;
}

function paymentSchedule(value: unknown): string | null {
    if (value === null || value === undefined || value === '') return null;
    const date = requiredText(value, 40);
    if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(date)) throw unavailable();
    return date;
}

export type CheckoutInput = {
    subscriptionId: string;
    customerName: string;
    email: string;
    phone: string;
    planName: string;
    amountMinor: string;
    intervalMonths: number;
    requestId: string;
    returnUrl: string;
};

export type RefundInput = {
    subscriptionId: string;
    paymentId: string;
    refundId: string;
    amountMinor: string;
    requestId: string;
    simulation?: 'SUCCESS' | 'FAILED' | 'PENDING';
};

export function createCashfree({ clientId, clientSecret }: { clientId: string; clientSecret: string }) {
    if (!clientId.trim() || !clientSecret.trim()) throw new Error('Missing Cashfree sandbox credentials.');

    async function request(path: string, payload?: object, requestId?: string) {
        const headers = new Headers({
            accept: 'application/json',
            'x-api-version': version,
            'x-client-id': clientId,
            'x-client-secret': clientSecret,
        });
        if (payload) {
            if (!requestId || !uuidPattern.test(requestId)) {
                throw new CashfreeError(400, 'Invalid sandbox idempotency key.');
            }
            headers.set('content-type', 'application/json');
            headers.set('x-idempotency-key', requestId);
        }
        let response: Response;
        try {
            response = await fetch(base + path, {
                method: payload ? 'POST' : 'GET', headers, body: payload ? JSON.stringify(payload) : undefined,
                redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000),
            });
        } catch {
            throw new CashfreeError(503, 'The Cashfree sandbox is temporarily unavailable.');
        }
        if (!response.ok) {
            if (response.status === 404) throw new CashfreeError(404, 'The Cashfree sandbox record was not found.');
            if (response.status === 409) throw new CashfreeError(409, 'The Cashfree sandbox request conflicts with an earlier request.');
            if (response.status === 429 || response.status >= 500) {
                throw new CashfreeError(503, 'The Cashfree sandbox is temporarily unavailable.');
            }
            throw new CashfreeError(502, 'Cashfree rejected the sandbox request.');
        }
        try { return object(await response.json()); } catch { throw unavailable(); }
    }

    function subscriptionPath(id: string) {
        return `/subscriptions/${encodeURIComponent(inputId(id))}`;
    }

    function readRefund(data: Record<string, unknown>, expectedRefund: string) {
        const id = identifier(data.refund_id);
        if (id !== expectedRefund) throw unavailable();
        return {
            id, providerId: data.cf_refund_id == null ? null : providerIdentifier(data.cf_refund_id),
            paymentId: identifier(data.payment_id), amountMinor: minorUnits(data.refund_amount),
            status: state(data.refund_status),
        };
    }

    return {
        async checkout(input: CheckoutInput) {
            const amount = toProviderAmount(input.amountMinor);
            if (!Number.isInteger(input.intervalMonths) || input.intervalMonths < 1 || input.intervalMonths > 12
                || input.planName.length > 40 || !input.planName.trim()
                || !input.customerName.trim() || input.customerName.length > 100
                || !/^\d{10}$/.test(input.phone) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) {
                throw new CashfreeError(400, 'Check the sandbox checkout customer and plan details.');
            }
            const returnUrl = URL.parse(input.returnUrl);
            if (!returnUrl || returnUrl.protocol !== 'https:' || returnUrl.username || returnUrl.password) {
                throw new CashfreeError(400, 'Cashfree requires a valid HTTPS return URL.');
            }
            const id = inputId(input.subscriptionId);
            const data = await request('/subscriptions', {
                subscription_id: id,
                customer_details: {
                    customer_name: input.customerName, customer_email: input.email, customer_phone: input.phone,
                },
                plan_details: {
                    plan_name: input.planName, plan_type: 'PERIODIC', plan_currency: 'INR',
                    plan_amount: amount, plan_max_amount: amount, plan_max_cycles: 12,
                    plan_intervals: input.intervalMonths, plan_interval_type: 'MONTH',
                },
                authorization_details: {
                    authorization_amount: 1, authorization_amount_refund: true, payment_methods: ['upi', 'card'],
                },
                subscription_meta: { return_url: returnUrl.href },
            }, input.requestId);
            if (identifier(data.subscription_id) !== id) throw unavailable();
            return { sessionId: requiredText(data.subscription_session_id, 1024) };
        },
        async subscription(id: string) {
            const data = await request(subscriptionPath(id));
            if (identifier(data.subscription_id) !== id) throw unavailable();
            const plan = object(data.plan_details);
            if (plan.plan_type !== 'PERIODIC' || plan.plan_interval_type !== 'MONTH'
                || typeof plan.plan_intervals !== 'number' || !Number.isInteger(plan.plan_intervals)
                || plan.plan_intervals < 1 || plan.plan_intervals > 12
                || typeof plan.plan_currency !== 'string' || !/^[A-Z]{3}$/.test(plan.plan_currency)) throw unavailable();
            return { id, status: state(data.subscription_status), currency: plan.plan_currency,
                amountMinor: minorUnits(plan.plan_recurring_amount), intervalMonths: plan.plan_intervals };
        },
        async payment(subscriptionId: string, paymentId: string) {
            const data = await request(`${subscriptionPath(subscriptionId)}/payments/${encodeURIComponent(inputId(paymentId))}`);
            if (identifier(data.subscription_id) !== subscriptionId || identifier(data.payment_id) !== paymentId) throw unavailable();
            const kind = state(data.payment_type);
            if (kind !== 'AUTH' && kind !== 'CHARGE') throw unavailable();
            return { id: paymentId, providerId: data.cf_payment_id == null ? null : providerIdentifier(data.cf_payment_id),
                kind, status: state(data.payment_status), amountMinor: minorUnits(data.payment_amount),
                scheduleDate: paymentSchedule(data.payment_schedule_date) };
        },
        async cancel(subscriptionId: string, requestId: string) {
            const data = await request(`${subscriptionPath(subscriptionId)}/manage`, {
                subscription_id: subscriptionId, action: 'CANCEL',
            }, requestId);
            if (identifier(data.subscription_id) !== subscriptionId) throw unavailable();
            return { status: state(data.subscription_status) };
        },
        async refund(input: RefundInput) {
            const id = inputId(input.refundId);
            const paymentId = inputId(input.paymentId);
            const data = await request(`${subscriptionPath(input.subscriptionId)}/refunds`, {
                subscription_id: input.subscriptionId, payment_id: paymentId, refund_id: id,
                refund_amount: toProviderAmount(input.amountMinor), refund_speed: 'STANDARD',
                refund_note: input.simulation ?? 'SUCCESS',
            }, input.requestId);
            const refund = readRefund(data, id);
            if (refund.paymentId !== paymentId || refund.amountMinor !== input.amountMinor) throw unavailable();
            return refund;
        },
        async fetchRefund(subscriptionId: string, refundId: string) {
            const data = await request(`${subscriptionPath(subscriptionId)}/refunds/${encodeURIComponent(inputId(refundId))}`);
            return readRefund(data, refundId);
        },
    };
}

function webhookError() {
    return new CashfreeError(400, 'Invalid Cashfree webhook.');
}

export function verifyCashfreeWebhook(raw: Buffer, headers: Headers, secret: string, now = Date.now()) {
    const timestamp = headers.get('x-webhook-timestamp');
    const signature = headers.get('x-webhook-signature');
    if (!timestamp || !/^\d{13}$/.test(timestamp) || !signature || !/^[A-Za-z0-9+/]{43}=$/.test(signature)
        || !secret || raw.byteLength === 0 || raw.byteLength > 262144) throw webhookError();
    const age = now - Number(timestamp);
    if (!Number.isFinite(age) || age < -300_000 || age > 7 * 86_400_000) throw webhookError();

    const calculated = createHmac('sha256', secret).update(timestamp).update(raw).digest();
    const supplied = Buffer.from(signature, 'base64');
    if (supplied.byteLength !== calculated.byteLength || !timingSafeEqual(calculated, supplied)) throw webhookError();

    try {
        const event = object(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)));
        const type = state(event.type);
        const data = object(event.data);
        const nested = data.subscription_details ? object(data.subscription_details) : undefined;
        const subscriptionId = data.subscription_id ?? nested?.subscription_id;
        const paymentId = data.payment_id;
        const refundId = data.refund_id;
        const bodyDigest = createHash('sha256').update(raw).digest();
        return {
            type,
            subscriptionId: subscriptionId == null ? undefined : identifier(subscriptionId),
            paymentId: paymentId == null ? undefined : identifier(paymentId),
            refundId: refundId == null ? undefined : identifier(refundId),
            dedupeKey: bodyDigest.toString('hex'),
            bodyDigest,
        };
    } catch {
        throw webhookError();
    }
}
