import React, { useEffect, useState } from 'react';
import {
  COMPANY_SIZES,
  CONTACT_STATUSES,
  DEAL_STAGES,
  DEFAULT_OWNERS,
  STAGE_DEFAULT_PROBABILITY,
  sanitizeHttpUrl,
} from './crmData.mjs';

export function EntityModal({ modal, companies, onClose, onSave }) {
  if (!modal) return null;

  const { type, initial } = modal;
  const isEdit = Boolean(initial?.id);

  const [form, setForm] = useState(() => {
    if (type === 'contact') {
      return {
        name: initial?.name ?? '',
        email: initial?.email ?? '',
        phone: initial?.phone ?? '',
        role: initial?.role ?? '',
        company: initial?.company ?? '',
        status: initial?.status ?? 'Lead',
        lastContacted:
          initial?.lastContacted ?? new Date().toISOString().slice(0, 10),
      };
    }
    if (type === 'company') {
      return {
        name: initial?.name ?? '',
        industry: initial?.industry ?? '',
        size: initial?.size ?? '11-50',
        website: initial?.website ?? '',
      };
    }
    return {
      title: initial?.title ?? '',
      company: initial?.company ?? '',
      value: initial?.value ?? 10000,
      stage: initial?.stage ?? 'Lead',
      probability:
        initial?.probability ??
        STAGE_DEFAULT_PROBABILITY[initial?.stage ?? 'Lead'],
      expectedCloseDate: initial?.expectedCloseDate ?? '',
      owner: initial?.owner ?? DEFAULT_OWNERS[0],
    };
  });

  const [error, setError] = useState('');

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  function updateField(key, val) {
    setError('');
    setForm((prev) => {
      const next = { ...prev, [key]: val };
      if (type === 'deal' && key === 'stage' && !isEdit) {
        next.probability = STAGE_DEFAULT_PROBABILITY[val] ?? prev.probability;
      }
      return next;
    });
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (type === 'company' && form.website.trim()) {
      const safeUrl = sanitizeHttpUrl(form.website);
      if (!safeUrl) {
        setError('Website must be a valid http:// or https:// URL.');
        return;
      }
      onSave(type, initial?.id ?? null, { ...form, website: safeUrl });
      return;
    }
    onSave(type, initial?.id ?? null, form);
  }

  const titleLabel =
    type === 'contact'
      ? isEdit
        ? 'Edit Contact'
        : 'New Contact'
      : type === 'company'
      ? isEdit
        ? 'Edit Company'
        : 'New Company'
      : isEdit
      ? 'Edit Deal'
      : 'New Deal';

  return (
    <div
      className="crm-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="crm-modal"
        role="dialog"
        aria-modal="true"
        aria-label={titleLabel}
      >
        <div className="crm-modal-header">
          <h3>{titleLabel}</h3>
          <button
            type="button"
            className="crm-icon-btn"
            aria-label="Close modal"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <form className="crm-modal-form" onSubmit={handleSubmit}>
          {type === 'contact' && (
            <>
              <label>
                <span>Name *</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  placeholder="e.g. Maya Lin"
                />
              </label>
              <div className="crm-form-2col">
                <label>
                  <span>Email</span>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => updateField('email', e.target.value)}
                    placeholder="maya@company.com"
                  />
                </label>
                <label>
                  <span>Phone</span>
                  <input
                    value={form.phone}
                    onChange={(e) => updateField('phone', e.target.value)}
                    placeholder="+1 (415) 555-0142"
                  />
                </label>
              </div>
              <div className="crm-form-2col">
                <label>
                  <span>Role</span>
                  <input
                    value={form.role}
                    onChange={(e) => updateField('role', e.target.value)}
                    placeholder="VP of Operations"
                  />
                </label>
                <label>
                  <span>Company</span>
                  <input
                    list="crm-company-options"
                    value={form.company}
                    onChange={(e) => updateField('company', e.target.value)}
                    placeholder="Company name"
                  />
                </label>
              </div>
              <div className="crm-form-2col">
                <label>
                  <span>Status</span>
                  <select
                    value={form.status}
                    onChange={(e) => updateField('status', e.target.value)}
                  >
                    {CONTACT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Last Contacted</span>
                  <input
                    type="date"
                    value={form.lastContacted}
                    onChange={(e) =>
                      updateField('lastContacted', e.target.value)
                    }
                  />
                </label>
              </div>
            </>
          )}

          {type === 'company' && (
            <>
              <label>
                <span>Company Name *</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  placeholder="e.g. Northstar Logistics"
                />
              </label>
              <div className="crm-form-2col">
                <label>
                  <span>Industry</span>
                  <input
                    value={form.industry}
                    onChange={(e) => updateField('industry', e.target.value)}
                    placeholder="e.g. SaaS, Design Agency"
                  />
                </label>
                <label>
                  <span>Company Size</span>
                  <select
                    value={form.size}
                    onChange={(e) => updateField('size', e.target.value)}
                  >
                    {COMPANY_SIZES.map((sz) => (
                      <option key={sz} value={sz}>
                        {sz} employees
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                <span>Website</span>
                <input
                  type="url"
                  value={form.website}
                  onChange={(e) => updateField('website', e.target.value)}
                  placeholder="https://example.com"
                />
              </label>
            </>
          )}

          {type === 'deal' && (
            <>
              <label>
                <span>Deal Title *</span>
                <input
                  required
                  value={form.title}
                  onChange={(e) => updateField('title', e.target.value)}
                  placeholder="e.g. Annual Retainer Expansion"
                />
              </label>
              <div className="crm-form-2col">
                <label>
                  <span>Company</span>
                  <input
                    list="crm-company-options"
                    value={form.company}
                    onChange={(e) => updateField('company', e.target.value)}
                    placeholder="Company name"
                  />
                </label>
                <label>
                  <span>Deal Value (USD)</span>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    required
                    value={form.value}
                    onChange={(e) => updateField('value', e.target.value)}
                  />
                </label>
              </div>
              <div className="crm-form-2col">
                <label>
                  <span>Stage</span>
                  <select
                    value={form.stage}
                    onChange={(e) => updateField('stage', e.target.value)}
                  >
                    {DEAL_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Probability (%)</span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={form.probability}
                    onChange={(e) => updateField('probability', e.target.value)}
                  />
                </label>
              </div>
              <div className="crm-form-2col">
                <label>
                  <span>Expected Close Date</span>
                  <input
                    type="date"
                    value={form.expectedCloseDate}
                    onChange={(e) =>
                      updateField('expectedCloseDate', e.target.value)
                    }
                  />
                </label>
                <label>
                  <span>Owner</span>
                  <input
                    list="crm-owner-options"
                    value={form.owner}
                    onChange={(e) => updateField('owner', e.target.value)}
                    placeholder="Deal owner"
                  />
                </label>
              </div>
            </>
          )}

          <datalist id="crm-company-options">
            {companies.map((c) => (
              <option key={c.id} value={c.name} />
            ))}
          </datalist>
          <datalist id="crm-owner-options">
            {DEFAULT_OWNERS.map((owner) => (
              <option key={owner} value={owner} />
            ))}
          </datalist>

          {error && (
            <p className="crm-form-error" role="alert">
              {error}
            </p>
          )}

          <div className="crm-modal-footer">
            <button
              type="button"
              className="crm-btn crm-btn-secondary"
              onClick={onClose}
            >
              Cancel
            </button>
            <button type="submit" className="crm-btn crm-btn-primary">
              {isEdit ? 'Save changes' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
