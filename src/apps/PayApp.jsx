import React, { useMemo, useState } from 'react';
import { paymentAccess } from '../domain.mjs';
import { usePersistedState } from './appStorage.mjs';
import { formatMinorInr } from './posData.mjs';

const STORAGE_KEY = 'vardaan_pay_state_v1';

function createInitialPayState() {
  return {
    payments: [
      {
        orderId: 'ORD-501',
        customer: 'Acme Retail Pvt Ltd',
        amountMinor: 245000,
        currency: 'INR',
        status: 'PAID',
        verified: true,
      },
      {
        orderId: 'ORD-502',
        customer: 'Kiran Logistics',
        amountMinor: 118000,
        currency: 'INR',
        status: 'PENDING',
        verified: false,
      },
    ],
  };
}

export function PayApp() {
  const [state, setState] = usePersistedState(STORAGE_KEY, createInitialPayState);
  const [customer, setCustomer] = useState('');
  const [amountRupees, setAmountRupees] = useState('');

  const verifiedTotalMinor = useMemo(
    () =>
      state.payments
        .filter((p) =>
          paymentAccess(p, {
            orderId: p.orderId,
            amountMinor: p.amountMinor,
            currency: 'INR',
          }),
        )
        .reduce((sum, p) => sum + p.amountMinor, 0),
    [state.payments],
  );

  function createPaymentLink(event) {
    event.preventDefault();
    const parsedRupees = Number(amountRupees);
    if (!customer.trim() || !Number.isFinite(parsedRupees) || parsedRupees <= 0) return;
    const nextOrder = `ORD-${503 + state.payments.length}`;
    const nextRecord = {
      orderId: nextOrder,
      customer: customer.trim(),
      amountMinor: Math.round(parsedRupees * 100),
      currency: 'INR',
      status: 'PENDING',
      verified: false,
    };
    setState((prev) => ({ ...prev, payments: [nextRecord, ...prev.payments] }));
    setCustomer('');
    setAmountRupees('');
  }

  function toggleVerify(orderId) {
    setState((prev) => ({
      ...prev,
      payments: prev.payments.map((p) =>
        p.orderId === orderId
          ? {
              ...p,
              verified: !p.verified,
              status: !p.verified ? 'PAID' : 'PENDING',
            }
          : p,
      ),
    }));
  }

  return (
    <div className="crm-workspace">
      <section className="crm-kpi-grid" aria-label="Payments summary">
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">VERIFIED SETTLEMENTS</span>
          <strong className="crm-kpi-value">{formatMinorInr(verifiedTotalMinor)}</strong>
          <span className="crm-kpi-sub">Validated via paymentAccess()</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">PAYMENT LINKS</span>
          <strong className="crm-kpi-value">{state.payments.length}</strong>
          <span className="crm-kpi-sub">Server Cashfree signature disabled in demo</span>
        </article>
      </section>

      <section className="crm-panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">CREATE LINK</span>
            <h3>New Payment Request</h3>
          </div>
          <button
            type="button"
            className="crm-btn crm-btn-secondary"
            onClick={() => setState(createInitialPayState())}
          >
            Reset demo
          </button>
        </div>

        <form onSubmit={createPaymentLink} style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
          <input
            type="text"
            placeholder="Customer or business name"
            value={customer}
            onChange={(e) => setCustomer(e.target.value)}
            required
          />
          <input
            type="number"
            min="1"
            step="0.01"
            placeholder="Amount (₹)"
            value={amountRupees}
            onChange={(e) => setAmountRupees(e.target.value)}
            required
          />
          <button type="submit" className="crm-btn crm-btn-primary">
            + Create Link
          </button>
        </form>

        <ul className="record-list">
          {state.payments.map((item) => {
            const isPaid = paymentAccess(item, {
              orderId: item.orderId,
              amountMinor: item.amountMinor,
              currency: 'INR',
            });
            return (
              <li key={item.orderId}>
                <div>
                  <strong>{item.orderId}</strong> · {item.customer}
                  <div style={{ fontSize: '12px', color: 'var(--muted)' }}>
                    {formatMinorInr(item.amountMinor)} · {isPaid ? 'Verified PAID' : 'Pending Verification'}
                  </div>
                </div>
                <button
                  type="button"
                  className={`crm-btn ${isPaid ? 'crm-btn-secondary' : 'crm-btn-primary'}`}
                  onClick={() => toggleVerify(item.orderId)}
                >
                  {isPaid ? 'Mark Pending' : 'Simulate Verify'}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
