import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { products } from './catalog.mjs';
import { CrmApp } from './crm/CrmApp.jsx';
import { HrApp } from './hr/HrApp.jsx';
import { InventoryApp } from './inventory/InventoryApp.jsx';
import { ProjectsApp } from './projects/ProjectsApp.jsx';
import './style.css';

const workspaceIds = new Set(['crm', 'hr', 'inventory', 'projects']);

function App() {
  const [active, setActive] = useState('crm');
  const product = products.find((item) => item.id === active) ?? products[0];
  const isWorkspace = workspaceIds.has(product.id);

  function selectProduct(productId) {
    setActive(productId);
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

      <main className={isWorkspace ? 'crm-main' : undefined}>
        <header className="page-header">
          <span className="tag">
            {isWorkspace ? (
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
        ) : product.id === 'projects' ? (
          <ProjectsApp />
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
