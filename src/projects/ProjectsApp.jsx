import React, { useEffect, useMemo, useState } from 'react';
import { formatCurrency } from '../crm/crmData.mjs';
import {
  PROJECT_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  computeProjectsMetrics,
  createInitialProjectsState,
  createProjectsId,
  filterProjectTasks,
} from './projectsData.mjs';

const PROJECTS_STORAGE_KEY = 'vardaan_projects_state_v1';

function loadProjectsState() {
  try {
    const raw = window.localStorage.getItem(PROJECTS_STORAGE_KEY);
    if (!raw) return createInitialProjectsState();
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.projects) ||
      !Array.isArray(parsed.tasks)
    ) {
      return createInitialProjectsState();
    }
    return {
      projects: parsed.projects.filter((p) => p && typeof p === 'object'),
      tasks: parsed.tasks.filter((t) => t && typeof t === 'object'),
    };
  } catch {
    return createInitialProjectsState();
  }
}

export function ProjectsApp() {
  const [state, setState] = useState(() => loadProjectsState());
  const [tab, setTab] = useState('tasks');
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState(null);
  const [undoSnapshot, setUndoSnapshot] = useState(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage errors
    }
  }, [state]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => {
      setNotice(null);
      setUndoSnapshot(null);
    }, 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const metrics = useMemo(() => computeProjectsMetrics(state), [state]);

  const filteredTasks = useMemo(
    () =>
      filterProjectTasks(state.tasks, {
        query: search,
        projectName: projectFilter,
        status: statusFilter,
      }),
    [state.tasks, search, projectFilter, statusFilter]
  );

  function handleSaveProject(id, form) {
    const record = {
      id: id || createProjectsId(),
      name: form.name.trim(),
      client: form.client.trim(),
      status: form.status,
      dueDate: form.dueDate,
      lead: form.lead.trim(),
      budget: Math.max(0, Number(form.budget) || 0),
    };
    setState((prev) => {
      const existing = id ? prev.projects.find((p) => p.id === id) : null;
      const oldName = existing?.name;
      const renamed = Boolean(oldName && oldName !== record.name);
      return {
        ...prev,
        projects: id
          ? prev.projects.map((p) => (p.id === id ? record : p))
          : [record, ...prev.projects],
        tasks: renamed
          ? prev.tasks.map((t) =>
              t.projectName === oldName ? { ...t, projectName: record.name } : t
            )
          : prev.tasks,
      };
    });
    setNotice(id ? `Updated project ${record.name}.` : `Added project ${record.name}.`);
    setModal(null);
  }

  function handleDeleteProject(projectId) {
    setUndoSnapshot(state);
    setState((prev) => ({
      ...prev,
      projects: prev.projects.filter((p) => p.id !== projectId),
    }));
    setNotice('Project deleted.');
  }

  function handleSaveTask(id, form) {
    const record = {
      id: id || createProjectsId(),
      title: form.title.trim(),
      projectName: form.projectName.trim(),
      assignee: form.assignee.trim(),
      priority: form.priority,
      status: form.status,
      dueDate: form.dueDate,
    };
    setState((prev) => ({
      ...prev,
      tasks: id
        ? prev.tasks.map((t) => (t.id === id ? record : t))
        : [record, ...prev.tasks],
    }));
    setNotice(id ? `Updated task ${record.title}.` : `Added task ${record.title}.`);
    setModal(null);
  }

  function handleTaskStatusChange(taskId, status) {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, status } : t)),
    }));
  }

  function handleDeleteTask(taskId) {
    setUndoSnapshot(state);
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== taskId),
    }));
    setNotice('Task deleted.');
  }

  function handleResetDemo() {
    setUndoSnapshot(state);
    setState(createInitialProjectsState());
    setNotice('Restored sample Projects data.');
  }

  function handleUndo() {
    if (!undoSnapshot) return;
    setState(undoSnapshot);
    setUndoSnapshot(null);
    setNotice('Previous Projects state restored.');
  }

  return (
    <div className="crm-workspace">
      <section className="crm-kpi-grid" aria-label="Projects summary">
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">PROJECTS</span>
          <strong className="crm-kpi-value">{metrics.totalProjects}</strong>
          <span className="crm-kpi-sub">{metrics.activeProjects} active</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">OPEN TASKS</span>
          <strong className="crm-kpi-value">{metrics.openTasks}</strong>
          <span className="crm-kpi-sub">In progress or queued</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">COMPLETED TASKS</span>
          <strong className="crm-kpi-value">{metrics.doneTasks}</strong>
          <span className="crm-kpi-sub">Delivered</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">TOTAL BUDGET</span>
          <strong className="crm-kpi-value">
            {formatCurrency(
              state.projects.reduce((sum, p) => sum + (Number(p.budget) || 0), 0)
            )}
          </strong>
          <span className="crm-kpi-sub">Across all projects</span>
        </article>
      </section>

      <div className="crm-toolbar">
        <div className="crm-tabs" role="tablist" aria-label="Projects views">
          {[
            { id: 'tasks', label: `Tasks (${state.tasks.length})` },
            { id: 'projects', label: `Projects (${state.projects.length})` },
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
              setModal({ type: tab === 'projects' ? 'project' : 'task' })
            }
          >
            + {tab === 'projects' ? 'New Project' : 'New Task'}
          </button>
        </div>
      </div>

      {tab === 'tasks' && (
        <div className="crm-filters" role="search">
          <input
            type="search"
            className="crm-search-input"
            placeholder="Search tasks or assignees..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Filter by project"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
          >
            <option value="All">All projects</option>
            {state.projects.map((p) => (
              <option key={p.id} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by task status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="All">All statuses</option>
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      )}

      {notice && (
        <div className="crm-notice" role="status" aria-live="polite">
          <span>{notice}</span>
          <div className="crm-notice-actions">
            {undoSnapshot && (
              <button type="button" className="crm-text-btn" onClick={handleUndo}>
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

      {tab === 'tasks' && (
        <section className="crm-table-card" aria-label="Project tasks">
          {filteredTasks.length === 0 ? (
            <p className="crm-empty-state">No tasks match your filters.</p>
          ) : (
            <div className="crm-table-wrap">
              <table className="crm-table">
                <thead>
                  <tr>
                    <th>Task</th>
                    <th>Project</th>
                    <th>Assignee</th>
                    <th>Priority</th>
                    <th>Status</th>
                    <th>Due Date</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTasks.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <strong>{t.title}</strong>
                      </td>
                      <td>{t.projectName || '—'}</td>
                      <td>{t.assignee || '—'}</td>
                      <td>
                        <span
                          className={`crm-pill ${
                            t.priority === 'High'
                              ? 'status-inactive'
                              : t.priority === 'Medium'
                              ? 'status-prospect'
                              : 'crm-pill-neutral'
                          }`}
                        >
                          {t.priority}
                        </span>
                      </td>
                      <td>
                        <select
                          aria-label={`Status for ${t.title}`}
                          value={t.status}
                          onChange={(e) =>
                            handleTaskStatusChange(t.id, e.target.value)
                          }
                        >
                          {TASK_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>{t.dueDate || '—'}</td>
                      <td className="crm-table-actions">
                        <button
                          type="button"
                          className="crm-text-btn"
                          onClick={() => setModal({ type: 'task', initial: t })}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="crm-link-danger"
                          onClick={() => handleDeleteTask(t.id)}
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

      {tab === 'projects' && (
        <section className="crm-company-grid" aria-label="Projects directory">
          {state.projects.map((p) => (
            <article key={p.id} className="crm-company-card">
              <div className="crm-company-top">
                <div>
                  <h4>{p.name}</h4>
                  <span className="crm-subtext">{p.client || 'Internal'}</span>
                </div>
                <span
                  className={`crm-pill ${
                    p.status === 'Active'
                      ? 'status-active'
                      : p.status === 'Completed'
                      ? 'status-customer'
                      : 'status-prospect'
                  }`}
                >
                  {p.status}
                </span>
              </div>
              <div className="crm-company-body">
                <p>
                  <strong>Lead: </strong>
                  {p.lead || 'Unassigned'}
                </p>
                <p>
                  <strong>Budget: </strong>
                  {formatCurrency(p.budget)} · Due {p.dueDate || 'TBD'}
                </p>
              </div>
              <div className="crm-company-footer">
                <button
                  type="button"
                  className="crm-text-btn"
                  onClick={() => setModal({ type: 'project', initial: p })}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="crm-link-danger"
                  onClick={() => handleDeleteProject(p.id)}
                >
                  Delete
                </button>
              </div>
            </article>
          ))}
        </section>
      )}

      {modal && (
        <ProjectsModal
          key={`${modal.type}-${modal.initial?.id ?? 'new'}`}
          modal={modal}
          projects={state.projects}
          onClose={() => setModal(null)}
          onSaveProject={handleSaveProject}
          onSaveTask={handleSaveTask}
        />
      )}
    </div>
  );
}

function ProjectsModal({
  modal,
  projects,
  onClose,
  onSaveProject,
  onSaveTask,
}) {
  const { type, initial } = modal;
  const today = new Date().toISOString().slice(0, 10);

  const [form, setForm] = useState(() => {
    if (type === 'project') {
      return {
        name: initial?.name ?? '',
        client: initial?.client ?? '',
        status: initial?.status ?? 'Active',
        dueDate: initial?.dueDate ?? today,
        lead: initial?.lead ?? '',
        budget: initial?.budget ?? 15000,
      };
    }
    return {
      title: initial?.title ?? '',
      projectName: initial?.projectName ?? projects[0]?.name ?? '',
      assignee: initial?.assignee ?? '',
      priority: initial?.priority ?? 'Medium',
      status: initial?.status ?? 'Todo',
      dueDate: initial?.dueDate ?? today,
    };
  });

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  function handleSubmit(e) {
    e.preventDefault();
    if (type === 'project') onSaveProject(initial?.id ?? null, form);
    else onSaveTask(initial?.id ?? null, form);
  }

  return (
    <div
      className="crm-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="crm-modal" role="dialog" aria-modal="true">
        <div className="crm-modal-header">
          <h3>
            {type === 'project'
              ? initial?.id
                ? 'Edit Project'
                : 'New Project'
              : initial?.id
              ? 'Edit Task'
              : 'New Task'}
          </h3>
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
          {type === 'project' ? (
            <>
              <label>
                <span>Project Name *</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>
              <div className="crm-form-2col">
                <label>
                  <span>Client</span>
                  <input
                    value={form.client}
                    onChange={(e) =>
                      setForm({ ...form, client: e.target.value })
                    }
                  />
                </label>
                <label>
                  <span>Lead</span>
                  <input
                    value={form.lead}
                    onChange={(e) => setForm({ ...form, lead: e.target.value })}
                  />
                </label>
              </div>
              <div className="crm-form-2col">
                <label>
                  <span>Status</span>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value })
                    }
                  >
                    {PROJECT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Budget (USD)</span>
                  <input
                    type="number"
                    min="0"
                    value={form.budget}
                    onChange={(e) =>
                      setForm({ ...form, budget: e.target.value })
                    }
                  />
                </label>
              </div>
              <label>
                <span>Due Date</span>
                <input
                  type="date"
                  value={form.dueDate}
                  onChange={(e) =>
                    setForm({ ...form, dueDate: e.target.value })
                  }
                />
              </label>
            </>
          ) : (
            <>
              <label>
                <span>Task Title *</span>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </label>
              <div className="crm-form-2col">
                <label>
                  <span>Project</span>
                  <input
                    list="prj-name-list"
                    value={form.projectName}
                    onChange={(e) =>
                      setForm({ ...form, projectName: e.target.value })
                    }
                  />
                </label>
                <label>
                  <span>Assignee</span>
                  <input
                    value={form.assignee}
                    onChange={(e) =>
                      setForm({ ...form, assignee: e.target.value })
                    }
                  />
                </label>
              </div>
              <div className="crm-form-2col">
                <label>
                  <span>Priority</span>
                  <select
                    value={form.priority}
                    onChange={(e) =>
                      setForm({ ...form, priority: e.target.value })
                    }
                  >
                    {TASK_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Status</span>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value })
                    }
                  >
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                <span>Due Date</span>
                <input
                  type="date"
                  value={form.dueDate}
                  onChange={(e) =>
                    setForm({ ...form, dueDate: e.target.value })
                  }
                />
              </label>
              <datalist id="prj-name-list">
                {projects.map((p) => (
                  <option key={p.id} value={p.name} />
                ))}
              </datalist>
            </>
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
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
