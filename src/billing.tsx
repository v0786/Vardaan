import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { api, runMutation } from './api.ts';
import type { Organization } from './api.ts';
import { formValue } from './module-workspace.tsx';
import { displayMoney, moneyMinor, StockData, useStockData } from './stock-workspace.tsx';

type Plan = { id: string; name: string; amountMinor: string; currency: string; intervalMonths: number };
type Subscription = {
  id: string;
  status: string;
  mandateStatus: string;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  planId?: string;
  checkoutKey?: string;
};
type Payment = { id: string; amountMinor: string; status: string; refundableMinor: string; currency: string };
type BillingStatus = {
  configured: boolean;
  plans: Plan[];
  subscription: Subscription | null;
  payments?: Payment[];
};
type CashfreeCheckout = (options: { mode: 'sandbox' }) => {
  subscriptionsCheckout(options: { subsSessionId: string; redirectTarget: '_self' }):
    Promise<{ error?: unknown } | undefined>;
};

const sdkUrl = 'https://sdk.cashfree.com/js/v3/cashfree.js';
let sdkLoading: Promise<CashfreeCheckout> | undefined;

function cashfreeFactory() {
  return (window as Window & { Cashfree?: CashfreeCheckout }).Cashfree;
}

function loadCashfree() {
  const factory = cashfreeFactory();
  if (factory) return Promise.resolve(factory);
  sdkLoading ??= new Promise<CashfreeCheckout>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = sdkUrl;
    script.async = true;
    const failed = () => {
      window.clearTimeout(timeout);
      script.remove();
      reject(new Error('Cashfree checkout could not load. Try again.'));
    };
    const timeout = window.setTimeout(failed, 12_000);
    script.addEventListener('load', () => {
      const loaded = cashfreeFactory();
      if (!loaded) {
        failed();
        return;
      }
      window.clearTimeout(timeout);
      resolve(loaded);
    }, { once: true });
    script.addEventListener('error', failed, { once: true });
    document.head.append(script);
  }).catch((failure: unknown) => {
    sdkLoading = undefined;
    throw failure;
  });
  return sdkLoading;
}

function presentStatus(status: string) {
  const readable = status.toLowerCase().replaceAll('_', ' ');
  return readable.charAt(0).toUpperCase() + readable.slice(1);
}

function billingDate(value: string | null) {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium', timeZone: 'Asia/Kolkata',
  }).format(parsed);
}

export function billingAvailable(organization: Organization) {
  return organization.role === 'owner';
}

function CheckoutForm({ path, plans, resume, resumeKey, onRefresh }: {
  path: string; plans: Plan[]; resume: boolean; resumeKey?: string; onRefresh: (notice?: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cancelled = useRef(false);
  const checkout = useRef<{ intent: string; sessionId: string } | undefined>(undefined);
  useEffect(() => {
    cancelled.current = false;
    return () => { cancelled.current = true; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const planId = formValue(form, 'planId');
    const name = formValue(form, 'name').trim();
    const phone = formValue(form, 'phone').trim();
    setError('');
    if (!name || !/^[6-9]\d{9}$/.test(phone)) {
      setError('Enter a name and a 10-digit Indian mobile number.');
      return;
    }
    setBusy(true);
    try {
      const factory = await loadCashfree();
      if (cancelled.current) return;
      const payload = { planId, name, phone };
      const intent = JSON.stringify(payload);
      if (checkout.current?.intent !== intent) {
        const { sessionId } = resumeKey
          ? await api<{ sessionId: string }>(`${path}/checkout`, { body: { ...payload, requestKey: resumeKey } })
          : await runMutation<{ sessionId: string }>(`${path}/checkout`, payload, true);
        if (!sessionId) throw new Error('Cashfree did not return a checkout session.');
        if (cancelled.current) return;
        checkout.current = { intent, sessionId };
      }
      const result = await factory({ mode: 'sandbox' }).subscriptionsCheckout({
        subsSessionId: checkout.current.sessionId, redirectTarget: '_self',
      });
      if (result?.error) throw new Error('Cashfree checkout did not open. Try again.');
      if (!cancelled.current) onRefresh();
    } catch (failure) {
      if (!cancelled.current) setError(failure instanceof Error ? failure.message : 'Checkout could not open.');
    } finally {
      if (!cancelled.current) setBusy(false);
    }
  }

  return <section className="card stack">
    <h2>{resume ? 'Resume sandbox checkout' : 'Choose a sandbox subscription'}</h2>
    <form className="stack" onSubmit={(event) => void submit(event)}>
      <label>Plan<select name="planId" required>
        {plans.map(({ id, name, amountMinor, currency, intervalMonths }) =>
          <option key={id} value={id}>{name} · {displayMoney(amountMinor, currency)} every {intervalMonths === 1 ? 'month' : `${intervalMonths} months`}</option>)}
      </select></label>
      <label>Name<input name="name" autoComplete="name" required maxLength={100} /></label>
      <label>Indian mobile number<input name="phone" autoComplete="tel-national" type="tel"
        inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} required /></label>
      <button type="submit" disabled={busy}>{busy ? 'Opening Cashfree…' : 'Continue to sandbox checkout'}</button>
    </form>
    {error && <p className="feedback error" role="alert">{error}</p>}
  </section>;
}

function SubscriptionSummary({ subscription, configured, path, onRefresh }: {
  subscription: Subscription | null; configured: boolean; path: string; onRefresh: (notice?: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canCancel = configured && subscription && !subscription.cancelAtPeriodEnd
    && ['active', 'pending', 'past_due', 'trialing'].includes(subscription.status);

  async function cancel() {
    setBusy(true);
    setError('');
    try {
      const result = await api<{ pending?: boolean }>(`${path}/cancel`, { body: {} });
      setConfirming(false);
      onRefresh(result.pending ? 'Cancellation is awaiting Cashfree confirmation.' : undefined);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Cancellation could not be requested.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="card stack">
    <h2>Subscription</h2>
    {subscription ? <>
      <dl className="overview-metrics">
        <div><dt>Mandate authorization</dt><dd>{presentStatus(subscription.mandateStatus)}</dd></div>
        <div><dt>Subscription status</dt><dd>{presentStatus(subscription.status)}</dd></div>
        <div><dt>Paid through</dt><dd>{billingDate(subscription.periodEnd)}</dd></div>
      </dl>
      {subscription.cancelAtPeriodEnd && <p className="feedback" role="status">Automatic renewal is canceled. Any verified paid period is shown above.</p>}
      {canCancel && (confirming ? <div className="stack">
        <p>Cancel automatic renewal for this sandbox subscription?</p>
        <div className="inline-actions">
          <button type="button" disabled={busy} onClick={() => void cancel()}>{busy ? 'Requesting cancellation…' : 'Confirm cancellation'}</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => setConfirming(false)}>Keep subscription</button>
        </div>
      </div> : <div><button type="button" className="secondary" onClick={() => setConfirming(true)}>Cancel renewal</button></div>)}
    </> : <p className="muted">No sandbox subscription yet.</p>}
    {error && <p className="feedback error" role="alert">{error}</p>}
  </section>;
}

function RefundForm({ payment, path, onRefresh, onClose }: {
  payment: Payment; path: string; onRefresh: (notice?: string) => void; onClose: () => void;
}) {
  const [amount, setAmount] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    try {
      const minor = moneyMinor(formValue(new FormData(event.currentTarget), 'amount').trim());
      if (BigInt(minor) <= 0n || BigInt(minor) > BigInt(payment.refundableMinor)) {
        throw new Error('Enter an amount within the refundable balance.');
      }
      setAmount(minor);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Enter a valid refund amount.');
    }
  }

  async function refund() {
    if (amount === undefined || busy) return;
    setBusy(true);
    setError('');
    try {
      await runMutation(`${path}/refund`, { paymentId: payment.id, amountMinor: amount }, true);
      onClose();
      onRefresh('Sandbox refund requested. Refresh to see the verified payment status.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The refund could not be requested.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="stack stock-lines">
    {amount === undefined ? <form className="stack" onSubmit={review}>
      <label>Refund amount (₹)<input name="amount" inputMode="decimal" required maxLength={22} /></label>
      <div className="inline-actions">
        <button type="submit" className="secondary">Review refund</button>
        <button type="button" className="secondary" onClick={onClose}>Close refund</button>
      </div>
    </form> : <div className="stack">
      <p>Request a sandbox refund of {displayMoney(amount, payment.currency)}?</p>
      <div className="inline-actions">
        <button type="button" disabled={busy} onClick={() => void refund()}>{busy ? 'Requesting refund…' : 'Confirm refund'}</button>
        <button type="button" disabled={busy} className="secondary" onClick={() => setAmount(undefined)}>Change amount</button>
      </div>
    </div>}
    {error && <p className="feedback error" role="alert">{error}</p>}
  </div>;
}

function Payments({ payments, configured, path, onRefresh }: {
  payments: Payment[]; configured: boolean; path: string; onRefresh: (notice?: string) => void;
}) {
  const [selected, setSelected] = useState<string>();
  return <section className="card stack">
    <h2>Sandbox payments</h2>
    {payments.length ? <ul className="directory">{payments.map((payment) => <li key={payment.id}>
      <div className="stack billing-payment">
        <div className="inline-actions">
          <strong>{displayMoney(payment.amountMinor, payment.currency)}</strong>
          <span className="tag">{presentStatus(payment.status)}</span>
        </div>
        {configured && BigInt(payment.refundableMinor) > 0n && (selected === payment.id
          ? <RefundForm key={payment.id} payment={payment} path={path} onRefresh={onRefresh} onClose={() => setSelected(undefined)} />
          : <div><button type="button" className="secondary" onClick={() => setSelected(payment.id)}>Request refund</button></div>)}
      </div>
    </li>)}</ul> : <p className="muted">No sandbox payments recorded.</p>}
  </section>;
}

export function BillingWorkspace({ organization }: { organization: Organization }) {
  const path = `/organizations/${organization.id}/billing`;
  const status = useStockData<BillingStatus>(`${path}/status`);
  const [notice, setNotice] = useState('');
  function refresh(message = '') {
    setNotice(message);
    status.retry();
  }

  return <div className="stack">
    <section className="card stack">
      <h2>Cashfree sandbox</h2>
      <p>Use Cashfree test details here. Mandate authorization and checkout return do not establish a paid subscription. This page shows payment status after server verification.</p>
      <div><button type="button" className="secondary" disabled={status.loading} onClick={() => refresh()}>Refresh billing status</button></div>
    </section>
    {notice && <p className="feedback" role="status">{notice}</p>}
    <StockData state={status}>{({ configured, plans, subscription, payments }) => {
      const pending = subscription?.status === 'pending' && subscription.mandateStatus !== 'authorized';
      const paidPeriodEnded = !subscription?.periodEnd || Date.parse(subscription.periodEnd) <= Date.now();
      const canCheckout = !subscription || pending || (['canceled', 'expired'].includes(subscription.status) && paidPeriodEnded);
      const availablePlans = pending && subscription.planId ? plans.filter(({ id }) => id === subscription.planId) : plans;
      return <>
        {configured ? !plans.length && <p className="feedback" role="status">No sandbox plans are available.</p>
          : <p className="feedback" role="status">Cashfree sandbox checkout is unavailable.</p>}
        <SubscriptionSummary key={subscription?.id ?? 'none'} subscription={subscription} configured={configured}
          path={path} onRefresh={refresh} />
        {configured && canCheckout && availablePlans.length > 0 && <CheckoutForm path={path} plans={availablePlans}
          resume={pending} resumeKey={pending ? subscription?.checkoutKey : undefined} onRefresh={refresh} />}
        {payments && <Payments configured={configured} payments={payments} path={path} onRefresh={refresh} />}
      </>;
    }}</StockData>
  </div>;
}
