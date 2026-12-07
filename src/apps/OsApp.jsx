import React, { useState } from 'react';
import { products } from '../catalog.mjs';
import { usePersistedState } from './appStorage.mjs';

const STORAGE_KEY = 'vardaan_os_state_v1';

function createInitialOsState() {
  return {
    orgName: 'Vardaan Retail & Trading Pvt Ltd',
    activeBranchId: 'br-1',
    branches: [
      { id: 'br-1', name: 'Mumbai Flagship HQ', city: 'Mumbai', status: 'Active' },
      { id: 'br-2', name: 'Bengaluru Fulfillment Hub', city: 'Bengaluru', status: 'Active' },
      { id: 'br-3', name: 'Pune Pop-up Kiosk', city: 'Pune', status: 'Paused' },
    ],
  };
}

export function OsApp({ onSelectProduct }) {
  const [state, setState] = usePersistedState(STORAGE_KEY, createInitialOsState);
  const [branchName, setBranchName] = useState('');
  const [branchCity, setBranchCity] = useState('');

  const activeBranches = state.branches.filter((b) => b.status === 'Active').length;
  const activeBranch = state.branches.find((b) => b.id === state.activeBranchId) ?? state.branches[0];

  function addBranch(event) {
    event.preventDefault();
    if (!branchName.trim()) return;
    const next = {
      id: `br-${Date.now()}`,
      name: branchName.trim(),
      city: branchCity.trim() || 'Remote',
      status: 'Active',
    };
    setState((prev) => ({ ...prev, branches: [...prev.branches, next] }));
    setBranchName('');
    setBranchCity('');
  }

  function toggleBranchStatus(branchId) {
    setState((prev) => ({
      ...prev,
      branches: prev.branches.map((b) =>
        b.id === branchId
          ? { ...b, status: b.status === 'Active' ? 'Paused' : 'Active' }
          : b,
      ),
    }));
  }

  return (
    <div className="crm-workspace">
      <section className="crm-kpi-grid" aria-label="Organization summary">
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">ORGANIZATION</span>
          <strong className="crm-kpi-value" style={{ fontSize: '17px' }}>{state.orgName}</strong>
          <span className="crm-kpi-sub">Active workspace tenant</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">ACTIVE BRANCH</span>
          <strong className="crm-kpi-value" style={{ fontSize: '17px' }}>{activeBranch?.name}</strong>
          <span className="crm-kpi-sub">{activeBranches} of {state.branches.length} branches online</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">INSTALLED APPS</span>
          <strong className="crm-kpi-value">{products.length} Apps</strong>
          <span className="crm-kpi-sub">Click any app below to open its page</span>
        </article>
      </section>

      <section className="crm-panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">APP LAUNCHER</span>
            <h3>Open any Vardaan App Page</h3>
          </div>
          <button
            type="button"
            className="crm-btn crm-btn-secondary"
            onClick={() => setState(createInitialOsState())}
          >
            Reset demo
          </button>
        </div>
        <div className="grid">
          {products
            .filter((item) => item.id !== 'os')
            .map((item) => (
              <article key={item.id} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '10px' }}>
                <div>
                  <span className="feature-mark" aria-hidden="true">#/{item.id}</span>
                  <h3>{item.name}</h3>
                  <p>{item.description} · {item.role}</p>
                </div>
                <button
                  type="button"
                  className="crm-btn crm-btn-primary"
                  onClick={() => onSelectProduct(item.id)}
                >
                  Open {item.name.replace('Vardaan ', '')} →
                </button>
              </article>
            ))}
        </div>
      </section>

      <section className="crm-panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">BRANCH MANAGEMENT</span>
            <h3>Locations &amp; Access</h3>
          </div>
        </div>
        <form onSubmit={addBranch} style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
          <input
            type="text"
            placeholder="New branch name"
            value={branchName}
            onChange={(e) => setBranchName(e.target.value)}
            required
          />
          <input
            type="text"
            placeholder="City"
            value={branchCity}
            onChange={(e) => setBranchCity(e.target.value)}
          />
          <button type="submit" className="crm-btn crm-btn-primary">
            + Add Branch
          </button>
        </form>
        <ul className="record-list">
          {state.branches.map((branch) => (
            <li key={branch.id}>
              <div>
                <strong>{branch.name}</strong>
                <div style={{ fontSize: '12px', color: 'var(--muted)' }}>
                  {branch.city} · {branch.status}
                  {state.activeBranchId === branch.id ? ' · Current' : ''}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="crm-btn crm-btn-secondary"
                  onClick={() => setState((prev) => ({ ...prev, activeBranchId: branch.id }))}
                >
                  {state.activeBranchId === branch.id ? 'Selected' : 'Switch'}
                </button>
                <button
                  type="button"
                  className="crm-btn crm-btn-ghost"
                  onClick={() => toggleBranchStatus(branch.id)}
                >
                  {branch.status === 'Active' ? 'Pause' : 'Activate'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
