import React, { useEffect, useState } from 'react';
import {
  ACTIVITY_TYPES,
  CONTACT_STATUSES,
  formatCurrency,
} from './crmData.mjs';

export function ContactDrawer({
  contact,
  company,
  deals,
  activities,
  tasks,
  onClose,
  onEditContact,
  onDeleteContact,
  onStatusChange,
  onMarkContactedToday,
  onAddActivity,
  onDeleteActivity,
  onAddTask,
  onToggleTask,
  onDeleteTask,
}) {
  const [activityType, setActivityType] = useState('Call');
  const [activityNote, setActivityNote] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDueDate, setTaskDueDate] = useState(
    new Date().toISOString().slice(0, 10)
  );

  useEffect(() => {
    if (!contact) return undefined;
    function onKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [contact, onClose]);

  if (!contact) return null;

  const today = new Date().toISOString().slice(0, 10);

  function handleActivitySubmit(event) {
    event.preventDefault();
    const note = activityNote.trim();
    if (!note) return;
    onAddActivity(contact.id, { type: activityType, note });
    setActivityNote('');
  }

  function handleTaskSubmit(event) {
    event.preventDefault();
    const title = taskTitle.trim();
    if (!title) return;
    onAddTask(contact.id, { title, dueDate: taskDueDate });
    setTaskTitle('');
  }

  return (
    <div
      className="crm-drawer-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="crm-drawer"
        aria-label={`Contact details for ${contact.name}`}
      >
        <div className="crm-drawer-header">
          <div>
            <span className="crm-eyebrow">CONTACT DETAIL</span>
            <h3>{contact.name}</h3>
            <p className="crm-muted">
              {[contact.role, contact.company].filter(Boolean).join(' · ') ||
                'Independent contact'}
            </p>
          </div>
          <button
            type="button"
            className="crm-icon-btn"
            aria-label="Close contact drawer"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="crm-drawer-actions">
          <label className="crm-inline-field">
            <span>Status</span>
            <select
              value={contact.status}
              onChange={(e) => onStatusChange(contact.id, e.target.value)}
            >
              {CONTACT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="crm-btn crm-btn-secondary"
            onClick={() => onMarkContactedToday(contact.id)}
          >
            Mark contacted today
          </button>
          <button
            type="button"
            className="crm-btn crm-btn-secondary"
            onClick={() => onEditContact(contact)}
          >
            Edit
          </button>
          <button
            type="button"
            className="crm-btn crm-btn-danger"
            onClick={() => onDeleteContact(contact.id)}
          >
            Delete
          </button>
        </div>

        <section className="crm-drawer-section">
          <h4>Contact Info</h4>
          <dl className="crm-detail-grid">
            <div>
              <dt>Email</dt>
              <dd>
                {contact.email ? (
                  <a href={`mailto:${contact.email}`}>{contact.email}</a>
                ) : (
                  '—'
                )}
              </dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd>
                {contact.phone ? (
                  <a href={`tel:${contact.phone}`}>{contact.phone}</a>
                ) : (
                  '—'
                )}
              </dd>
            </div>
            <div>
              <dt>Company</dt>
              <dd>
                {contact.company || '—'}
                {company && (
                  <span className="crm-subtext">
                    {' '}
                    ({company.industry} · {company.size})
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt>Last Contacted</dt>
              <dd>{contact.lastContacted || '—'}</dd>
            </div>
          </dl>
        </section>

        {deals.length > 0 && (
          <section className="crm-drawer-section">
            <h4>Related Deals ({deals.length})</h4>
            <ul className="crm-mini-list">
              {deals.map((deal) => (
                <li key={deal.id} className="crm-mini-card">
                  <div>
                    <strong>{deal.title}</strong>
                    <span className="crm-subtext">
                      {deal.stage} · {deal.probability}% · Close{' '}
                      {deal.expectedCloseDate || 'TBD'}
                    </span>
                  </div>
                  <span className="crm-deal-value">
                    {formatCurrency(deal.value)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="crm-drawer-section">
          <h4>Next-Action Tasks ({tasks.filter((t) => !t.done).length} open)</h4>
          <form className="crm-drawer-form" onSubmit={handleTaskSubmit}>
            <input
              type="text"
              placeholder="Add next action (e.g. Send proposal)"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              required
            />
            <div className="crm-drawer-form-row">
              <input
                type="date"
                aria-label="Task due date"
                value={taskDueDate}
                onChange={(e) => setTaskDueDate(e.target.value)}
              />
              <button type="submit" className="crm-btn crm-btn-primary">
                Add task
              </button>
            </div>
          </form>

          {tasks.length === 0 ? (
            <p className="crm-empty-inline">No tasks yet.</p>
          ) : (
            <ul className="crm-task-list">
              {tasks.map((task) => {
                const isOverdue = !task.done && task.dueDate && task.dueDate < today;
                return (
                  <li
                    key={task.id}
                    className={`crm-task-item ${task.done ? 'is-done' : ''}`}
                  >
                    <label className="crm-task-check">
                      <input
                        type="checkbox"
                        checked={task.done}
                        onChange={() => onToggleTask(contact.id, task.id)}
                      />
                      <span>{task.title}</span>
                    </label>
                    <div className="crm-task-meta">
                      {task.dueDate && (
                        <span
                          className={`crm-due-badge ${
                            isOverdue ? 'is-overdue' : ''
                          }`}
                        >
                          {isOverdue ? 'Overdue · ' : ''}
                          {task.dueDate}
                        </span>
                      )}
                      <button
                        type="button"
                        className="crm-link-danger"
                        aria-label={`Delete task ${task.title}`}
                        onClick={() => onDeleteTask(contact.id, task.id)}
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="crm-drawer-section">
          <h4>Activity Log ({activities.length})</h4>
          <form className="crm-drawer-form" onSubmit={handleActivitySubmit}>
            <div className="crm-drawer-form-row">
              <select
                aria-label="Activity type"
                value={activityType}
                onChange={(e) => setActivityType(e.target.value)}
              >
                {ACTIVITY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <button type="submit" className="crm-btn crm-btn-primary">
                Log activity
              </button>
            </div>
            <textarea
              rows={2}
              placeholder="Summary of call, email, meeting, or note..."
              value={activityNote}
              onChange={(e) => setActivityNote(e.target.value)}
              required
            />
          </form>

          {activities.length === 0 ? (
            <p className="crm-empty-inline">No logged activities yet.</p>
          ) : (
            <ul className="crm-activity-list">
              {activities.map((act) => (
                <li key={act.id} className="crm-activity-item">
                  <div className="crm-activity-top">
                    <span className="crm-pill crm-pill-neutral">{act.type}</span>
                    <span className="crm-subtext">
                      {act.date.replace('T', ' ')}
                    </span>
                    <button
                      type="button"
                      className="crm-link-danger"
                      aria-label="Delete activity"
                      onClick={() => onDeleteActivity(contact.id, act.id)}
                    >
                      Remove
                    </button>
                  </div>
                  <p>{act.note}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </aside>
    </div>
  );
}
