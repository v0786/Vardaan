import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { products } from './catalog.mjs';
import { CrmApp } from './crm/CrmApp.jsx';
import { generateId } from './crm/crmData.mjs';
import { HrApp } from './hr/HrApp.jsx';
import { InventoryApp } from './inventory/InventoryApp.jsx';
import './style.css';

const editableProducts = new Set(['projects']);

function App() {
  const [active, setActive] = useState('crm');
  const [records, setRecords] = useState({});
  const [name, setName] = useState('');
  const product = products.find((item) => item.id === active) ?? products[0];
  const rows = records[product.id] ?? [];
  const editable = editableProducts.has(product.id);

  function addRecord(event) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName || !editable) return;

    setRecords((current) => ({
      ...current,
      [product.id]: [
        ...(current[product.id] ?? []),
        { id: generateId(), name: cleanName },
      ],
    }));
    setName('');
  }

  function removeRecord(recordId) {
    setRecords((current) => ({
      ...current,
      [product.id]: (current[product.id] ?? []).filter((row) => row.id !== recordId),
    }));
  }

  function selectProduct(productId) {
    setActive(productId);
    setName('');
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <h1>VARDAAN</h1>
          <p>Manage. Grow. Prosper.</p>
        </div>
        <nav aria-label="Products">
          {products.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-current={product.id === item.id ? 'page' : undefined}
              onClick={() => selectProduct(item.id)}
            >
              {item.name}
            </button>
          ))}
        </nav>
        <p className="sidebar-note">A workspace for your business</p>
      </aside>

      <main className={product.id === 'crm' || product.id === 'hr' || product.id === 'inventory' ? 'crm-main' : undefined}>
        <header className="page-header">
          <span className="tag">
            {product.id === 'crm' || product.id === 'hr' || product.id === 'inventory' ? (
              <>LOCAL WORKSPACE <span aria-hidden="true">·</span> SAVED IN BROWSER</>
            ) : (
              <>LOCAL DEMO <span aria-hidden="true">·</span> NOT CONNECTED</>
            )}
          </span>
          <h2>{product.name}</h2>
          <p>{product.description}</p>
        </header>

        {product.id === 'crm' ? (
          <CrmApp />
        ) : product.id === 'hr' ? (
          <HrApp />
        ) : product.id === 'inventory' ? (
          <InventoryApp />
        ) : (
          <section className="grid" aria-label={`${product.name} capabilities`}>
            {product.features.map((feature) => (
              <article key={feature}>
                <span className="feature-mark" aria-hidden="true">✳</span>
                <h3>{feature}</h3>
                <p>Planned capability</p>
              </article>
            ))}
          </section>
        )}

        {editable && (
          <section className="demo-panel" aria-labelledby="demo-heading">
            <div className="section-heading">
              <div>
                <span className="eyebrow">TRY THE WORKSPACE</span>
                <h3 id="demo-heading">Temporary demo records</h3>
              </div>
              <span className="record-count" aria-label={`${rows.length} records`}>
                {rows.length} {rows.length === 1 ? 'record' : 'records'}
              </span>
            </div>

            <form onSubmit={addRecord}>
              <label className="visually-hidden" htmlFor="record-name">Record name</label>
              <input
                id="record-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={100}
                placeholder={`Add a ${product.name.replace('Vardaan ', '').toLowerCase()} name`}
                required
              />
              <button className="primary-button" type="submit">Add record</button>
            </form>

            {rows.length === 0 ? (
              <p className="empty-state">Nothing here yet. Add a name above to try this list.</p>
            ) : (
              <ul className="record-list" aria-label="Demo records">
                {rows.map((row) => (
                  <li key={row.id}>
                    <span>{row.name}</span>
                    <button
                      className="remove-button"
                      type="button"
                      aria-label={`Remove ${row.name}`}
                      onClick={() => removeRecord(row.id)}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {product.id === 'pay' && (
          <p className="payment-note">Cashfree checkout is disabled until secure server integration is implemented.</p>
        )}

        <footer>
          Prototype only. Records reset on reload. Do not enter personal or financial information.
        </footer>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
