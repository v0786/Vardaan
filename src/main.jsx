import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { products } from './catalog.mjs';
import { CrmApp } from './crm/CrmApp.jsx';
import { HrApp } from './hr/HrApp.jsx';
import { InventoryApp } from './inventory/InventoryApp.jsx';
import { ProjectsApp } from './projects/ProjectsApp.jsx';
import { FinanceApp } from './finance/FinanceApp.jsx';
import { LandingPage } from './LandingPage.jsx';
import { AiSidebar } from './components/AiSidebar.jsx';
import './style.css';

const workspaceIds = new Set(['crm', 'hr', 'inventory', 'projects', 'finance']);

function App() {
  const [view, setView] = useState('landing');
  const [active, setActive] = useState('crm');
  const product = products.find((item) => item.id === active) ?? products[0];
  const isWorkspace = workspaceIds.has(product.id);

  function selectProduct(productId) {
    setActive(productId);
  }

  function launchWorkspace(productId = 'crm') {
    setActive(productId);
    setView('workspace');
  }

  if (view === 'landing') {
    return <LandingPage onLaunchWorkspace={launchWorkspace} />;
  }

  return (
    <div className="ai-shell">
      <AiSidebar
        activeId={product.id}
        onSelectProduct={selectProduct}
        onBackToOverview={() => setView('landing')}
      />

      <main className={`ai-main-content ${isWorkspace ? 'crm-main' : ''}`}>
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
        ) : product.id === 'finance' ? (
          <FinanceApp />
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
