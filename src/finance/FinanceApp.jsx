import React, { useEffect, useMemo, useState } from 'react';
import { formatCurrency } from '../crm/crmData.mjs';
import {
  ENTRY_TYPES,
  FINANCE_CATEGORIES,
  computeFinanceMetrics,
  createFinanceId,
  createInitialFinanceState,
  filterLedgerEntries,
} from './financeData.mjs';

const FINANCE_STORAGE_KEY = 'vardaan_finance_state_v1';

function loadFinanceState() {
  try {
    const raw = window.localStorage.getItem(FINANCE_STORAGE_KEY);
    if (!raw) return createInitialFinanceState();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.entries)) {
      return createInitialFinanceState();
    }
    return {
      entries: parsed.entries.filter((e) => e && typeof e === 'object'),
    };
  } catch {
    return createInitialFinanceState();
  }
}

export function FinanceApp() {
  const [state, setState] = useState(() => loadFinanceState());
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState(null);
  const [undoSnapshot, setUndoSnapshot] = useState(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(FINANCE_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage errors
    }
  }, [state]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => {
      setNotice(null);
      setUndoSnapshot(null);
    }, 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const metrics = useMemo(
    () => computeFinanceMetrics(state.entries),
    [state.entries]
  );

  const filteredEntries = useMemo(
    () =>
      filterLedgerEntries(state.entries, {
        query: search,
        type: typeFilter,
        category: categoryFilter,
      }),
    [state.entries, search, typeFilter, categoryFilter]
  );

  function handleSaveEntry(id, form) {
    const record = {
      id: id || createFinanceId(),
      type: form.type,
      title: form.title.trim(),
      category: form.category,
      amount: Math.max(0, Number(form.amount) || 0),
      date: form.date,
    };
    setState((prev) => ({
      ...prev,
      entries: id
        ? prev.entries.map((e) => (e.id === id ? record : e))
        : [record, ...prev.entries],
    }));
    setNotice(id ? `Updated ${record.title}.` : `Added ${record.title}.`);
    setModal(null);
  }

  function handleDeleteEntry(entryId) {
    setUndoSnapshot(state);
    setState((prev) => ({
      ...prev,
      entries: prev.entries.filter((e) => e.id !== entryId),
    }));
    setNotice('Ledger entry deleted.');
  }

  function handleResetDemo() {
    setUndoSnapshot(state);
    setState(createInitialFinanceState());
    setNotice('Restored sample Finance data.');
  }

  function handleUndo() {
    if (!undoSnapshot) return;
    setState(undoSnapshot);
    setUndoSnapshot(null);
    setNotice('Previous Finance state restored.');
  }

  return (
    <div className="crm-workspace">
      <section className="crm-kpi-grid" aria-label="Finance summary">
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">TOTAL INCOME</span>
          <strong className="crm-kpi-value">
            {formatCurrency(metrics.totalIncome)}
          </strong>
          <span className="crm-kpi-sub">Recorded revenue</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">TOTAL EXPENSES</span>
          <strong className="crm-kpi-value">
            {formatCurrency(metrics.totalExpenses)}
          </strong>
          <span className="crm-kpi-sub">Operating costs</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">NET PROFIT</span>
          <strong className="crm-kpi-value">
            {formatCurrency(metrics.netProfit)}
          </strong>
          <span className="crm-kpi-sub">Income minus expenses</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">PROFIT MARGIN</span>
          <strong className="crm-kpi-value">{metrics.marginPct}%</strong>
          <span className="crm-kpi-sub">Net margin</span>
        </article>
      </section>

      <div className="crm-toolbar">
        <div className="crm-filters" role="search">
          <input
            type="search"
            className="crm-search-input"
            placeholder="Search ledger entries..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Filter by type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="All">All types</option>
            {ENTRY_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="All">All categories</option>
            {FINANCE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="crm-toolbar-actions">
          <button
            type="button"
            className="crm-btn crm-btn-ghost"
            onClick={handleResetDemo}
          >
            Reset demo
          </button>
          <button
            type="button"
            className="crm-btn crm-btn-primary"
            onClick={() => setModal({ type: 'entry' })}
          >
            + New Entry
          </button>
        </div>
      </div>

      {notice && (
        <div className="crm-notice" role="status" aria-live="polite">
          <span>{notice}</span>
          <div className="crm-notice-actions">
            {undoSnapshot && (
              <button type="button" className="crm-text-btn" onClick={handleUndo}>
                Undo
              </button>
            )}
            <button
              type="button"
              className="crm-text-btn"
              onClick={() => {
                setNotice(null);
                setUndoSnapshot(null);
              }}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <section className="crm-table-card" aria-label="Finance ledger">
        {filteredEntries.length === 0 ? (
          <p className="crm-empty-state">No ledger entries match your filters.</p>
        ) : (
          <div className="crm-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Description</th>
                  <th>Category</th>
                  <th>Type</th>
                  <th>Amount</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredEntries.map((e) => (
                  <tr key={e.id}>
                    <td>{e.date}</td>
                    <td>
                      <strong>{e.title}</strong>
                    </td>
                    <td>{e.category}</td>
                    <td>
                      <span
                        className={`crm-pill ${
                          e.type === 'Income' ? 'status-active' : 'status-inactive'
                        }`}
                      >
                        {e.type}
                      </span>
                    </td>
                    <td>{formatCurrency(e.amount)}</td>
                    <td className="crm-table-actions">
                      <button
                        type="button"
                        className="crm-text-btn"
                        onClick={() => setModal({ type: 'entry', initial: e })}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="crm-link-danger"
                        onClick={() => handleDeleteEntry(e.id)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modal && (
        <FinanceModal
          key={modal.initial?.id ?? 'new'}
          initial={modal.initial}
          onClose={() => setModal(null)}
          onSave={handleSaveEntry}
        />
      )}
    </div>
  );
}

function FinanceModal({ initial, onClose, onSave }) {
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    type: initial?.type ?? 'Income',
    title: initial?.title ?? '',
    category: initial?.category ?? FINANCE_CATEGORIES[0],
    amount: initial?.amount ?? 1000,
    date: initial?.date ?? today,
  });

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  function handleSubmit(e) {
    e.preventDefault();
    onSave(initial?.id ?? null, form);
  }

  return (
    <div
      className="crm-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="crm-modal" role="dialog" aria-modal="true">
        <div className="crm-modal-header">
          <h3>{initial?.id ? 'Edit Ledger Entry' : 'New Ledger Entry'}</h3>
          <button
            type="button"
            className="crm-icon-btn"
            aria-label="Close modal"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <form className="crm-modal-form" onSubmit={handleSubmit}>
          <div className="crm-form-2col">
            <label>
              <span>Type</span>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                {ENTRY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Category</span>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {FINANCE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            <span>Description *</span>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </label>
          <div className="crm-form-2col">
            <label>
              <span>Amount (USD)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </label>
            <label>
              <span>Date</span>
              <input
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </label>
          </div>
          <div className="crm-modal-footer">
            <button
              type="button"
              className="crm-btn crm-btn-secondary"
              onClick={onClose}
            >
              Cancel
            </button>
            <button type="submit" className="crm-btn crm-btn-primary">
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
