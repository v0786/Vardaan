import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  COMPANY_SIZES,
  CONTACT_STATUSES,
  DEAL_STAGES,
  STAGE_DEFAULT_PROBABILITY,
  computePipelineMetrics,
  exportEntitiesToCsv,
  filterCompanies,
  filterContacts,
  filterDeals,
  formatCurrency,
  generateId,
  importEntitiesFromCsv,
  sanitizeHttpUrl,
} from './crmData.mjs';
import { loadCrmState, resetCrmState, saveCrmState } from './storage.mjs';
import { KanbanBoard } from './KanbanBoard.jsx';
import { ContactDrawer } from './ContactDrawer.jsx';
import { EntityModal } from './EntityModal.jsx';
import './crm.css';

export function CrmApp() {
  const [state, setState] = useState(() => loadCrmState());
  const [tab, setTab] = useState('pipeline'); // 'pipeline' | 'contacts' | 'companies' | 'deals'
  const [search, setSearch] = useState('');

  // Tab-specific filters
  const [contactStatusFilter, setContactStatusFilter] = useState('All');
  const [contactCompanyFilter, setContactCompanyFilter] = useState('All');
  const [companyIndustryFilter, setCompanyIndustryFilter] = useState('All');
  const [companySizeFilter, setCompanySizeFilter] = useState('All');
  const [dealStageFilter, setDealStageFilter] = useState('All');
  const [dealOwnerFilter, setDealOwnerFilter] = useState('All');

  const [selectedContactId, setSelectedContactId] = useState(null);
  const [modal, setModal] = useState(null); // { type: 'contact' | 'company' | 'deal', initial?: object }
  const [notice, setNotice] = useState(null);
  const [undoSnapshot, setUndoSnapshot] = useState(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    saveCrmState(state);
  }, [state]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => {
      setNotice(null);
      setUndoSnapshot(null);
    }, 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const metrics = useMemo(() => computePipelineMetrics(state.deals), [state.deals]);

  const uniqueCompanies = useMemo(
    () => Array.from(new Set(state.contacts.map((c) => c.company).filter(Boolean))).sort(),
    [state.contacts]
  );

  const uniqueIndustries = useMemo(
    () => Array.from(new Set(state.companies.map((c) => c.industry).filter(Boolean))).sort(),
    [state.companies]
  );

  const uniqueOwners = useMemo(
    () => Array.from(new Set(state.deals.map((d) => d.owner).filter(Boolean))).sort(),
    [state.deals]
  );

  const filteredContacts = useMemo(
    () =>
      filterContacts(state.contacts, {
        query: search,
        status: contactStatusFilter,
        company: contactCompanyFilter,
      }),
    [state.contacts, search, contactStatusFilter, contactCompanyFilter]
  );

  const filteredCompanies = useMemo(
    () =>
      filterCompanies(state.companies, {
        query: search,
        industry: companyIndustryFilter,
        size: companySizeFilter,
      }),
    [state.companies, search, companyIndustryFilter, companySizeFilter]
  );

  const filteredDeals = useMemo(
    () =>
      filterDeals(state.deals, {
        query: search,
        stage: tab === 'deals' ? dealStageFilter : 'All',
        owner: dealOwnerFilter,
      }),
    [state.deals, search, tab, dealStageFilter, dealOwnerFilter]
  );

  const selectedContact = useMemo(
    () => state.contacts.find((c) => c.id === selectedContactId) ?? null,
    [state.contacts, selectedContactId]
  );

  const activeEntityType =
    tab === 'contacts' ? 'contacts' : tab === 'companies' ? 'companies' : 'deals';

  function clearFilters() {
    setSearch('');
    setContactStatusFilter('All');
    setContactCompanyFilter('All');
    setCompanyIndustryFilter('All');
    setCompanySizeFilter('All');
    setDealStageFilter('All');
    setDealOwnerFilter('All');
  }

  function handleSaveEntity(type, id, form) {
    const recordId = id || generateId();
    setUndoSnapshot(null);

    if (type === 'contact') {
      const nextRecord = {
        id: recordId,
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        role: form.role.trim(),
        company: form.company.trim(),
        status: form.status,
        lastContacted: form.lastContacted,
      };
      setState((prev) => ({
        ...prev,
        contacts: id
          ? prev.contacts.map((c) => (c.id === id ? nextRecord : c))
          : [nextRecord, ...prev.contacts],
      }));
      setNotice(id ? `Updated contact ${nextRecord.name}.` : `Added contact ${nextRecord.name}.`);
    } else if (type === 'company') {
      const nextRecord = {
        id: recordId,
        name: form.name.trim(),
        industry: form.industry.trim() || 'Other',
        size: form.size,
        website: sanitizeHttpUrl(form.website),
      };
      setState((prev) => {
        const existing = id ? prev.companies.find((c) => c.id === id) : null;
        const oldName = existing?.name;
        const renamed = Boolean(oldName && oldName !== nextRecord.name);
        return {
          ...prev,
          companies: id
            ? prev.companies.map((c) => (c.id === id ? nextRecord : c))
            : [nextRecord, ...prev.companies],
          contacts: renamed
            ? prev.contacts.map((c) =>
                c.company === oldName ? { ...c, company: nextRecord.name } : c
              )
            : prev.contacts,
          deals: renamed
            ? prev.deals.map((d) =>
                d.company === oldName ? { ...d, company: nextRecord.name } : d
              )
            : prev.deals,
        };
      });
      setNotice(id ? `Updated company ${nextRecord.name}.` : `Added company ${nextRecord.name}.`);
    } else if (type === 'deal') {
      const rawValue = Number(form.value);
      const rawProb = Number(form.probability);
      const nextRecord = {
        id: recordId,
        title: form.title.trim(),
        company: form.company.trim(),
        value: Number.isFinite(rawValue) && rawValue >= 0 ? rawValue : 0,
        stage: form.stage,
        probability: Number.isFinite(rawProb)
          ? Math.round(Math.min(100, Math.max(0, rawProb)))
          : STAGE_DEFAULT_PROBABILITY[form.stage] ?? 0,
        expectedCloseDate: form.expectedCloseDate,
        owner: form.owner.trim() || 'Unassigned',
      };
      setState((prev) => ({
        ...prev,
        deals: id
          ? prev.deals.map((d) => (d.id === id ? nextRecord : d))
          : [nextRecord, ...prev.deals],
      }));
      setNotice(id ? `Updated deal ${nextRecord.title}.` : `Added deal ${nextRecord.title}.`);
    }

    setModal(null);
  }

  function handleMoveDeal(dealId, newStage) {
    setState((prev) => ({
      ...prev,
      deals: prev.deals.map((d) => {
        if (d.id !== dealId || d.stage === newStage) return d;
        return {
          ...d,
          stage: newStage,
          probability: STAGE_DEFAULT_PROBABILITY[newStage] ?? d.probability,
        };
      }),
    }));
  }

  function handleDeleteContact(contactId) {
    setUndoSnapshot(state);
    setState((prev) => {
      const nextActivities = { ...prev.activities };
      const nextTasks = { ...prev.tasks };
      delete nextActivities[contactId];
      delete nextTasks[contactId];
      return {
        ...prev,
        contacts: prev.contacts.filter((c) => c.id !== contactId),
        activities: nextActivities,
        tasks: nextTasks,
      };
    });
    if (selectedContactId === contactId) setSelectedContactId(null);
    setNotice('Contact deleted.');
  }

  function handleDeleteCompany(companyId) {
    setUndoSnapshot(state);
    setState((prev) => ({
      ...prev,
      companies: prev.companies.filter((c) => c.id !== companyId),
    }));
    setNotice('Company deleted.');
  }

  function handleDeleteDeal(dealId) {
    setUndoSnapshot(state);
    setState((prev) => ({
      ...prev,
      deals: prev.deals.filter((d) => d.id !== dealId),
    }));
    setNotice('Deal deleted.');
  }

  function handleContactStatusChange(contactId, status) {
    setState((prev) => ({
      ...prev,
      contacts: prev.contacts.map((c) =>
        c.id === contactId ? { ...c, status } : c
      ),
    }));
  }

  function handleMarkContactedToday(contactId) {
    const today = new Date().toISOString().slice(0, 10);
    setState((prev) => ({
      ...prev,
      contacts: prev.contacts.map((c) =>
        c.id === contactId ? { ...c, lastContacted: today } : c
      ),
    }));
    setNotice('Updated last contacted date to today.');
  }

  function handleAddActivity(contactId, { type, note }) {
    const entry = {
      id: generateId(),
      type,
      note,
      date: new Date().toISOString().slice(0, 16),
    };
    setState((prev) => ({
      ...prev,
      activities: {
        ...prev.activities,
        [contactId]: [entry, ...(prev.activities[contactId] ?? [])],
      },
      contacts: prev.contacts.map((c) =>
        c.id === contactId
          ? { ...c, lastContacted: entry.date.slice(0, 10) }
          : c
      ),
    }));
  }

  function handleDeleteActivity(contactId, activityId) {
    setState((prev) => ({
      ...prev,
      activities: {
        ...prev.activities,
        [contactId]: (prev.activities[contactId] ?? []).filter(
          (a) => a.id !== activityId
        ),
      },
    }));
  }

  function handleAddTask(contactId, { title, dueDate }) {
    const task = {
      id: generateId(),
      title,
      dueDate,
      done: false,
    };
    setState((prev) => ({
      ...prev,
      tasks: {
        ...prev.tasks,
        [contactId]: [task, ...(prev.tasks[contactId] ?? [])],
      },
    }));
  }

  function handleToggleTask(contactId, taskId) {
    setState((prev) => ({
      ...prev,
      tasks: {
        ...prev.tasks,
        [contactId]: (prev.tasks[contactId] ?? []).map((t) =>
          t.id === taskId ? { ...t, done: !t.done } : t
        ),
      },
    }));
  }

  function handleDeleteTask(contactId, taskId) {
    setState((prev) => ({
      ...prev,
      tasks: {
        ...prev.tasks,
        [contactId]: (prev.tasks[contactId] ?? []).filter(
          (t) => t.id !== taskId
        ),
      },
    }));
  }

  function handleExportCsv() {
    const rows =
      activeEntityType === 'contacts'
        ? filteredContacts
        : activeEntityType === 'companies'
        ? filteredCompanies
        : filteredDeals;

    const csv = exportEntitiesToCsv(activeEntityType, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `vardaan-${activeEntityType}-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setNotice(`Exported ${rows.length} ${activeEntityType} to CSV.`);
  }

  async function handleImportCsvFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const text = await file.text();
    const result = importEntitiesFromCsv(activeEntityType, text);
    if (result.error) {
      setNotice(result.error);
      return;
    }

    if (result.records.length === 0) {
      setNotice(`No valid ${activeEntityType} found in CSV.`);
      return;
    }

    setState((prev) => ({
      ...prev,
      [activeEntityType]: [...result.records, ...prev[activeEntityType]],
    }));

    const skippedText =
      result.skipped > 0 ? ` (${result.skipped} skipped)` : '';
    setNotice(
      `Imported ${result.records.length} ${activeEntityType}${skippedText}.`
    );
  }

  function handleResetDemo() {
    setUndoSnapshot(state);
    setState(resetCrmState());
    setSelectedContactId(null);
    clearFilters();
    setNotice('Restored sample B2B CRM data.');
  }

  function handleUndo() {
    if (!undoSnapshot) return;
    setState(undoSnapshot);
    setUndoSnapshot(null);
    setNotice('Previous state restored.');
  }

  const hasActiveFilters =
    Boolean(search.trim()) ||
    contactStatusFilter !== 'All' ||
    contactCompanyFilter !== 'All' ||
    companyIndustryFilter !== 'All' ||
    companySizeFilter !== 'All' ||
    dealStageFilter !== 'All' ||
    dealOwnerFilter !== 'All';

  return (
    <div className="crm-workspace">
      <section className="crm-kpi-grid" aria-label="Pipeline summary">
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">OPEN PIPELINE</span>
          <strong className="crm-kpi-value">
            {formatCurrency(metrics.openValue)}
          </strong>
          <span className="crm-kpi-sub">{metrics.openCount} active deals</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">WEIGHTED FORECAST</span>
          <strong className="crm-kpi-value">
            {formatCurrency(metrics.weightedForecast)}
          </strong>
          <span className="crm-kpi-sub">Probability-adjusted</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">CLOSED WON</span>
          <strong className="crm-kpi-value">
            {formatCurrency(metrics.wonValue)}
          </strong>
          <span className="crm-kpi-sub">
            {state.deals.filter((d) => d.stage === 'Won').length} won deals
          </span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">RELATIONSHIPS</span>
          <strong className="crm-kpi-value">
            {state.contacts.length} Contacts
          </strong>
          <span className="crm-kpi-sub">
            Across {state.companies.length} companies
          </span>
        </article>
      </section>

      <div className="crm-toolbar">
        <div className="crm-tabs" role="tablist" aria-label="CRM views">
          {[
            { id: 'pipeline', label: `Pipeline (${state.deals.length})` },
            { id: 'contacts', label: `Contacts (${state.contacts.length})` },
            { id: 'companies', label: `Companies (${state.companies.length})` },
            { id: 'deals', label: `Deals List (${state.deals.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`crm-tab ${tab === item.id ? 'is-active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="crm-toolbar-actions">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="visually-hidden"
            onChange={handleImportCsvFile}
          />
          <button
            type="button"
            className="crm-btn crm-btn-secondary"
            onClick={() => fileInputRef.current?.click()}
            title={`Import ${activeEntityType} from CSV`}
          >
            Import {activeEntityType} CSV
          </button>
          <button
            type="button"
            className="crm-btn crm-btn-secondary"
            onClick={handleExportCsv}
          >
            Export {activeEntityType} CSV
          </button>
          <button
            type="button"
            className="crm-btn crm-btn-ghost"
            onClick={handleResetDemo}
          >
            Reset demo
          </button>
          <button
            type="button"
            className="crm-btn crm-btn-primary"
            onClick={() =>
              setModal({
                type:
                  tab === 'contacts'
                    ? 'contact'
                    : tab === 'companies'
                    ? 'company'
                    : 'deal',
              })
            }
          >
            + New{' '}
            {tab === 'contacts'
              ? 'Contact'
              : tab === 'companies'
              ? 'Company'
              : 'Deal'}
          </button>
        </div>
      </div>

      <div className="crm-filters" role="search" aria-label="Search and filter">
        <input
          type="search"
          className="crm-search-input"
          placeholder={`Search ${activeEntityType}...`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        {tab === 'contacts' && (
          <>
            <select
              aria-label="Filter contacts by status"
              value={contactStatusFilter}
              onChange={(e) => setContactStatusFilter(e.target.value)}
            >
              <option value="All">All statuses</option>
              {CONTACT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter contacts by company"
              value={contactCompanyFilter}
              onChange={(e) => setContactCompanyFilter(e.target.value)}
            >
              <option value="All">All companies</option>
              {uniqueCompanies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </>
        )}

        {tab === 'companies' && (
          <>
            <select
              aria-label="Filter companies by industry"
              value={companyIndustryFilter}
              onChange={(e) => setCompanyIndustryFilter(e.target.value)}
            >
              <option value="All">All industries</option>
              {uniqueIndustries.map((ind) => (
                <option key={ind} value={ind}>
                  {ind}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter companies by size"
              value={companySizeFilter}
              onChange={(e) => setCompanySizeFilter(e.target.value)}
            >
              <option value="All">All sizes</option>
              {COMPANY_SIZES.map((sz) => (
                <option key={sz} value={sz}>
                  {sz} employees
                </option>
              ))}
            </select>
          </>
        )}

        {(tab === 'pipeline' || tab === 'deals') && (
          <>
            {tab === 'deals' && (
              <select
                aria-label="Filter deals by stage"
                value={dealStageFilter}
                onChange={(e) => setDealStageFilter(e.target.value)}
              >
                <option value="All">All stages</option>
                {DEAL_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="Filter deals by owner"
              value={dealOwnerFilter}
              onChange={(e) => setDealOwnerFilter(e.target.value)}
            >
              <option value="All">All owners</option>
              {uniqueOwners.map((own) => (
                <option key={own} value={own}>
                  {own}
                </option>
              ))}
            </select>
          </>
        )}

        {hasActiveFilters && (
          <button
            type="button"
            className="crm-btn crm-btn-ghost"
            onClick={clearFilters}
          >
            Clear filters
          </button>
        )}
      </div>

      {notice && (
        <div className="crm-notice" role="status" aria-live="polite">
          <span>{notice}</span>
          <div className="crm-notice-actions">
            {undoSnapshot && (
              <button
                type="button"
                className="crm-text-btn"
                onClick={handleUndo}
              >
                Undo
              </button>
            )}
            <button
              type="button"
              className="crm-text-btn"
              onClick={() => {
                setNotice(null);
                setUndoSnapshot(null);
              }}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {tab === 'pipeline' && (
        <KanbanBoard
          deals={filteredDeals}
          onMoveDeal={handleMoveDeal}
          onEditDeal={(deal) => setModal({ type: 'deal', initial: deal })}
          onDeleteDeal={handleDeleteDeal}
          onAddDealInStage={(stage) =>
            setModal({ type: 'deal', initial: { stage } })
          }
        />
      )}

      {tab === 'contacts' && (
        <section className="crm-table-card" aria-label="Contacts directory">
          {filteredContacts.length === 0 ? (
            <p className="crm-empty-state">
              No contacts match your current search or filters.
            </p>
          ) : (
            <div className="crm-table-wrap">
              <table className="crm-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Phone</th>
                    <th>Role</th>
                    <th>Company</th>
                    <th>Status</th>
                    <th>Last Contacted</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredContacts.map((contact) => {
                    const openTasks = (state.tasks[contact.id] ?? []).filter(
                      (t) => !t.done
                    ).length;
                    return (
                      <tr key={contact.id}>
                        <td>
                          <button
                            type="button"
                            className="crm-row-link"
                            onClick={() => setSelectedContactId(contact.id)}
                          >
                            {contact.name}
                          </button>
                          {openTasks > 0 && (
                            <span className="crm-task-pill">
                              {openTasks} task{openTasks > 1 ? 's' : ''}
                            </span>
                          )}
                        </td>
                        <td>{contact.email || '—'}</td>
                        <td>{contact.phone || '—'}</td>
                        <td>{contact.role || '—'}</td>
                        <td>{contact.company || '—'}</td>
                        <td>
                          <span
                            className={`crm-pill status-${contact.status.toLowerCase()}`}
                          >
                            {contact.status}
                          </span>
                        </td>
                        <td>{contact.lastContacted || '—'}</td>
                        <td className="crm-table-actions">
                          <button
                            type="button"
                            className="crm-text-btn"
                            onClick={() => setSelectedContactId(contact.id)}
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            className="crm-text-btn"
                            onClick={() =>
                              setModal({ type: 'contact', initial: contact })
                            }
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="crm-link-danger"
                            onClick={() => handleDeleteContact(contact.id)}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'companies' && (
        <section aria-label="Companies directory">
          {filteredCompanies.length === 0 ? (
            <div className="crm-table-card">
              <p className="crm-empty-state">
                No companies match your current search or filters.
              </p>
            </div>
          ) : (
            <div className="crm-company-grid">
              {filteredCompanies.map((company) => {
                const contactCount = state.contacts.filter(
                  (c) => c.company === company.name
                ).length;
                const companyDeals = state.deals.filter(
                  (d) => d.company === company.name
                );
                const dealTotal = companyDeals.reduce(
                  (sum, d) => sum + (Number(d.value) || 0),
                  0
                );

                return (
                  <article key={company.id} className="crm-company-card">
                    <div className="crm-company-top">
                      <div>
                        <h4>{company.name}</h4>
                        <span className="crm-subtext">{company.industry}</span>
                      </div>
                      <span className="crm-pill crm-pill-neutral">
                        {company.size}
                      </span>
                    </div>

                    <div className="crm-company-body">
                      <p>
                        <strong>Website: </strong>
                        {sanitizeHttpUrl(company.website) ? (
                          <a
                            href={sanitizeHttpUrl(company.website)}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {sanitizeHttpUrl(company.website).replace(/^https?:\/\//, '')}
                          </a>
                        ) : (
                          '—'
                        )}
                      </p>
                      <p className="crm-subtext">
                        {contactCount} contact{contactCount === 1 ? '' : 's'} ·{' '}
                        {companyDeals.length} deal
                        {companyDeals.length === 1 ? '' : 's'} (
                        {formatCurrency(dealTotal)})
                      </p>
                    </div>

                    <div className="crm-company-footer">
                      <button
                        type="button"
                        className="crm-text-btn"
                        onClick={() =>
                          setModal({ type: 'company', initial: company })
                        }
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="crm-link-danger"
                        onClick={() => handleDeleteCompany(company.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === 'deals' && (
        <section className="crm-table-card" aria-label="Deals list">
          {filteredDeals.length === 0 ? (
            <p className="crm-empty-state">
              No deals match your current search or filters.
            </p>
          ) : (
            <div className="crm-table-wrap">
              <table className="crm-table">
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Company</th>
                    <th>Value</th>
                    <th>Stage</th>
                    <th>Probability</th>
                    <th>Expected Close</th>
                    <th>Owner</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDeals.map((deal) => (
                    <tr key={deal.id}>
                      <td>
                        <strong>{deal.title}</strong>
                      </td>
                      <td>{deal.company || '—'}</td>
                      <td>{formatCurrency(deal.value)}</td>
                      <td>
                        <select
                          aria-label={`Stage for ${deal.title}`}
                          value={deal.stage}
                          onChange={(e) =>
                            handleMoveDeal(deal.id, e.target.value)
                          }
                        >
                          {DEAL_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>{deal.probability}%</td>
                      <td>{deal.expectedCloseDate || '—'}</td>
                      <td>{deal.owner || '—'}</td>
                      <td className="crm-table-actions">
                        <button
                          type="button"
                          className="crm-text-btn"
                          onClick={() =>
                            setModal({ type: 'deal', initial: deal })
                          }
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="crm-link-danger"
                          onClick={() => handleDeleteDeal(deal.id)}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <ContactDrawer
        contact={selectedContact}
        company={
          selectedContact
            ? state.companies.find((c) => c.name === selectedContact.company) ??
              null
            : null
        }
        deals={
          selectedContact
            ? state.deals.filter((d) => d.company === selectedContact.company)
            : []
        }
        activities={
          selectedContact ? state.activities[selectedContact.id] ?? [] : []
        }
        tasks={selectedContact ? state.tasks[selectedContact.id] ?? [] : []}
        onClose={() => setSelectedContactId(null)}
        onEditContact={(c) => setModal({ type: 'contact', initial: c })}
        onDeleteContact={handleDeleteContact}
        onStatusChange={handleContactStatusChange}
        onMarkContactedToday={handleMarkContactedToday}
        onAddActivity={handleAddActivity}
        onDeleteActivity={handleDeleteActivity}
        onAddTask={handleAddTask}
        onToggleTask={handleToggleTask}
        onDeleteTask={handleDeleteTask}
      />

      <EntityModal
        key={modal ? `${modal.type}-${modal.initial?.id ?? modal.initial?.stage ?? 'new'}` : 'closed'}
        modal={modal}
        companies={state.companies}
        onClose={() => setModal(null)}
        onSave={handleSaveEntity}
      />
    </div>
  );
}
