import React, { useEffect, useMemo, useState } from 'react';
import {
  ATTENDANCE_STATUSES,
  DEPARTMENTS,
  EMPLOYEE_STATUSES,
  LEAVE_TYPES,
  computeHrMetrics,
  createHrRecordId,
  createInitialHrState,
  filterEmployees,
} from './hrData.mjs';

const HR_STORAGE_KEY = 'vardaan_hr_state_v1';

function loadHrState() {
  try {
    const raw = window.localStorage.getItem(HR_STORAGE_KEY);
    if (!raw) return createInitialHrState();
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.employees) ||
      !Array.isArray(parsed.leaveRequests) ||
      !Array.isArray(parsed.attendance)
    ) {
      return createInitialHrState();
    }
    return {
      employees: parsed.employees.filter((e) => e && typeof e === 'object'),
      leaveRequests: parsed.leaveRequests.filter((l) => l && typeof l === 'object'),
      attendance: parsed.attendance.filter((a) => a && typeof a === 'object'),
    };
  } catch {
    return createInitialHrState();
  }
}

export function HrApp() {
  const [state, setState] = useState(() => loadHrState());
  const [tab, setTab] = useState('directory');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [modal, setModal] = useState(null); // { type: 'employee' | 'leave' | 'attendance', initial?: object }
  const [notice, setNotice] = useState(null);
  const [undoSnapshot, setUndoSnapshot] = useState(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(HR_STORAGE_KEY, JSON.stringify(state));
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

  const metrics = useMemo(() => computeHrMetrics(state), [state]);

  const filteredEmployees = useMemo(
    () =>
      filterEmployees(state.employees, {
        query: search,
        department: deptFilter,
        status: statusFilter,
      }),
    [state.employees, search, deptFilter, statusFilter]
  );

  function handleSaveEmployee(id, form) {
    const record = {
      id: id || createHrRecordId(),
      name: form.name.trim(),
      email: form.email.trim(),
      role: form.role.trim(),
      department: form.department,
      status: form.status,
      joinDate: form.joinDate,
    };
    setState((prev) => ({
      ...prev,
      employees: id
        ? prev.employees.map((e) => (e.id === id ? record : e))
        : [record, ...prev.employees],
    }));
    setNotice(id ? `Updated ${record.name}.` : `Added ${record.name}.`);
    setModal(null);
  }

  function handleDeleteEmployee(empId) {
    setUndoSnapshot(state);
    setState((prev) => ({
      ...prev,
      employees: prev.employees.filter((e) => e.id !== empId),
    }));
    setNotice('Employee removed.');
  }

  function handleSaveLeave(form) {
    const record = {
      id: createHrRecordId(),
      employeeName: form.employeeName.trim(),
      type: form.type,
      startDate: form.startDate,
      endDate: form.endDate,
      reason: form.reason.trim(),
      status: 'Pending',
    };
    setState((prev) => ({
      ...prev,
      leaveRequests: [record, ...prev.leaveRequests],
    }));
    setNotice(`Submitted leave request for ${record.employeeName}.`);
    setModal(null);
  }

  function handleLeaveDecision(leaveId, status) {
    setState((prev) => ({
      ...prev,
      leaveRequests: prev.leaveRequests.map((l) =>
        l.id === leaveId ? { ...l, status } : l
      ),
    }));
    setNotice(`Leave request marked ${status}.`);
  }

  function handleSaveAttendance(form) {
    const record = {
      id: createHrRecordId(),
      employeeName: form.employeeName.trim(),
      date: form.date,
      checkIn: form.checkIn,
      checkOut: form.checkOut,
      status: form.status,
    };
    setState((prev) => ({
      ...prev,
      attendance: [record, ...prev.attendance],
    }));
    setNotice(`Logged attendance for ${record.employeeName}.`);
    setModal(null);
  }

  function handleResetDemo() {
    setUndoSnapshot(state);
    setState(createInitialHrState());
    setNotice('Restored sample HR data.');
  }

  function handleUndo() {
    if (!undoSnapshot) return;
    setState(undoSnapshot);
    setUndoSnapshot(null);
    setNotice('Previous HR state restored.');
  }

  return (
    <div className="crm-workspace">
      <section className="crm-kpi-grid" aria-label="HR summary">
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">TEAM SIZE</span>
          <strong className="crm-kpi-value">{metrics.totalEmployees}</strong>
          <span className="crm-kpi-sub">{metrics.activeEmployees} active</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">PRESENT TODAY</span>
          <strong className="crm-kpi-value">{metrics.presentToday}</strong>
          <span className="crm-kpi-sub">On-site & remote</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">PENDING LEAVES</span>
          <strong className="crm-kpi-value">{metrics.pendingLeaves}</strong>
          <span className="crm-kpi-sub">Awaiting approval</span>
        </article>
        <article className="crm-kpi-card">
          <span className="crm-kpi-label">DEPARTMENTS</span>
          <strong className="crm-kpi-value">
            {new Set(state.employees.map((e) => e.department)).size}
          </strong>
          <span className="crm-kpi-sub">Active functions</span>
        </article>
      </section>

      <div className="crm-toolbar">
        <div className="crm-tabs" role="tablist" aria-label="HR views">
          {[
            { id: 'directory', label: `Directory (${state.employees.length})` },
            { id: 'leaves', label: `Leave Requests (${state.leaveRequests.length})` },
            { id: 'attendance', label: `Attendance (${state.attendance.length})` },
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
              setModal({
                type:
                  tab === 'leaves'
                    ? 'leave'
                    : tab === 'attendance'
                    ? 'attendance'
                    : 'employee',
              })
            }
          >
            +{' '}
            {tab === 'leaves'
              ? 'Request Leave'
              : tab === 'attendance'
              ? 'Log Attendance'
              : 'New Employee'}
          </button>
        </div>
      </div>

      {tab === 'directory' && (
        <div className="crm-filters" role="search">
          <input
            type="search"
            className="crm-search-input"
            placeholder="Search employees..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Filter by department"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
          >
            <option value="All">All departments</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="All">All statuses</option>
            {EMPLOYEE_STATUSES.map((s) => (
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

      {tab === 'directory' && (
        <section className="crm-table-card" aria-label="Employee directory">
          {filteredEmployees.length === 0 ? (
            <p className="crm-empty-state">No employees match your filters.</p>
          ) : (
            <div className="crm-table-wrap">
              <table className="crm-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Department</th>
                    <th>Status</th>
                    <th>Joined</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEmployees.map((emp) => (
                    <tr key={emp.id}>
                      <td>
                        <strong>{emp.name}</strong>
                      </td>
                      <td>{emp.email || '—'}</td>
                      <td>{emp.role || '—'}</td>
                      <td>{emp.department}</td>
                      <td>
                        <span
                          className={`crm-pill ${
                            emp.status === 'Active'
                              ? 'status-active'
                              : emp.status === 'On Leave'
                              ? 'status-prospect'
                              : 'crm-pill-neutral'
                          }`}
                        >
                          {emp.status}
                        </span>
                      </td>
                      <td>{emp.joinDate || '—'}</td>
                      <td className="crm-table-actions">
                        <button
                          type="button"
                          className="crm-text-btn"
                          onClick={() =>
                            setModal({ type: 'employee', initial: emp })
                          }
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="crm-link-danger"
                          onClick={() => handleDeleteEmployee(emp.id)}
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

      {tab === 'leaves' && (
        <section className="crm-table-card" aria-label="Leave requests">
          {state.leaveRequests.length === 0 ? (
            <p className="crm-empty-state">No leave requests yet.</p>
          ) : (
            <div className="crm-table-wrap">
              <table className="crm-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Type</th>
                    <th>Dates</th>
                    <th>Reason</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {state.leaveRequests.map((lv) => (
                    <tr key={lv.id}>
                      <td>
                        <strong>{lv.employeeName}</strong>
                      </td>
                      <td>{lv.type}</td>
                      <td>
                        {lv.startDate} → {lv.endDate}
                      </td>
                      <td>{lv.reason || '—'}</td>
                      <td>
                        <span
                          className={`crm-pill ${
                            lv.status === 'Approved'
                              ? 'status-active'
                              : lv.status === 'Rejected'
                              ? 'status-inactive'
                              : 'status-prospect'
                          }`}
                        >
                          {lv.status}
                        </span>
                      </td>
                      <td className="crm-table-actions">
                        {lv.status === 'Pending' && (
                          <>
                            <button
                              type="button"
                              className="crm-text-btn"
                              onClick={() =>
                                handleLeaveDecision(lv.id, 'Approved')
                              }
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="crm-link-danger"
                              onClick={() =>
                                handleLeaveDecision(lv.id, 'Rejected')
                              }
                            >
                              Reject
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'attendance' && (
        <section className="crm-table-card" aria-label="Attendance log">
          {state.attendance.length === 0 ? (
            <p className="crm-empty-state">No attendance records yet.</p>
          ) : (
            <div className="crm-table-wrap">
              <table className="crm-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Date</th>
                    <th>Check In</th>
                    <th>Check Out</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {state.attendance.map((att) => (
                    <tr key={att.id}>
                      <td>
                        <strong>{att.employeeName}</strong>
                      </td>
                      <td>{att.date}</td>
                      <td>{att.checkIn || '—'}</td>
                      <td>{att.checkOut || '—'}</td>
                      <td>
                        <span
                          className={`crm-pill ${
                            att.status === 'Present' || att.status === 'Remote'
                              ? 'status-active'
                              : 'status-inactive'
                          }`}
                        >
                          {att.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {modal && (
        <HrModal
          key={`${modal.type}-${modal.initial?.id ?? 'new'}`}
          modal={modal}
          employees={state.employees}
          onClose={() => setModal(null)}
          onSaveEmployee={handleSaveEmployee}
          onSaveLeave={handleSaveLeave}
          onSaveAttendance={handleSaveAttendance}
        />
      )}
    </div>
  );
}

function HrModal({
  modal,
  employees,
  onClose,
  onSaveEmployee,
  onSaveLeave,
  onSaveAttendance,
}) {
  const { type, initial } = modal;
  const today = new Date().toISOString().slice(0, 10);

  const [form, setForm] = useState(() => {
    if (type === 'employee') {
      return {
        name: initial?.name ?? '',
        email: initial?.email ?? '',
        role: initial?.role ?? '',
        department: initial?.department ?? DEPARTMENTS[0],
        status: initial?.status ?? 'Active',
        joinDate: initial?.joinDate ?? today,
      };
    }
    if (type === 'leave') {
      return {
        employeeName: employees[0]?.name ?? '',
        type: LEAVE_TYPES[0],
        startDate: today,
        endDate: today,
        reason: '',
      };
    }
    return {
      employeeName: employees[0]?.name ?? '',
      date: today,
      checkIn: '09:00',
      checkOut: '18:00',
      status: ATTENDANCE_STATUSES[0],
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
    if (type === 'employee') {
      onSaveEmployee(initial?.id ?? null, form);
    } else if (type === 'leave') {
      onSaveLeave(form);
    } else {
      onSaveAttendance(form);
    }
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
            {type === 'employee'
              ? initial?.id
                ? 'Edit Employee'
                : 'New Employee'
              : type === 'leave'
              ? 'Request Leave'
              : 'Log Attendance'}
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
          {type === 'employee' && (
            <>
              <label>
                <span>Name *</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>
              <div className="crm-form-2col">
                <label>
                  <span>Email</span>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) =>
                      setForm({ ...form, email: e.target.value })
                    }
                  />
                </label>
                <label>
                  <span>Role</span>
                  <input
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                  />
                </label>
              </div>
              <div className="crm-form-2col">
                <label>
                  <span>Department</span>
                  <select
                    value={form.department}
                    onChange={(e) =>
                      setForm({ ...form, department: e.target.value })
                    }
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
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
                    {EMPLOYEE_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                <span>Join Date</span>
                <input
                  type="date"
                  value={form.joinDate}
                  onChange={(e) =>
                    setForm({ ...form, joinDate: e.target.value })
                  }
                />
              </label>
            </>
          )}

          {type === 'leave' && (
            <>
              <label>
                <span>Employee *</span>
                <input
                  list="hr-employee-list"
                  required
                  value={form.employeeName}
                  onChange={(e) =>
                    setForm({ ...form, employeeName: e.target.value })
                  }
                />
              </label>
              <label>
                <span>Leave Type</span>
                <select
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                >
                  {LEAVE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <div className="crm-form-2col">
                <label>
                  <span>Start Date</span>
                  <input
                    type="date"
                    required
                    value={form.startDate}
                    onChange={(e) =>
                      setForm({ ...form, startDate: e.target.value })
                    }
                  />
                </label>
                <label>
                  <span>End Date</span>
                  <input
                    type="date"
                    required
                    value={form.endDate}
                    onChange={(e) =>
                      setForm({ ...form, endDate: e.target.value })
                    }
                  />
                </label>
              </div>
              <label>
                <span>Reason</span>
                <input
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                />
              </label>
            </>
          )}

          {type === 'attendance' && (
            <>
              <label>
                <span>Employee *</span>
                <input
                  list="hr-employee-list"
                  required
                  value={form.employeeName}
                  onChange={(e) =>
                    setForm({ ...form, employeeName: e.target.value })
                  }
                />
              </label>
              <div className="crm-form-2col">
                <label>
                  <span>Date</span>
                  <input
                    type="date"
                    required
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                  />
                </label>
                <label>
                  <span>Status</span>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value })
                    }
                  >
                    {ATTENDANCE_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="crm-form-2col">
                <label>
                  <span>Check In</span>
                  <input
                    type="time"
                    value={form.checkIn}
                    onChange={(e) =>
                      setForm({ ...form, checkIn: e.target.value })
                    }
                  />
                </label>
                <label>
                  <span>Check Out</span>
                  <input
                    type="time"
                    value={form.checkOut}
                    onChange={(e) =>
                      setForm({ ...form, checkOut: e.target.value })
                    }
                  />
                </label>
              </div>
            </>
          )}

          <datalist id="hr-employee-list">
            {employees.map((emp) => (
              <option key={emp.id} value={emp.name} />
            ))}
          </datalist>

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
