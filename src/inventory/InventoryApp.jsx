import React, { useEffect, useMemo, useState } from 'react';
import { formatCurrency } from '../crm/crmData.mjs';
import {
  MOVEMENT_TYPES,
  PRODUCT_CATEGORIES,
  applyStockDelta,
  computeInventoryMetrics,
  createInitialInventoryState,
  createInventoryId,
  exportInventoryCsv,
  filterProducts,
} from './inventoryData.mjs';

const INVENTORY_STORAGE_KEY = 'vardaan_inventory_state_v1';

function loadInventoryState() {
  try {
    const raw = window.localStorage.getItem(INVENTORY_STORAGE_KEY);
    if (!raw) return createInitialInventoryState();
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.products) ||
      !Array.isArray(parsed.suppliers) ||
      !Array.isArray(parsed.movements) ||
      !Array.isArray(parsed.purchaseOrders)
    ) {
      return createInitialInventoryState();
    }
    return {
      products: parsed.products.filter((p) => p && typeof p === 'object'),
      suppliers: parsed.suppliers.filter((s) => s && typeof s === 'object'),
      movements: parsed.movements.filter((m) => m && typeof m === 'object'),
      purchaseOrders: parsed.purchaseOrders.filter((po) => po && typeof po === 'object'),
    };
  } catch {
    return createInitialInventoryState();
  }
}

export function InventoryApp() {
  const [state, setState] = useState(() => loadInventoryState());
  const [tab, setTab] = useState('products');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState(null);
  const [undoSnapshot, setUndoSnapshot] = useState(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(INVENTORY_STORAGE_KEY, JSON.stringify(state));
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

  const metrics = useMemo(() => computeInventoryMetrics(state), [state]);

  const filteredProducts = useMemo(
    () =>
      filterProducts(state.products, {
        query: search,
        category: categoryFilter,
        lowStockOnly,
      }),
    [state.products, search, categoryFilter, lowStockOnly]
  );

  function handleSaveProduct(id, form) {
    const record = {
      id: id || createInventoryId(),
      sku: form.sku.trim(),
      name: form.name.trim(),
      category: form.category,
      stockQty: Math.max(0, Math.round(Number(form.stockQty) || 0)),
      reorderLevel: Math.max(0, Math.round(Number(form.reorderLevel) || 0)),
      unitPrice: Math.max(0, Number(form.unitPrice) || 0),
    };
    setState((prev) => ({
      ...prev,
      products: id
        ? prev.products.map((p) => (p.id === id ? record : p))
        : [record, ...prev.products],
    }));
    setNotice(id ? `Updated ${record.name}.` : `Added ${record.name}.`);
    setModal(null);
  }

  function handleDeleteProduct(productId) {
    setUndoSnapshot(state);
    setState((prev) => ({
      ...prev,
      products: prev.products.filter((p) => p.id !== productId),
    }));
    setNotice('Product removed.');
  }

  function handleSaveSupplier(form) {
    const record = {
      id: createInventoryId(),
      name: form.name.trim(),
      contact: form.contact.trim(),
      leadTimeDays: Math.max(1, Math.round(Number(form.leadTimeDays) || 1)),
    };
    setState((prev) => ({
      ...prev,
      suppliers: [record, ...prev.suppliers],
    }));
    setNotice(`Added supplier ${record.name}.`);
    setModal(null);
  }

  function handleSaveMovement(form) {
    const qty = Math.max(0, Math.round(Number(form.quantity) || 0));
    const record = {
      id: createInventoryId(),
      productName: form.productName.trim(),
      type: form.type,
      quantity: qty,
      date: form.date,
      note: form.note.trim(),
    };
    setState((prev) => ({
      ...prev,
      products: applyStockDelta(prev.products, record.productName, record.type, qty),
      movements: [record, ...prev.movements],
    }));
    setNotice(`Logged ${record.type} movement for ${record.productName}.`);
    setModal(null);
  }

  function handleSavePo(form) {
    const qty = Math.max(1, Math.round(Number(form.quantity) || 1));
    const cost = Math.max(0, Number(form.totalCost) || 0);
    const record = {
      id: createInventoryId(),
      poNumber: form.poNumber.trim() || `PO-${Math.floor(1000 + Math.random() * 9000)}`,
      supplier: form.supplier.trim(),
      productName: form.productName.trim(),
      quantity: qty,
      totalCost: cost,
      status: 'Ordered',
    };
    setState((prev) => ({
      ...prev,
      purchaseOrders: [record, ...prev.purchaseOrders],
    }));
    setNotice(`Created ${record.poNumber}.`);
    setModal(null);
  }

  function handleReceivePo(poId) {
    const po = state.purchaseOrders.find((item) => item.id === poId);
    if (!po || po.status === 'Received') return;
    const today = new Date().toISOString().slice(0, 10);
    setState((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.map((item) =>
        item.id === poId ? { ...item, status: 'Received' } : item
      ),
      products: applyStockDelta(prev.products, po.productName, 'In', po.quantity),
      movements: [
        {
          id: createInventoryId(),
          productName: po.productName,
          type: 'In',
          quantity: po.quantity,
          date: today,
          note: `Received ${po.poNumber}`,
        },
        ...prev.movements,
      ],
    }));
    setNotice(`Received ${po.poNumber} and updated stock for ${po.productName}.`);
  }

  function handleResetDemo() {
    setUndoSnapshot(state);
    setState(createInitialInventoryState());
    setNotice('Restored sample Inventory data.');
  }

  function handleUndo() {
    if (!undoSnapshot) return;
    setState(undoSnapshot);
    setUndoSnapshot(null);
    setNotice('Previous Inventory state restored.');
  }

  return (
    <div className="crm-workspace">
      <section className="crm-kpi-grid" aria-label="Inventory summary">
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">TOTAL SKUS</span>
          <strong className="crm-kpi-value">{metrics.totalSkus}</strong>
          <span className="crm-kpi-sub">Tracked products</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">STOCK VALUATION</span>
          <strong className="crm-kpi-value">{formatCurrency(metrics.totalValue)}</strong>
          <span className="crm-kpi-sub">On-hand value</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">LOW STOCK ALERTS</span>
          <strong className="crm-kpi-value">{metrics.lowStockCount}</strong>
          <span className="crm-kpi-sub">At or below reorder level</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">OPEN PURCHASE ORDERS</span>
          <strong className="crm-kpi-value">{metrics.openPos}</strong>
          <span className="crm-kpi-sub">Pending receipt</span>
        </article>
      </section>

      <div className="crm-toolbar">
        <div className="crm-tabs" role="tablist" aria-label="Inventory views">
          {[
            { id: 'products', label: `Products (${state.products.length})` },
            { id: 'movements', label: `Stock Movements (${state.movements.length})` },
            { id: 'pos', label: `Purchase Orders (${state.purchaseOrders.length})` },
            { id: 'suppliers', label: `Suppliers (${state.suppliers.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`crm-tab ${tab === item.id ? 'is-active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="crm-toolbar-actions">
          <button
            type="button"
            className="crm-btn crm-btn-ghost"
            onClick={() => {
              const csv = exportInventoryCsv(filteredProducts);
              const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = 'vardaan-inventory.csv';
              link.click();
              URL.revokeObjectURL(url);
              setNotice(`Exported ${filteredProducts.length} products to CSV.`);
            }}
          >
            Export CSV
          </button>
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
            onClick={() =>
              setModal({
                type:
                  tab === 'movements'
                    ? 'movement'
                    : tab === 'pos'
                    ? 'po'
                    : tab === 'suppliers'
                    ? 'supplier'
                    : 'product',
              })
            }
          >
            +{' '}
            {tab === 'movements'
              ? 'Log Movement'
              : tab === 'pos'
              ? 'New PO'
              : tab === 'suppliers'
              ? 'New Supplier'
              : 'New Product'}
          </button>
        </div>
      </div>

      {tab === 'products' && (
        <div className="crm-filters" role="search">
          <input
            type="search"
            className="crm-search-input"
            placeholder="Search SKU or product name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="All">All categories</option>
            {PRODUCT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <label className="crm-inline-field">
            <input
              type="checkbox"
              checked={lowStockOnly}
              onChange={(e) => setLowStockOnly(e.target.checked)}
            />
            <span>Low stock only</span>
          </label>
        </div>
      )}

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

      {tab === 'products' && (
        <section className="crm-table-card" aria-label="Products list">
          {filteredProducts.length === 0 ? (
            <p className="crm-empty-state">No products match your filters.</p>
          ) : (
            <div className="crm-table-wrap">
              <table className="crm-table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Product</th>
                    <th>Category</th>
                    <th>On Hand</th>
                    <th>Reorder At</th>
                    <th>Unit Price</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProducts.map((p) => {
                    const isLow = Number(p.stockQty) <= Number(p.reorderLevel);
                    return (
                      <tr key={p.id}>
                        <td>{p.sku}</td>
                        <td>
                          <strong>{p.name}</strong>
                        </td>
                        <td>{p.category}</td>
                        <td>{p.stockQty}</td>
                        <td>{p.reorderLevel}</td>
                        <td>{formatCurrency(p.unitPrice)}</td>
                        <td>
                          <span
                            className={`crm-pill ${
                              isLow ? 'status-inactive' : 'status-active'
                            }`}
                          >
                            {isLow ? 'Low Stock' : 'In Stock'}
                          </span>
                        </td>
                        <td className="crm-table-actions">
                          <button
                            type="button"
                            className="crm-text-btn"
                            onClick={() => setModal({ type: 'product', initial: p })}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="crm-link-danger"
                            onClick={() => handleDeleteProduct(p.id)}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'movements' && (
        <section className="crm-table-card" aria-label="Stock movements">
          <div className="crm-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Product</th>
                  <th>Type</th>
                  <th>Qty</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {state.movements.map((m) => (
                  <tr key={m.id}>
                    <td>{m.date}</td>
                    <td>
                      <strong>{m.productName}</strong>
                    </td>
                    <td>
                      <span
                        className={`crm-pill ${
                          m.type === 'In'
                            ? 'status-active'
                            : m.type === 'Out'
                            ? 'status-prospect'
                            : 'crm-pill-neutral'
                        }`}
                      >
                        {m.type}
                      </span>
                    </td>
                    <td>{m.quantity}</td>
                    <td>{m.note || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'pos' && (
        <section className="crm-table-card" aria-label="Purchase orders">
          <div className="crm-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>PO #</th>
                  <th>Supplier</th>
                  <th>Product</th>
                  <th>Qty</th>
                  <th>Total Cost</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {state.purchaseOrders.map((po) => (
                  <tr key={po.id}>
                    <td>
                      <strong>{po.poNumber}</strong>
                    </td>
                    <td>{po.supplier}</td>
                    <td>{po.productName}</td>
                    <td>{po.quantity}</td>
                    <td>{formatCurrency(po.totalCost)}</td>
                    <td>
                      <span
                        className={`crm-pill ${
                          po.status === 'Received'
                            ? 'status-active'
                            : po.status === 'Ordered'
                            ? 'status-lead'
                            : 'crm-pill-neutral'
                        }`}
                      >
                        {po.status}
                      </span>
                    </td>
                    <td className="crm-table-actions">
                      {po.status !== 'Received' && (
                        <button
                          type="button"
                          className="crm-text-btn"
                          onClick={() => handleReceivePo(po.id)}
                        >
                          Mark Received
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'suppliers' && (
        <section className="crm-company-grid" aria-label="Suppliers">
          {state.suppliers.map((s) => (
            <article key={s.id} className="crm-company-card">
              <div className="crm-company-top">
                <div>
                  <h4>{s.name}</h4>
                  <span className="crm-subtext">{s.contact}</span>
                </div>
                <span className="crm-pill crm-pill-neutral">
                  {s.leadTimeDays}d lead
                </span>
              </div>
            </article>
          ))}
        </section>
      )}

      {modal && (
        <InventoryModal
          key={`${modal.type}-${modal.initial?.id ?? 'new'}`}
          modal={modal}
          products={state.products}
          suppliers={state.suppliers}
          onClose={() => setModal(null)}
          onSaveProduct={handleSaveProduct}
          onSaveSupplier={handleSaveSupplier}
          onSaveMovement={handleSaveMovement}
          onSavePo={handleSavePo}
        />
      )}
    </div>
  );
}

function InventoryModal({
  modal,
  products,
  suppliers,
  onClose,
  onSaveProduct,
  onSaveSupplier,
  onSaveMovement,
  onSavePo,
}) {
  const { type, initial } = modal;
  const today = new Date().toISOString().slice(0, 10);

  const [form, setForm] = useState(() => {
    if (type === 'product') {
      return {
        sku: initial?.sku ?? '',
        name: initial?.name ?? '',
        category: initial?.category ?? PRODUCT_CATEGORIES[0],
        stockQty: initial?.stockQty ?? 0,
        reorderLevel: initial?.reorderLevel ?? 5,
        unitPrice: initial?.unitPrice ?? 0,
      };
    }
    if (type === 'supplier') {
      return { name: '', contact: '', leadTimeDays: 5 };
    }
    if (type === 'movement') {
      return {
        productName: products[0]?.name ?? '',
        type: MOVEMENT_TYPES[0],
        quantity: 1,
        date: today,
        note: '',
      };
    }
    return {
      poNumber: `PO-${Math.floor(1050 + Math.random() * 8900)}`,
      supplier: suppliers[0]?.name ?? '',
      productName: products[0]?.name ?? '',
      quantity: 10,
      totalCost: 500,
    };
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
    if (type === 'product') onSaveProduct(initial?.id ?? null, form);
    else if (type === 'supplier') onSaveSupplier(form);
    else if (type === 'movement') onSaveMovement(form);
    else onSavePo(form);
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
          <h3>
            {type === 'product'
              ? initial?.id
                ? 'Edit Product'
                : 'New Product'
              : type === 'supplier'
              ? 'New Supplier'
              : type === 'movement'
              ? 'Log Stock Movement'
              : 'New Purchase Order'}
          </h3>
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
          {type === 'product' && (
            <>
              <div className="crm-form-2col">
                <label>
                  <span>SKU *</span>
                  <input
                    required
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  />
                </label>
                <label>
                  <span>Category</span>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value })
                    }
                  >
                    {PRODUCT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                <span>Product Name *</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>
              <div className="crm-form-2col">
                <label>
                  <span>Stock Qty</span>
                  <input
                    type="number"
                    min="0"
                    value={form.stockQty}
                    onChange={(e) =>
                      setForm({ ...form, stockQty: e.target.value })
                    }
                  />
                </label>
                <label>
                  <span>Reorder Level</span>
                  <input
                    type="number"
                    min="0"
                    value={form.reorderLevel}
                    onChange={(e) =>
                      setForm({ ...form, reorderLevel: e.target.value })
                    }
                  />
                </label>
              </div>
              <label>
                <span>Unit Price (USD)</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.unitPrice}
                  onChange={(e) =>
                    setForm({ ...form, unitPrice: e.target.value })
                  }
                />
              </label>
            </>
          )}

          {type === 'supplier' && (
            <>
              <label>
                <span>Supplier Name *</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>
              <div className="crm-form-2col">
                <label>
                  <span>Contact Email / Phone</span>
                  <input
                    value={form.contact}
                    onChange={(e) =>
                      setForm({ ...form, contact: e.target.value })
                    }
                  />
                </label>
                <label>
                  <span>Lead Time (days)</span>
                  <input
                    type="number"
                    min="1"
                    value={form.leadTimeDays}
                    onChange={(e) =>
                      setForm({ ...form, leadTimeDays: e.target.value })
                    }
                  />
                </label>
              </div>
            </>
          )}

          {type === 'movement' && (
            <>
              <label>
                <span>Product *</span>
                <input
                  list="inv-product-list"
                  required
                  value={form.productName}
                  onChange={(e) =>
                    setForm({ ...form, productName: e.target.value })
                  }
                />
              </label>
              <div className="crm-form-2col">
                <label>
                  <span>Type</span>
                  <select
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value })}
                  >
                    {MOVEMENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Quantity</span>
                  <input
                    type="number"
                    min="0"
                    required
                    value={form.quantity}
                    onChange={(e) =>
                      setForm({ ...form, quantity: e.target.value })
                    }
                  />
                </label>
              </div>
              <div className="crm-form-2col">
                <label>
                  <span>Date</span>
                  <input
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                  />
                </label>
                <label>
                  <span>Note</span>
                  <input
                    value={form.note}
                    onChange={(e) => setForm({ ...form, note: e.target.value })}
                  />
                </label>
              </div>
            </>
          )}

          {type === 'po' && (
            <>
              <div className="crm-form-2col">
                <label>
                  <span>PO Number *</span>
                  <input
                    required
                    value={form.poNumber}
                    onChange={(e) =>
                      setForm({ ...form, poNumber: e.target.value })
                    }
                  />
                </label>
                <label>
                  <span>Supplier *</span>
                  <input
                    list="inv-supplier-list"
                    required
                    value={form.supplier}
                    onChange={(e) =>
                      setForm({ ...form, supplier: e.target.value })
                    }
                  />
                </label>
              </div>
              <label>
                <span>Product *</span>
                <input
                  list="inv-product-list"
                  required
                  value={form.productName}
                  onChange={(e) =>
                    setForm({ ...form, productName: e.target.value })
                  }
                />
              </label>
              <div className="crm-form-2col">
                <label>
                  <span>Quantity</span>
                  <input
                    type="number"
                    min="1"
                    required
                    value={form.quantity}
                    onChange={(e) =>
                      setForm({ ...form, quantity: e.target.value })
                    }
                  />
                </label>
                <label>
                  <span>Total Cost (USD)</span>
                  <input
                    type="number"
                    min="0"
                    required
                    value={form.totalCost}
                    onChange={(e) =>
                      setForm({ ...form, totalCost: e.target.value })
                    }
                  />
                </label>
              </div>
            </>
          )}

          <datalist id="inv-product-list">
            {products.map((p) => (
              <option key={p.id} value={p.name} />
            ))}
          </datalist>
          <datalist id="inv-supplier-list">
            {suppliers.map((s) => (
              <option key={s.id} value={s.name} />
            ))}
          </datalist>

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
