import React, { useState } from 'react';
import { canAccess } from '../domain.mjs';
import { usePersistedState } from './appStorage.mjs';

const STORAGE_KEY = 'vardaan_enterprise_state_v1';

const AVAILABLE_PERMISSIONS = ['crm.write', 'finance.read', 'pos.refund', 'hr.approve', 'inventory.adjust'];

function createInitialEnterpriseState() {
  return {
    organizationId: 'org-vardaan-hq',
    members: [
      { id: 'm-1', name: 'Owner Account', role: 'Owner', organizationId: 'org-vardaan-hq', permissions: [...AVAILABLE_PERMISSIONS] },
      { id: 'm-2', name: 'Counter Cashier', role: 'Cashier', organizationId: 'org-vardaan-hq', permissions: ['pos.refund'] },
      { id: 'm-3', name: 'External Auditor', role: 'Auditor', organizationId: 'org-partner-ext', permissions: ['finance.read'] },
    ],
  };
}

export function EnterpriseApp() {
  const [state, setState] = usePersistedState(STORAGE_KEY, createInitialEnterpriseState);
  const [testPermission, setTestPermission] = useState('finance.read');

  function toggleMemberPermission(memberId, permission) {
    setState((prev) => ({
      ...prev,
      members: prev.members.map((m) => {
        if (m.id !== memberId) return m;
        const has = m.permissions.includes(permission);
        return {
          ...m,
          permissions: has
            ? m.permissions.filter((p) => p !== permission)
            : [...m.permissions, permission],
        };
      }),
    }));
  }

  return (
    <div className="crm-workspace">
      <section className="crm-kpi-grid" aria-label="Enterprise controls">
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">TENANT BOUNDARY</span>
          <strong className="crm-kpi-value" style={{ fontSize: '18px' }}>{state.organizationId}</strong>
          <span className="crm-kpi-sub">Enforced via canAccess()</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">CONFIGURED MEMBERS</span>
          <strong className="crm-kpi-value">{state.members.length}</strong>
          <span className="crm-kpi-sub">Cross-tenant access denied automatically</span>
        </article>
      </section>

      <section className="crm-panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">ACCESS MATRIX</span>
            <h3>Role &amp; Tenant Guard Simulator</h3>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              value={testPermission}
              onChange={(e) => setTestPermission(e.target.value)}
              aria-label="Permission to verify"
              style={{ minHeight: '38px', borderRadius: '8px', border: '1px solid #d4dad6', padding: '0 10px', background: '#fff' }}
            >
              {AVAILABLE_PERMISSIONS.map((perm) => (
                <option key={perm} value={perm}>{perm}</option>
              ))}
            </select>
            <button
              type="button"
              className="crm-btn crm-btn-secondary"
              onClick={() => setState(createInitialEnterpriseState())}
            >
              Reset demo
            </button>
          </div>
        </div>

        <ul className="record-list">
          {state.members.map((member) => {
            const allowed = canAccess(member, state.organizationId, testPermission);
            return (
              <li key={member.id}>
                <div>
                  <strong>{member.name}</strong> · {member.role}
                  <div style={{ fontSize: '12px', color: 'var(--muted)' }}>
                    Tenant: {member.organizationId} · Access to <code>{testPermission}</code>:{' '}
                    <strong>{allowed ? 'ALLOWED' : 'BLOCKED'}</strong>
                  </div>
                </div>
                <button
                  type="button"
                  className="crm-btn crm-btn-secondary"
                  onClick={() => toggleMemberPermission(member.id, testPermission)}
                >
                  {member.permissions.includes(testPermission) ? 'Revoke' : 'Grant'} {testPermission}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
