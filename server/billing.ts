import type { Pool, PoolClient } from 'pg';
import type { AuthIdentity } from './auth.ts';
import { createCashfree, verifyCashfreeWebhook } from './cashfree.ts';
import { DataError } from './data-error.ts';
import { uuid } from './modules.ts';
import { readRequestBytes } from './request-body.ts';

type Run = <T>(actor: AuthIdentity, organizationId: string, query: (client: PoolClient) => Promise<T>) => Promise<T>;

type Plan = { id: string; name: string; amountMinor: string; currency: string; intervalMonths: number };
type Subscription = { id: string; status: string; mandateStatus: string; periodEnd: string | null; cancelAtPeriodEnd: boolean };
type Payment = { id: string; amountMinor: string; status: string; refundableMinor: string };
type Overview = { plans: Plan[]; subscription: Subscription | null; payments?: Payment[] };
type Checkout = { id: string; providerId: string; planName: string; amountMinor: string; intervalMonths: number; currency: string };
type Refund = { id: string; providerRefundId: string; subscriptionProviderId: string; paymentProviderId: string; amountMinor: string; status: string };

async function rpc<T>(client: PoolClient, sql: string, values: unknown[] = []) {
    const result = await client.query<{ result: T }>(sql, values);
    const payload = result.rows[0]?.result;
    if (payload == null) throw new DataError(404, 'This billing record is unavailable.');
    return payload;
}

export function createBillingStore(run: Run) {
    return {
        status: (actor: AuthIdentity, org: string) => run(actor, org, (client) =>
            rpc<Overview>(client, 'SELECT vardaan.billing_overview() AS result')),
        reserveCheckout: (actor: AuthIdentity, org: string, planId: string, requestKey: string) => run(actor, org, (client) =>
            rpc<Checkout>(client, 'SELECT vardaan.reserve_billing_checkout($1,$2) AS result', [planId, requestKey])),
        cancelContext: (actor: AuthIdentity, org: string) => run(actor, org, (client) =>
            rpc<{ id: string; providerId: string; alreadyCancelled?: boolean }>(client, 'SELECT vardaan.billing_cancel_context() AS result')),
        markCancelled: (actor: AuthIdentity, org: string, id: string) => run(actor, org, async (client) => {
            await client.query('SELECT vardaan.billing_mark_cancelled($1)', [id]);
        }),
        reserveRefund: (actor: AuthIdentity, org: string, paymentId: string, requestKey: string, amount: string, reason: string) =>
            run(actor, org, (client) => rpc<Refund>(client,
                'SELECT vardaan.reserve_billing_refund($1,$2,$3,$4) AS result', [paymentId, requestKey, amount, reason])),
    };
}

type BillingProvider = ReturnType<typeof createCashfree>;
type BillingStore = ReturnType<typeof createBillingStore>;
type BillingSettings = { provider: BillingProvider; webhookSecret: string; workerPool: Pool };

function required(value: unknown, field: string, maximum: number) {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > maximum) {
        throw new DataError(400, `Enter a valid ${field}.`);
    }
    return value.trim();
}

export function createBillingActions(store: BillingStore, settings: BillingSettings | undefined, origin: string) {
    return async (actor: AuthIdentity, org: string, action: string, input?: Record<string, unknown>) => {
        const overview = await store.status(actor, org);
        if (action === 'status' && !input) return { configured: !!settings, ...overview };
        if (!settings) throw new DataError(503, 'Cashfree sandbox billing is not configured.');
        if (!input) throw new DataError(405, 'This billing action requires a POST request.');
        const { provider } = settings;
        if (action === 'checkout') {
            const planId = uuid(input.planId, 'plan');
            const requestKey = uuid(input.requestKey, 'request key');
            const customerName = required(input.name, 'billing name', 100);
            const phone = required(input.phone, 'billing phone', 16).replace(/\s/g, '');
            if (!/^[6-9]\d{9}$/.test(phone)) throw new DataError(400, 'Enter a 10-digit Indian mobile number.');
            const returnUrl = new URL('/', origin);
            if (returnUrl.protocol !== 'https:') throw new DataError(503, 'Sandbox checkout requires an HTTPS app origin.');
            returnUrl.searchParams.set('billing', 'return');
            returnUrl.searchParams.set('billingOrg', org);
            const reservation = await store.reserveCheckout(actor, org, planId, requestKey);
            const checkout = await provider.checkout({
                subscriptionId: reservation.providerId, customerName, email: actor.email, phone,
                planName: reservation.planName, amountMinor: reservation.amountMinor, intervalMonths: reservation.intervalMonths,
                requestId: requestKey, returnUrl: returnUrl.href,
            });
            return { sessionId: checkout.sessionId };
        }
        if (action === 'cancel') {
            const context = await store.cancelContext(actor, org);
            if (context.alreadyCancelled) return { ok: true };
            const cancellation = await provider.cancel(context.providerId, context.id);
            const cancelled = statusForMandate(cancellation.status) === 'revoked';
            if (cancelled) await store.markCancelled(actor, org, context.id);
            return { ok: true, pending: !cancelled };
        }
        if (action === 'refund') {
            const paymentId = uuid(input.paymentId, 'payment');
            const requestKey = uuid(input.requestKey, 'request key');
            const amount = required(input.amountMinor, 'refund amount', 18);
            if (!/^[1-9]\d{0,17}$/.test(amount)) throw new DataError(400, 'Enter an exact positive refund amount.');
            const reservation = await store.reserveRefund(actor, org, paymentId, requestKey, amount,
                input.reason === undefined ? 'Owner requested sandbox refund' : required(input.reason, 'refund reason', 240));
            if (reservation.status !== 'pending') return { ok: true, status: reservation.status };
            await provider.refund({
                subscriptionId: reservation.subscriptionProviderId, paymentId: reservation.paymentProviderId,
                refundId: reservation.providerRefundId, amountMinor: reservation.amountMinor, requestId: requestKey,
            });
            return { ok: true };
        }
        throw new DataError(404, 'This billing endpoint was not found.');
    };
}

const paidEvents = new Set(['SUBSCRIPTION_PAYMENT_SUCCESS', 'SUBSCRIPTION_PAYMENT_FAILED',
    'SUBSCRIPTION_PAYMENT_CANCELLED']);
const mandateEvents = new Set(['SUBSCRIPTION_STATUS_CHANGED', 'SUBSCRIPTION_AUTH_STATUS']);
const statusForMandate = (value: string) => {
    if (value === 'ACTIVE') return 'authorized';
    if (['CANCELLED', 'CUSTOMER_CANCELLED', 'EXPIRED', 'COMPLETED'].includes(value)) return 'revoked';
    if (['INITIALIZED', 'BANK_APPROVAL_PENDING'].includes(value)) return 'pending';
    return null;
};
const statusForPayment = (value: string) => {
    if (value === 'SUCCESS') return 'paid';
    if (['FAILED', 'CANCELLED', 'USER_DROPPED'].includes(value)) return 'failed';
    return 'pending';
};
const statusForRefund = (value: string) => {
    if (value === 'SUCCESS' || value === 'PROCESSED') return 'succeeded';
    if (['FAILED', 'CANCELLED', 'CANCEL'].includes(value)) return 'failed';
    return 'pending';
};

async function asWorker<T>(pool: Pool, work: (client: PoolClient) => Promise<T>) {
    const client = await pool.connect();
    let discard = false;
    try {
        await client.query('BEGIN');
        await client.query('SET LOCAL ROLE vardaan_billing_worker');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
    } catch (error) {
        try { await client.query('ROLLBACK'); } catch { discard = true; }
        throw error;
    } finally {
        client.release(discard);
    }
}

export function createBillingWebhook(settings: BillingSettings | undefined) {
    return async (request: Request) => {
        if (!settings) throw new DataError(503, 'Cashfree sandbox billing is not configured.');
        const raw = await readRequestBytes(request, 65536);
        if (raw.byteLength === 0) throw new DataError(400, 'Invalid webhook body size.');
        const event = verifyCashfreeWebhook(raw, request.headers, settings.webhookSecret);
        const { provider, workerPool } = settings;
        let subscriptionId = event.subscriptionId;
        if (event.type === 'SUBSCRIPTION_REFUND_STATUS') {
            if (!event.refundId || !event.paymentId) throw new DataError(400, 'Missing refund or payment identifier.');
            const reservation = await asWorker(workerPool, (client) => client.query<{ id: string | null }>(
                'SELECT vardaan.billing_refund_subscription($1,$2) AS id', [event.refundId, event.paymentId]));
            subscriptionId = reservation.rows[0]?.id ?? undefined;
            if (!subscriptionId) return { received: true };
        }
        if (!paidEvents.has(event.type) && !mandateEvents.has(event.type) && event.type !== 'SUBSCRIPTION_REFUND_STATUS') {
            return { received: true };
        }
        if (!subscriptionId) throw new DataError(400, 'Missing subscription identifier.');
        const subscription = await provider.subscription(subscriptionId);
        if (subscription.id !== subscriptionId || subscription.currency !== 'INR') {
            throw new DataError(400, 'The canonical provider subscription did not match.');
        }
        const base = [event.dedupeKey, event.bodyDigest, event.type, subscription.id];
        if (event.type === 'SUBSCRIPTION_REFUND_STATUS') {
            if (!event.refundId) throw new DataError(400, 'Missing refund identifier.');
            const refund = await provider.fetchRefund(subscriptionId, event.refundId);
            if (refund.id !== event.refundId || refund.paymentId !== event.paymentId) throw new DataError(400, 'The canonical provider refund did not match.');
            await asWorker(workerPool, (client) => client.query(
                'SELECT vardaan.billing_apply_refund($1,$2,$3,$4,$5,$6,$7)',
                [...base, refund.id, statusForRefund(refund.status), refund.amountMinor]));
            return { received: true };
        }
        const mandate = statusForMandate(subscription.status);
        const subscriptionArgs = [subscription.amountMinor, subscription.intervalMonths];
        let charge: (string | null)[] = [null, null, null, null, null];
        if (paidEvents.has(event.type)) {
            if (!event.paymentId) throw new DataError(400, 'Missing payment identifier.');
            const payment = await provider.payment(subscriptionId, event.paymentId);
            if (payment.id !== event.paymentId) throw new DataError(400, 'The canonical provider payment did not match.');
            if (payment.kind === 'CHARGE') {
                const status = statusForPayment(payment.status);
                if (!payment.providerId || !payment.scheduleDate) {
                    throw new DataError(503, 'The canonical payment schedule is not yet available.');
                }
                if (event.type === 'SUBSCRIPTION_PAYMENT_SUCCESS' && status === 'pending') {
                    throw new DataError(503, 'The successful payment is not yet confirmed by the provider.');
                }
                charge = [payment.id, payment.providerId, status, payment.amountMinor, payment.scheduleDate];
            }
        }
        if (!charge[2] && !mandate) return { received: true };
        await asWorker(workerPool, (client) => client.query(
            'SELECT vardaan.billing_apply_verified($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
            [...base, ...charge, mandate, ...subscriptionArgs]));
        return { received: true };
    };
}
