import React, { useMemo, useState } from 'react';
import { usePersistedState } from './appStorage.mjs';

const STORAGE_KEY = 'vardaan_grow_state_v1';

function createInitialGrowState() {
  return {
    campaigns: [
      { id: 'cmp-1', name: 'Festive Loyalty Drop', channel: 'WhatsApp & SMS', reach: 1240, conversions: 64, status: 'Active' },
      { id: 'cmp-2', name: 'Win-Back Inactive Buyers', channel: 'Email', reach: 480, conversions: 21, status: 'Active' },
      { id: 'cmp-3', name: 'Partner Referral Bonus', channel: 'Referral Link', reach: 310, conversions: 19, status: 'Paused' },
    ],
  };
}

export function GrowApp() {
  const [state, setState] = usePersistedState(STORAGE_KEY, createInitialGrowState);
  const [name, setName] = useState('');
  const [channel, setChannel] = useState('WhatsApp & SMS');

  const stats = useMemo(() => {
    const active = state.campaigns.filter((c) => c.status === 'Active').length;
    const totalReach = state.campaigns.reduce((sum, c) => sum + c.reach, 0);
    const totalConv = state.campaigns.reduce((sum, c) => sum + c.conversions, 0);
    const rate = totalReach ? ((totalConv / totalReach) * 100).toFixed(1) : '0.0';
    return { active, totalReach, totalConv, rate };
  }, [state.campaigns]);

  function addCampaign(event) {
    event.preventDefault();
    if (!name.trim()) return;
    setState((prev) => ({
      ...prev,
      campaigns: [
        { id: `cmp-${Date.now()}`, name: name.trim(), channel, reach: 0, conversions: 0, status: 'Active' },
        ...prev.campaigns,
      ],
    }));
    setName('');
  }

  function toggleCampaign(id) {
    setState((prev) => ({
      ...prev,
      campaigns: prev.campaigns.map((c) =>
        c.id === id ? { ...c, status: c.status === 'Active' ? 'Paused' : 'Active' } : c,
      ),
    }));
  }

  return (
    <div className="crm-workspace">
      <section className="crm-kpi-grid" aria-label="Growth summary">
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">ACTIVE CAMPAIGNS</span>
          <strong className="crm-kpi-value">{stats.active}</strong>
          <span className="crm-kpi-sub">{state.campaigns.length} total campaigns</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">TOTAL REACH</span>
          <strong className="crm-kpi-value">{stats.totalReach.toLocaleString()}</strong>
          <span className="crm-kpi-sub">Opted-in contacts</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">CONVERSION RATE</span>
          <strong className="crm-kpi-value">{stats.rate}%</strong>
          <span className="crm-kpi-sub">{stats.totalConv} conversions</span>
        </article>
      </section>

      <section className="crm-panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">CAMPAIGNS &amp; REFERRALS</span>
            <h3>Launch Campaign</h3>
          </div>
          <button
            type="button"
            className="crm-btn crm-btn-secondary"
            onClick={() => setState(createInitialGrowState())}
          >
            Reset demo
          </button>
        </div>

        <form onSubmit={addCampaign} style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
          <input
            type="text"
            placeholder="Campaign name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <select
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            style={{ minHeight: '44px', borderRadius: '8px', border: '1px solid #d4dad6', padding: '0 12px', background: '#fff' }}
          >
            <option value="WhatsApp & SMS">WhatsApp &amp; SMS</option>
            <option value="Email">Email</option>
            <option value="Referral Link">Referral Link</option>
          </select>
          <button type="submit" className="crm-btn crm-btn-primary">
            + Launch
          </button>
        </form>

        <ul className="record-list">
          {state.campaigns.map((c) => (
            <li key={c.id}>
              <div>
                <strong>{c.name}</strong>
                <div style={{ fontSize: '12px', color: 'var(--muted)' }}>
                  {c.channel} · {c.reach} reached · {c.conversions} converted · <strong>{c.status}</strong>
                </div>
              </div>
              <button
                type="button"
                className="crm-btn crm-btn-secondary"
                onClick={() => toggleCampaign(c.id)}
              >
                {c.status === 'Active' ? 'Pause' : 'Resume'}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
