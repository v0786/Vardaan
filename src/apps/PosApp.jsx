import React, { useMemo, useState } from 'react';
import { usePersistedState } from './appStorage.mjs';
import {
  POS_CATALOG,
  computePosTotals,
  createInitialPosState,
  formatMinorInr,
} from './posData.mjs';

const STORAGE_KEY = 'vardaan_pos_state_v1';

export function PosApp() {
  const [state, setState] = usePersistedState(STORAGE_KEY, createInitialPosState);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [customer, setCustomer] = useState('Walk-in Customer');
  const [method, setMethod] = useState('UPI');
  const [notice, setNotice] = useState('');

  const totals = useMemo(() => computePosTotals(state.cart), [state.cart]);
  const categories = useMemo(
    () => ['All', ...new Set(POS_CATALOG.map((item) => item.category))],
    [],
  );

  const visibleCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    return POS_CATALOG.filter((item) => {
      const catOk = category === 'All' || item.category === category;
      const qOk = !q || item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [query, category]);

  const todaySalesMinor = useMemo(
    () =>
      state.invoices
        .filter((inv) => inv.status === 'Paid')
        .reduce((sum, inv) => sum + inv.totalMinor, 0),
    [state.invoices],
  );

  function addToCart(sku) {
    setState((prev) => {
      const existing = prev.cart.find((item) => item.id === sku.id);
      const nextCart = existing
        ? prev.cart.map((item) =>
            item.id === sku.id ? { ...item, quantity: item.quantity + 1 } : item,
          )
        : [
            ...prev.cart,
            { id: sku.id, name: sku.name, unitMinor: sku.unitMinor, quantity: 1 },
          ];
      return { ...prev, cart: nextCart };
    });
  }

  function updateQuantity(id, delta) {
    setState((prev) => ({
      ...prev,
      cart: prev.cart
        .map((item) => (item.id === id ? { ...item, quantity: item.quantity + delta } : item))
        .filter((item) => item.quantity > 0),
    }));
  }

  function completeSale(event) {
    event.preventDefault();
    if (state.cart.length === 0) return;
    const invoiceId = `INV-${state.nextInvoiceSeq}`;
    const invoice = {
      id: invoiceId,
      customer: customer.trim() || 'Walk-in Customer',
      method,
      totalMinor: totals.grandTotalMinor,
      itemsCount: totals.itemCount,
      status: 'Paid',
      createdAt: 'Just now',
    };
    setState((prev) => ({
      ...prev,
      cart: [],
      invoices: [invoice, ...prev.invoices],
      nextInvoiceSeq: prev.nextInvoiceSeq + 1,
    }));
    setNotice(`Completed ${invoiceId} (${formatMinorInr(totals.grandTotalMinor)} via ${method}).`);
  }

  function toggleReturn(invoiceId) {
    setState((prev) => ({
      ...prev,
      invoices: prev.invoices.map((inv) =>
        inv.id === invoiceId
          ? { ...inv, status: inv.status === 'Paid' ? 'Returned' : 'Paid' }
          : inv,
      ),
    }));
    setNotice(`Updated return status for ${invoiceId}.`);
  }

  return (
    <div className="crm-workspace">
      <section className="crm-kpi-grid" aria-label="POS summary">
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">PAID SALES</span>
          <strong className="crm-kpi-value">{formatMinorInr(todaySalesMinor)}</strong>
          <span className="crm-kpi-sub">{state.invoices.length} invoices recorded</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">ACTIVE CART</span>
          <strong className="crm-kpi-value">{formatMinorInr(totals.grandTotalMinor)}</strong>
          <span className="crm-kpi-sub">{totals.itemCount} items (incl. 5% GST)</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">CATALOGUE</span>
          <strong className="crm-kpi-value">{POS_CATALOG.length} SKUs</strong>
          <span className="crm-kpi-sub">Ready for counter billing</span>
        </article>
      </section>

      {notice && (
        <div className="crm-banner" role="status">
          <span>{notice}</span>
          <button type="button" className="crm-btn crm-btn-ghost" onClick={() => setNotice('')}>
            Dismiss
          </button>
        </div>
      )}

      <div className="crm-toolbar">
        <div className="crm-tabs" role="tablist" aria-label="POS categories">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`crm-tab ${category === cat ? 'is-active' : ''}`}
              onClick={() => setCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="crm-toolbar-actions">
          <input
            type="search"
            className="crm-search-input"
            placeholder="Search products..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            type="button"
            className="crm-btn crm-btn-secondary"
            onClick={() => {
              setState(createInitialPosState());
              setNotice('Restored sample POS register.');
            }}
          >
            Reset demo
          </button>
        </div>
      </div>

      <section className="crm-panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">REGISTER CATALOGUE</span>
            <h3>Tap items to add to bill</h3>
          </div>
        </div>
        <div className="grid">
          {visibleCatalog.map((sku) => (
            <article key={sku.id}>
              <span className="feature-mark" aria-hidden="true">{sku.category}</span>
              <h3>{sku.name}</h3>
              <p>{formatMinorInr(sku.unitMinor)} · {sku.stock} in stock</p>
              <button
                type="button"
                className="crm-btn crm-btn-primary"
                style={{ marginTop: '12px', width: '100%' }}
                onClick={() => addToCart(sku)}
              >
                + Add to Cart
              </button>
            </article>
          ))}
        </div>
      </section>

      <section className="crm-panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">CURRENT BILL</span>
            <h3>Cart &amp; Checkout</h3>
          </div>
          <span className="record-count">{totals.itemCount} items</span>
        </div>

        {state.cart.length === 0 ? (
          <p className="empty-state">Cart is empty. Tap any product above to start an invoice.</p>
        ) : (
          <ul className="record-list">
            {state.cart.map((item) => (
              <li key={item.id}>
                <div>
                  <strong>{item.name}</strong>
                  <div style={{ fontSize: '12px', color: 'var(--muted)' }}>
                    {formatMinorInr(item.unitMinor)} × {item.quantity} ={' '}
                    {formatMinorInr(item.unitMinor * item.quantity)}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="crm-btn crm-btn-secondary"
                    onClick={() => updateQuantity(item.id, -1)}
                    aria-label={`Decrease ${item.name}`}
                  >
                    −
                  </button>
                  <span>{item.quantity}</span>
                  <button
                    type="button"
                    className="crm-btn crm-btn-secondary"
                    onClick={() => updateQuantity(item.id, 1)}
                    aria-label={`Increase ${item.name}`}
                  >
                    +
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <form
          onSubmit={completeSale}
          style={{ marginTop: '16px', display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}
        >
          <input
            type="text"
            value={customer}
            onChange={(e) => setCustomer(e.target.value)}
            placeholder="Customer name"
            aria-label="Customer name"
          />
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            aria-label="Payment method"
            style={{ minHeight: '44px', borderRadius: '8px', border: '1px solid #d4dad6', padding: '0 12px', background: '#fff' }}
          >
            <option value="UPI">UPI</option>
            <option value="Card">Card</option>
            <option value="Cash">Cash</option>
          </select>
          <button
            type="submit"
            className="crm-btn crm-btn-primary"
            disabled={state.cart.length === 0}
          >
            Charge {formatMinorInr(totals.grandTotalMinor)}
          </button>
        </form>
      </section>

      <section className="crm-panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">INVOICE HISTORY</span>
            <h3>Recent Receipts &amp; Returns</h3>
          </div>
        </div>
        <ul className="record-list">
          {state.invoices.map((inv) => (
            <li key={inv.id}>
              <div>
                <strong>{inv.id}</strong> · {inv.customer}
                <div style={{ fontSize: '12px', color: 'var(--muted)' }}>
                  {inv.method} · {inv.itemsCount} items · {inv.createdAt} ·{' '}
                  <strong>{inv.status}</strong>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <strong>{formatMinorInr(inv.totalMinor)}</strong>
                <button
                  type="button"
                  className="crm-btn crm-btn-secondary"
                  onClick={() => toggleReturn(inv.id)}
                >
                  {inv.status === 'Paid' ? 'Mark Return' : 'Restore Paid'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
