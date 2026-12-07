import React, { useState } from 'react';
import { usePersistedState } from './appStorage.mjs';

const STORAGE_KEY = 'vardaan_flow_state_v1';

function createInitialFlowState() {
  return {
    flows: [
      { id: 'fl-1', title: 'Low Stock → Draft Purchase Order', trigger: 'Inventory < Reorder Level', action: 'Create Draft PO', runs: 14, enabled: true },
      { id: 'fl-2', title: 'Won CRM Deal → Create Project', trigger: 'Deal Stage = Won', action: 'Initialize Onboarding Project', runs: 9, enabled: true },
      { id: 'fl-3', title: 'Paid POS Invoice → Finance Ledger', trigger: 'POS Invoice Paid', action: 'Post Income Entry', runs: 37, enabled: true },
    ],
    lastRunLog: '',
  };
}

export function FlowApp() {
  const [state, setState] = usePersistedState(STORAGE_KEY, createInitialFlowState);
  const [title, setTitle] = useState('');
  const [trigger, setTrigger] = useState('New CRM Lead');
  const [action, setAction] = useState('Assign Follow-up Task');

  function addFlow(event) {
    event.preventDefault();
    if (!title.trim()) return;
    setState((prev) => ({
      ...prev,
      flows: [
        { id: `fl-${Date.now()}`, title: title.trim(), trigger, action, runs: 0, enabled: true },
        ...prev.flows,
      ],
    }));
    setTitle('');
  }

  function runFlow(flow) {
    setState((prev) => ({
      ...prev,
      flows: prev.flows.map((f) => (f.id === flow.id ? { ...f, runs: f.runs + 1 } : f)),
      lastRunLog: `Executed "${flow.title}" (${flow.trigger} → ${flow.action}).`,
    }));
  }

  function toggleFlow(id) {
    setState((prev) => ({
      ...prev,
      flows: prev.flows.map((f) => (f.id === id ? { ...f, enabled: !f.enabled } : f)),
    }));
  }

  const enabledCount = state.flows.filter((f) => f.enabled).length;
  const totalRuns = state.flows.reduce((sum, f) => sum + f.runs, 0);

  return (
    <div className="crm-workspace">
      <section className="crm-kpi-grid" aria-label="Automation summary">
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">ACTIVE WORKFLOWS</span>
          <strong className="crm-kpi-value">{enabledCount}</strong>
          <span className="crm-kpi-sub">{state.flows.length} configured rules</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">TOTAL EXECUTIONS</span>
          <strong className="crm-kpi-value">{totalRuns}</strong>
          <span className="crm-kpi-sub">Cross-module triggers</span>
        </article>
      </section>

      {state.lastRunLog && (
        <div className="crm-banner" role="status">
          <span>{state.lastRunLog}</span>
          <button
            type="button"
            className="crm-btn crm-btn-ghost"
            onClick={() => setState((prev) => ({ ...prev, lastRunLog: '' }))}
          >
            Dismiss
          </button>
        </div>
      )}

      <section className="crm-panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">AUTOMATION RULES</span>
            <h3>Create Workflow</h3>
          </div>
          <button
            type="button"
            className="crm-btn crm-btn-secondary"
            onClick={() => setState(createInitialFlowState())}
          >
            Reset demo
          </button>
        </div>

        <form onSubmit={addFlow} style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
          <input
            type="text"
            placeholder="Workflow title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
          <input
            type="text"
            placeholder="Trigger"
            value={trigger}
            onChange={(e) => setTrigger(e.target.value)}
          />
          <input
            type="text"
            placeholder="Action"
            value={action}
            onChange={(e) => setAction(e.target.value)}
          />
          <button type="submit" className="crm-btn crm-btn-primary">
            + Add Rule
          </button>
        </form>

        <ul className="record-list">
          {state.flows.map((flow) => (
            <li key={flow.id}>
              <div>
                <strong>{flow.title}</strong>
                <div style={{ fontSize: '12px', color: 'var(--muted)' }}>
                  When: {flow.trigger} → Then: {flow.action} · {flow.runs} runs ·{' '}
                  <strong>{flow.enabled ? 'Enabled' : 'Paused'}</strong>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="crm-btn crm-btn-primary"
                  onClick={() => runFlow(flow)}
                >
                  Test Run
                </button>
                <button
                  type="button"
                  className="crm-btn crm-btn-secondary"
                  onClick={() => toggleFlow(flow.id)}
                >
                  {flow.enabled ? 'Pause' : 'Enable'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
