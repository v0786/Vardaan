import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { products } from './catalog.mjs';
import { CrmApp } from './crm/CrmApp.jsx';
import { HrApp } from './hr/HrApp.jsx';
import { InventoryApp } from './inventory/InventoryApp.jsx';
import { ProjectsApp } from './projects/ProjectsApp.jsx';
import { FinanceApp } from './finance/FinanceApp.jsx';
import { OsApp } from './apps/OsApp.jsx';
import { PosApp } from './apps/PosApp.jsx';
import { PayApp } from './apps/PayApp.jsx';
import { GrowApp } from './apps/GrowApp.jsx';
import { FlowApp } from './apps/FlowApp.jsx';
import { InsightApp } from './apps/InsightApp.jsx';
import { AiStudioApp } from './apps/AiStudioApp.jsx';
import { EnterpriseApp } from './apps/EnterpriseApp.jsx';
import { buildHashForRoute, getRouteFromHash } from './router.mjs';
import './style.css';
import './crm/crm.css';
import { LandingPage } from './LandingPage.jsx';
import { AiSidebar } from './components/AiSidebar.jsx';
import './retro-os.css';

const APP_COMPONENTS = {
  os: OsApp,
  crm: CrmApp,
  hr: HrApp,
  pos: PosApp,
  inventory: InventoryApp,
  finance: FinanceApp,
  grow: GrowApp,
  projects: ProjectsApp,
  flow: FlowApp,
  insight: InsightApp,
  pay: PayApp,
  ai: AiStudioApp,
  enterprise: EnterpriseApp,
};

function App() {
  const [route, setRoute] = useState(() => getRouteFromHash(window.location.hash));
  const [fullScreen, setFullScreen] = useState(false);

  const product = products.find((item) => item.id === route.productId) ?? products[0];
  const ActiveAppComponent = APP_COMPONENTS[product.id] ?? OsApp;

  useEffect(() => {
    function handleHashChange() {
      setRoute(getRouteFromHash(window.location.hash));
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    document.title =
      route.view === 'landing' ? 'Vardaan OS' : `${product.name} — Vardaan OS`;
  }, [route.view, product.name]);

  function navigateTo(nextView, productId = 'crm') {
    const nextHash = buildHashForRoute(nextView, productId);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    setRoute({ view: nextView, productId });
  }

  function selectProduct(productId) {
    navigateTo('workspace', productId);
  }

  function launchWorkspace(productId = 'crm') {
    navigateTo('workspace', productId);
  }

  if (route.view === 'landing') {
    return <LandingPage onLaunchWorkspace={launchWorkspace} />;
  }

  return (
    <div className="ai-shell">
      {!fullScreen && (
        <AiSidebar
          activeId={product.id}
          onSelectProduct={selectProduct}
          onBackToOverview={() => navigateTo('landing')}
        />
      )}

      <main className="ai-main-content crm-main">
        <div className="crt-app-titlebar">
          <div className="crt-app-titlebar-left">
            <span>■ /DEV/VARDAAN/{product.id.toUpperCase()}</span>
            {product.id !== 'os' ? (
              <button
                type="button"
                className="app-page-btn"
                onClick={() => selectProduct('os')}
              >
                ← All Apps
              </button>
            ) : (
              <button
                type="button"
                className="app-page-btn"
                onClick={() => navigateTo('landing')}
              >
                ← Desktop
              </button>
            )}
            <span className="app-route-pill">
              #/{product.id} · {product.role}
            </span>
          </div>

          <div className="crt-app-titlebar-right">
            {product.id !== 'os' && (
              <button
                type="button"
                className="app-page-btn"
                onClick={() => navigateTo('landing')}
              >
                Desktop
              </button>
            )}
            <button
              type="button"
              className={`app-page-btn ${fullScreen ? 'app-page-btn--dark' : ''}`}
              onClick={() => setFullScreen((prev) => !prev)}
            >
              {fullScreen ? '[ SHOW_DOCK ]' : '[ FULL_SCR ]'}
            </button>
          </div>
        </div>

        <div className="crt-app-body">
          <header className="page-header">
            <span className="tag">
              LOCAL WORKSPACE <span aria-hidden="true">·</span> SAVED IN BROWSER
            </span>
            <h2>{product.name}</h2>
            <p>{product.description}</p>
          </header>

          <ActiveAppComponent onSelectProduct={selectProduct} />

          {product.id === 'pay' && (
            <p className="payment-note">
              Cashfree checkout is disabled until secure server integration is implemented.
            </p>
          )}

          <footer>
            Prototype only. Records save locally in your browser. Do not enter personal or financial information.
          </footer>
        </div>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
