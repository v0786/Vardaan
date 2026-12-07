import React, { useEffect, useState } from 'react';
import './landing.css';

const SHOWCASE_MODULES = [
  {
    id: 'crm',
    code: '01 / CRM',
    name: 'Vardaan CRM',
    tag: 'Pipeline · Contacts · Deals',
    description:
      'Manage customer relationships, track Kanban deal stages, forecast weighted revenue, and export clean CSVs.',
    metricLabel: 'OPEN PIPELINE',
    metricValue: 'LIVE KANBAN',
    bars: [86, 64, 48],
  },
  {
    id: 'hr',
    code: '02 / HR',
    name: 'Vardaan HR',
    tag: 'Directory · Attendance · Leave',
    description:
      'Unified people operations with employee directory, daily attendance tracking, and instant leave approvals.',
    metricLabel: 'TEAM OPS',
    metricValue: 'ACTIVE',
    bars: [92, 74, 58],
  },
  {
    id: 'inventory',
    code: '03 / INVENTORY',
    name: 'Vardaan Inventory',
    tag: 'SKUs · Stock · Purchase Orders',
    description:
      'Real-time stock movement ledger, low-stock alerts, SKU valuation, and supplier purchase order workflows.',
    metricLabel: 'STOCK LEDGER',
    metricValue: 'SYNCED',
    bars: [78, 88, 42],
  },
  {
    id: 'projects',
    code: '04 / PROJECTS',
    name: 'Vardaan Projects',
    tag: 'Tasks · Milestones · Delivery',
    description:
      'Keep teams aligned with structured project tracking, open task queues, and milestone completion metrics.',
    metricLabel: 'DELIVERY',
    metricValue: 'ON TRACK',
    bars: [81, 69, 90],
  },
  {
    id: 'finance',
    code: '05 / FINANCE',
    name: 'Vardaan Finance',
    tag: 'Ledger · Cash Flow · Margin',
    description:
      'Integer-precision money arithmetic for income, expenses, net profit, and real-time margin visibility.',
    metricLabel: 'NET MARGIN',
    metricValue: 'VERIFIED',
    bars: [94, 52, 76],
  },
];

const MARQUEE_ITEMS = [
  'VARDAAN CRM',
  'VARDAAN HR',
  'VARDAAN INVENTORY',
  'VARDAAN PROJECTS',
  'VARDAAN FINANCE',
  'VARDAAN POS',
  'VARDAAN GROW',
  'VARDAAN PAY',
];

const CAPABILITIES = [
  {
    num: '01 / OPERATIONS',
    title: 'Core Execution',
    items: [
      'CRM & Weighted Deal Pipeline',
      'Project & Milestone Tracking',
      'Inventory & Stock Movements',
      'Point of Sale & Invoicing',
    ],
  },
  {
    num: '02 / PEOPLE & FINANCE',
    title: 'Backbone Systems',
    items: [
      'Employee Directory & Roles',
      'Attendance & Leave Approvals',
      'Double-Entry Ledger & Cash Flow',
      'Integer-Safe Profit Reporting',
    ],
  },
  {
    num: '03 / GROWTH & SCALE',
    title: 'Multi-Branch OS',
    items: [
      'Organization & Branch Access',
      'Marketing Campaigns & Consent',
      'Customer Loyalty & Referrals',
      'Local-First Browser Persistence',
    ],
  },
];

const INSIGHTS = [
  {
    num: '01',
    title: 'Local-First Speed & Browser Persistence',
    sub: 'Instant state transitions with zero network latency across all five active workspaces.',
  },
  {
    num: '02',
    title: 'Zero-Friction Modularity Across 8+ Business Domains',
    sub: 'Start with CRM or Finance and activate HR, Inventory, Projects, POS, and Grow as you scale.',
  },
  {
    num: '03',
    title: 'Built-In Tenant Boundaries & Integer Money Arithmetic',
    sub: 'Engineered with strict domain isolation and cent-level integer math to eliminate rounding drift.',
  },
];

export function LandingPage({ onLaunchWorkspace }) {
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setClock(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  function handleMouseMove(event) {
    const root = event.currentTarget;
    root.style.setProperty('--mx', `${event.clientX}px`);
    root.style.setProperty('--my', `${event.clientY}px`);
  }

  return (
    <div className="landing-root" onMouseMove={handleMouseMove}>
      <div className="landing-glow" aria-hidden="true" />

      <header className="landing-nav">
        <div className="landing-nav-inner">
          <div className="landing-logo-wrap">
            <a href="#top" className="landing-logo">
              VARDAAN.
            </a>
            <span className="landing-status">
              <span className="landing-status-dot" aria-hidden="true" />
              Modular Business OS · v0.1
            </span>
          </div>

          <nav className="landing-nav-links" aria-label="Landing navigation">
            <a href="#modules">Modules</a>
            <a href="#capabilities">Capabilities</a>
            <a href="#philosophy">Philosophy</a>
            <a href="#insights">Architecture</a>
          </nav>

          <button
            type="button"
            className="landing-cta-btn"
            onClick={() => onLaunchWorkspace('crm')}
          >
            Launch Workspace →
          </button>
        </div>
      </header>

      <main id="top">
        <section className="landing-hero">
          <div className="landing-container">
            <span className="landing-eyebrow">MANAGE. GROW. PROSPER.</span>
            <h1 className="landing-hero-title">
              We engineer the operating system for ambitious businesses.
            </h1>
            <p className="landing-hero-sub">
              One unified, modular workspace for CRM, HR, Inventory, Projects, Finance, and POS—built
              for operational clarity, speed, and zero-friction execution.
            </p>
            <div className="landing-hero-actions">
              <button
                type="button"
                className="landing-cta-btn"
                onClick={() => onLaunchWorkspace('crm')}
              >
                Open Live Workspace →
              </button>
              <a href="#modules" className="landing-ghost-btn">
                Explore Modules ↓
              </a>
            </div>
          </div>
        </section>

        <div className="landing-marquee" aria-label="Vardaan modules">
          <div className="landing-marquee-track">
            {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((item, idx) => (
              <span key={`${item}-${idx}`} className="landing-marquee-item">
                {item}
              </span>
            ))}
          </div>
        </div>

        <section id="modules" className="landing-section">
          <div className="landing-container">
            <div className="landing-section-head">
              <div>
                <span className="landing-section-label">SELECTED MODULES</span>
                <h2 className="landing-section-title">Five live workspaces, one OS.</h2>
              </div>
              <button
                type="button"
                className="landing-ghost-btn"
                onClick={() => onLaunchWorkspace('crm')}
              >
                Enter App →
              </button>
            </div>

            <div className="landing-work-grid">
              {SHOWCASE_MODULES.map((mod) => (
                <button
                  key={mod.id}
                  type="button"
                  className="landing-work-card"
                  onClick={() => onLaunchWorkspace(mod.id)}
                >
                  <div className="landing-work-preview">
                    <div className="landing-preview-top">
                      <span>{mod.code}</span>
                      <span className="landing-preview-pill">{mod.metricValue}</span>
                    </div>
                    <div className="landing-preview-bars" aria-hidden="true">
                      {mod.bars.map((width, i) => (
                        <div key={i} className="landing-preview-bar">
                          <span style={{ width: `${width}%` }} />
                        </div>
                      ))}
                    </div>
                    <div className="landing-preview-top">
                      <span>{mod.metricLabel}</span>
                      <span>OPEN MODULE →</span>
                    </div>
                  </div>

                  <div className="landing-work-meta">
                    <h3 className="landing-work-name">{mod.name}</h3>
                    <span className="landing-work-tag">{mod.tag}</span>
                  </div>
                  <p className="landing-work-desc">{mod.description}</p>
                </button>
              ))}
            </div>
          </div>
        </section>

        <section id="capabilities" className="landing-section">
          <div className="landing-container">
            <div className="landing-section-head">
              <div>
                <span className="landing-section-label">CAPABILITIES MATRIX</span>
                <h2 className="landing-section-title">Built like a blueprint.</h2>
              </div>
            </div>

            <div className="landing-matrix">
              {CAPABILITIES.map((col) => (
                <div key={col.num} className="landing-matrix-col">
                  <span className="landing-matrix-num">{col.num}</span>
                  <h3 className="landing-matrix-title">{col.title}</h3>
                  <ul className="landing-matrix-list">
                    {col.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="philosophy" className="landing-section">
          <div className="landing-container">
            <span className="landing-section-label">THE PHILOSOPHY</span>
            <p className="landing-philosophy">
              Software shouldn&apos;t feel like a spreadsheet.{' '}
              <span>
                We treat information architecture, speed, and operational clarity as critically as
                your bottom line.
              </span>
            </p>
          </div>
        </section>

        <section id="insights" className="landing-section">
          <div className="landing-container">
            <div className="landing-section-head">
              <div>
                <span className="landing-section-label">ARCHITECTURE NOTES</span>
                <h2 className="landing-section-title">Engineered for reliability.</h2>
              </div>
            </div>

            <div className="landing-insights">
              {INSIGHTS.map((row) => (
                <div key={row.num} className="landing-insight-row">
                  <span className="landing-insight-num">{row.num}</span>
                  <div>
                    <h3 className="landing-insight-title">{row.title}</h3>
                    <p className="landing-insight-sub">{row.sub}</p>
                  </div>
                  <span className="landing-insight-num">CORE</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-container">
          <h2 className="landing-footer-cta">Ready to run your business on Vardaan?</h2>
          <button
            type="button"
            className="landing-cta-btn"
            onClick={() => onLaunchWorkspace('crm')}
          >
            Launch Vardaan OS →
          </button>

          <div className="landing-footer-bar">
            <span>VARDAAN OS · LOCAL {clock}</span>
            <span>MANAGE. GROW. PROSPER.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
