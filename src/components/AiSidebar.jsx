import React, { useEffect, useRef, useState } from 'react';
import { products } from '../catalog.mjs';
import './ai-sidebar.css';

const NAV_GROUPS = [
  {
    label: 'Main',
    items: [
      { id: 'os', label: 'Vardaan OS' },
      { id: 'crm', label: 'CRM', badge: 3 },
      { id: 'projects', label: 'Projects' },
      { id: 'insight', label: 'Insight' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { id: 'finance', label: 'Finance', badge: 2 },
      { id: 'inventory', label: 'Inventory' },
      { id: 'pos', label: 'POS' },
      { id: 'pay', label: 'Pay' },
    ],
  },
  {
    label: 'Growth & Team',
    items: [
      { id: 'hr', label: 'HR' },
      { id: 'grow', label: 'Grow' },
      { id: 'flow', label: 'Flow' },
    ],
  },
  {
    label: 'Platform',
    items: [
      { id: 'ai', label: 'Vardaan AI' },
      { id: 'enterprise', label: 'Enterprise' },
    ],
  },
];

const PRODUCT_BY_ID = Object.fromEntries(products.map((item) => [item.id, item]));

const KEYWORD_ALIASES = [
  { id: 'crm', terms: ['crm', 'lead', 'contact', 'deal', 'pipeline', 'sales'] },
  { id: 'finance', terms: ['finance', 'profit', 'expense', 'ledger', 'cash', 'margin'] },
  { id: 'hr', terms: ['hr', 'team', 'employee', 'leave', 'attendance', 'people'] },
  { id: 'inventory', terms: ['inventory', 'stock', 'sku', 'supplier', 'warehouse'] },
  { id: 'projects', terms: ['project', 'task', 'milestone'] },
  { id: 'pos', terms: ['pos', 'billing', 'cart', 'invoice', 'checkout'] },
  { id: 'pay', terms: ['pay', 'payment', 'cashfree'] },
  { id: 'grow', terms: ['grow', 'campaign', 'referral', 'marketing'] },
  { id: 'flow', terms: ['flow', 'automation', 'workflow'] },
  { id: 'insight', terms: ['insight', 'analytics', 'report', 'kpi'] },
  { id: 'enterprise', terms: ['enterprise', 'tenant', 'sso', 'audit'] },
  { id: 'os', terms: ['os', 'branch', 'organization'] },
  { id: 'ai', terms: ['vardaan ai', 'assistant'] },
];

function NavIcon({ id }) {
  const props = {
    width: 17,
    height: 17,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };

  switch (id) {
    case 'os':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case 'crm':
      return (
        <svg {...props}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case 'projects':
      return (
        <svg {...props}>
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
        </svg>
      );
    case 'insight':
      return (
        <svg {...props}>
          <path d="M3 3v18h18" />
          <path d="M18 17V9" />
          <path d="M13 17V5" />
          <path d="M8 17v-3" />
        </svg>
      );
    case 'finance':
      return (
        <svg {...props}>
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <line x1="2" y1="10" x2="22" y2="10" />
        </svg>
      );
    case 'inventory':
      return (
        <svg {...props}>
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
          <line x1="12" y1="22.08" x2="12" y2="12" />
        </svg>
      );
    case 'pos':
      return (
        <svg {...props}>
          <circle cx="9" cy="21" r="1" />
          <circle cx="20" cy="21" r="1" />
          <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
        </svg>
      );
    case 'pay':
      return (
        <svg {...props}>
          <path d="M12 2v20" />
          <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
        </svg>
      );
    case 'hr':
      return (
        <svg {...props}>
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
      );
    case 'grow':
      return (
        <svg {...props}>
          <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
          <polyline points="17 6 23 6 23 12" />
        </svg>
      );
    case 'flow':
      return (
        <svg {...props}>
          <polyline points="16 3 21 3 21 8" />
          <line x1="4" y1="20" x2="21" y2="3" />
          <polyline points="21 16 21 21 16 21" />
          <line x1="15" y1="15" x2="21" y2="21" />
        </svg>
      );
    case 'ai':
      return (
        <svg {...props}>
          <path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z" />
        </svg>
      );
    default:
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v4l3 3" />
        </svg>
      );
  }
}

function buildAssistantReply(prompt, activeId, onSelectProduct, onBackToOverview) {
  const q = prompt.toLowerCase();

  if (q.includes('overview') || q.includes('landing') || q.includes('home')) {
    onBackToOverview();
    return 'Returned to the Vardaan Overview landing page.';
  }

  if (q.includes('modules') || q.includes('list') || q.includes('all')) {
    const names = products.map((item) => item.name.replace('Vardaan ', '')).join(', ');
    return `Available Vardaan modules (${products.length}): ${names}. Ask me to open any of them.`;
  }

  const matched = KEYWORD_ALIASES.find((entry) =>
    entry.terms.some((term) => q.includes(term)),
  );
  if (matched && PRODUCT_BY_ID[matched.id]) {
    const target = PRODUCT_BY_ID[matched.id];
    onSelectProduct(target.id);
    return `Opened ${target.name} (${target.description}). Key areas: ${target.features.join(', ')}.`;
  }

  const current = PRODUCT_BY_ID[activeId];
  if (current && (q.includes('feature') || q.includes('what') || q.includes('help'))) {
    return `${current.name} covers ${current.features.join(', ')} (Role: ${current.role}). Ask to switch to CRM, Finance, HR, Inventory, Projects, or Overview.`;
  }

  return 'I can jump you to any Vardaan workspace or list its capabilities—try asking for CRM, Finance, HR, Inventory, Projects, or "all modules".';
}

export function AiSidebar({ activeId, onSelectProduct, onBackToOverview }) {
  const [expanded, setExpanded] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Hi! I am Vardaan AI. Ask me to open a workspace or summarize your modules.',
    },
  ]);

  const inputRef = useRef(null);
  const messagesEndRef = useRef(null);

  const activeProduct = PRODUCT_BY_ID[activeId];
  const activeLabel = activeProduct ? activeProduct.name : 'Vardaan OS';

  useEffect(() => {
    function onKeyDown(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'j') {
        event.preventDefault();
        setChatOpen((prev) => !prev);
      } else if (event.key === 'Escape') {
        if (chatOpen) setChatOpen(false);
        if (mobileMenuOpen) setMobileMenuOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chatOpen, mobileMenuOpen]);

  useEffect(() => {
    if (chatOpen) {
      inputRef.current?.focus();
    }
  }, [chatOpen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, chatOpen]);

  function handleSelect(productId) {
    onSelectProduct(productId);
    setMobileMenuOpen(false);
  }

  function submitPrompt(text) {
    const trimmed = text.trim();
    if (!trimmed) return;
    const reply = buildAssistantReply(trimmed, activeId, handleSelect, onBackToOverview);
    setMessages((prev) => [
      ...prev,
      { role: 'user', text: trimmed },
      { role: 'assistant', text: reply },
    ]);
    setInput('');
  }

  function handleFormSubmit(event) {
    event.preventDefault();
    submitPrompt(input);
  }

  return (
    <div className="ai-sidebar-wrap">
      {/* Mobile compact floating top bar */}
      <div className="ai-mobile-topbar">
        <button
          type="button"
          className="ai-mobile-menu-btn"
          onClick={() => {
            setChatOpen(false);
            setMobileMenuOpen(true);
          }}
          aria-label="Open navigation menu"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>

        <div className="ai-mobile-brand">
          <span className="ai-brand-badge ai-brand-badge--sm">V</span>
          <span className="ai-mobile-title">{activeLabel}</span>
        </div>

        <button
          type="button"
          className="ai-mobile-ask-btn"
          onClick={() => {
            setMobileMenuOpen(false);
            setChatOpen((prev) => !prev);
          }}
          aria-label="Ask Vardaan AI"
        >
          <span className="ai-orb ai-orb--sm" aria-hidden="true" />
          <span>AI</span>
        </button>
      </div>

      {/* Mobile backdrop for drawer or chat */}
      {(mobileMenuOpen || chatOpen) && (
        <div
          className="ai-backdrop"
          onClick={() => {
            setMobileMenuOpen(false);
            setChatOpen(false);
          }}
          aria-hidden="true"
        />
      )}

      {/* Main Sidebar (Desktop sticky dock / Mobile slide-over drawer) */}
      <aside
        className={`ai-sidebar ${expanded ? 'ai-sidebar--expanded' : 'ai-sidebar--collapsed'} ${mobileMenuOpen ? 'is-mobile-open' : ''}`}
        aria-label="Vardaan navigation"
      >
        <div className="ai-sidebar-header">
          {expanded || mobileMenuOpen ? (
            <>
              <div className="ai-brand-row">
                <div className="ai-brand-badge">V</div>
                <div className="ai-brand-text">
                  <span className="ai-brand-title">VARDAAN</span>
                  <span className="ai-brand-sub">Business OS</span>
                </div>
              </div>
              <button
                type="button"
                className="ai-collapse-btn ai-desktop-only"
                onClick={() => setExpanded(false)}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
              >
                ‹
              </button>
              <button
                type="button"
                className="ai-collapse-btn ai-mobile-only"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
              >
                ×
              </button>
            </>
          ) : (
            <>
              <div className="ai-tooltip-wrap">
                <button
                  type="button"
                  className="ai-orb"
                  onClick={() => setChatOpen((prev) => !prev)}
                  aria-label="Ask Vardaan AI"
                  title="Ask Vardaan AI ⌘J"
                />
                <span className="ai-tooltip">Ask Vardaan AI ⌘J</span>
              </div>
              <button
                type="button"
                className="ai-collapse-btn"
                onClick={() => setExpanded(true)}
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                ›
              </button>
            </>
          )}
        </div>

        {(expanded || mobileMenuOpen) && (
          <button
            type="button"
            className="ai-ask-pill"
            onClick={() => {
              setMobileMenuOpen(false);
              setChatOpen((prev) => !prev);
            }}
          >
            <span className="ai-orb ai-orb--sm" aria-hidden="true" />
            <span className="ai-ask-pill-text">Ask Vardaan AI...</span>
            <kbd className="ai-kbd">⌘J</kbd>
          </button>
        )}

        <nav className="ai-nav-scroll" aria-label="Products">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="ai-nav-group">
              {(expanded || mobileMenuOpen) && (
                <div className="ai-nav-group-label">{group.label}</div>
              )}
              {group.items.map((item) => {
                const isActive = activeId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="ai-nav-item"
                    aria-current={isActive ? 'page' : undefined}
                    title={!expanded ? item.label : undefined}
                    onClick={() => handleSelect(item.id)}
                  >
                    <NavIcon id={item.id} />
                    {(expanded || mobileMenuOpen) && (
                      <span className="ai-nav-label">{item.label}</span>
                    )}
                    {item.badge != null && <span className="ai-badge">{item.badge}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="ai-sidebar-footer">
          {expanded || mobileMenuOpen ? (
            <>
              <div className="ai-user-row">
                <div className="ai-avatar">V</div>
                <div className="ai-user-meta">
                  <span className="ai-user-name">Workspace Owner</span>
                  <span className="ai-user-email">owner@vardaan.os</span>
                </div>
              </div>
              <button
                type="button"
                className="ai-overview-link"
                onClick={onBackToOverview}
              >
                ← Overview
              </button>
            </>
          ) : (
            <div className="ai-tooltip-wrap">
              <button
                type="button"
                className="ai-avatar"
                onClick={onBackToOverview}
                aria-label="Back to Overview"
                title="Back to Overview"
              >
                V
              </button>
              <span className="ai-tooltip">Back to Overview</span>
            </div>
          )}
        </div>
      </aside>

      {/* Floating Companion AI Chat Panel */}
      {chatOpen && (
        <section
          className={`ai-chat-panel ${expanded ? 'ai-chat-panel--expanded-offset' : 'ai-chat-panel--collapsed-offset'}`}
          aria-label="Vardaan AI Assistant"
        >
          <header className="ai-chat-header">
            <div className="ai-chat-title-wrap">
              <span className="ai-orb ai-orb--sm" aria-hidden="true" />
              <div>
                <div className="ai-chat-title">Vardaan AI</div>
                <div className="ai-chat-status">Ready to help</div>
              </div>
            </div>
            <button
              type="button"
              className="ai-collapse-btn"
              onClick={() => setChatOpen(false)}
              aria-label="Close AI chat"
            >
              ×
            </button>
          </header>

          <div className="ai-chat-messages">
            {messages.map((msg, index) => (
              <div
                key={index}
                className={`ai-msg ${msg.role === 'user' ? 'ai-msg--user' : 'ai-msg--assistant'}`}
              >
                {msg.text}
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          <div className="ai-chat-suggestions">
            <button type="button" className="ai-chip" onClick={() => submitPrompt('Open CRM')}>
              Open CRM
            </button>
            <button type="button" className="ai-chip" onClick={() => submitPrompt('Check Finance')}>
              Check Finance
            </button>
            <button type="button" className="ai-chip" onClick={() => submitPrompt('Open Inventory')}>
              Inventory
            </button>
            <button type="button" className="ai-chip" onClick={() => submitPrompt('All modules')}>
              All modules
            </button>
          </div>

          <form className="ai-chat-form" onSubmit={handleFormSubmit}>
            <input
              ref={inputRef}
              type="text"
              className="ai-chat-input"
              placeholder="Ask Vardaan AI anything..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button type="submit" className="ai-chat-send" aria-label="Send">
              ↑
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
