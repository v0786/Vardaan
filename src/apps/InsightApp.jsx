import React, { useMemo, useState } from 'react';
import { products } from '../catalog.mjs';

const METRICS = [
  { id: 'rev', domain: 'Revenue', label: 'CRM Open Pipeline', value: '₹12.4L', delta: '+14% MoM', targetId: 'crm' },
  { id: 'margin', domain: 'Revenue', label: 'Finance Net Margin', value: '28.4%', delta: '+2.1% QoQ', targetId: 'finance' },
  { id: 'pos', domain: 'Operations', label: 'POS Daily Billing', value: '₹48.2K', delta: '37 receipts', targetId: 'pos' },
  { id: 'stock', domain: 'Operations', label: 'Inventory Health', value: '142 SKUs', delta: '5 low-stock alerts', targetId: 'inventory' },
  { id: 'team', domain: 'People', label: 'HR Attendance Rate', value: '90.6%', delta: '29 / 32 present', targetId: 'hr' },
  { id: 'proj', domain: 'Operations', label: 'Project Delivery', value: '6 Active', delta: '23 open tasks', targetId: 'projects' },
];

export function InsightApp({ onSelectProduct }) {
  const [domain, setDomain] = useState('All');

  const visible = useMemo(
    () => (domain === 'All' ? METRICS : METRICS.filter((m) => m.domain === domain)),
    [domain],
  );

  return (
    <div className="crm-workspace">
      <div className="crm-toolbar">
        <div className="crm-tabs" role="tablist" aria-label="Insight domains">
          {['All', 'Revenue', 'Operations', 'People'].map((tab) => (
            <button
              key={tab}
              type="button"
              className={`crm-tab ${domain === tab ? 'is-active' : ''}`}
              onClick={() => setDomain(tab)}
            >
              {tab}
            </button>
          ))}
        </div>
        <span className="record-count">{products.length} connected modules</span>
      </div>

      <section className="crm-kpi-grid" aria-label="Executive metrics">
        {visible.map((item) => (
          <article key={item.id} className="crm-kpi-card">
            <span className="crm-kpi-label">{item.label.toUpperCase()}</span>
            <strong className="crm-kpi-value">{item.value}</strong>
            <span className="crm-kpi-sub">{item.delta}</span>
            <button
              type="button"
              className="crm-btn crm-btn-ghost"
              style={{ marginTop: '8px', alignSelf: 'flex-start', paddingLeft: 0 }}
              onClick={() => onSelectProduct(item.targetId)}
            >
              Open {item.targetId.toUpperCase()} →
            </button>
          </article>
        ))}
      </section>
    </div>
  );
}
