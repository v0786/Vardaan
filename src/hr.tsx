import { useState } from 'react';
import type { Organization } from './api.ts';
import {
  BranchSelect, ModuleCreate, ModuleList, ModuleNav, RelatedSelect, RowAction,
  branchName, formValue, instant, readableDate,
} from './module-workspace.tsx';

type Employee = { id: string; name: string; number: string; branchId: string };
type Attendance = { id: string; employeeId: string; employeeName?: string; startedAt: string; endedAt?: string | null };
type Leave = { id: string; employeeId: string; employeeName?: string; startsOn: string; endsOn: string; status: string };

const tabs = [
  { id: 'employees', label: 'Directory' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'leave', label: 'Leave' },
] as const;

export function HrWorkspace({ organization }: { organization: Organization }) {
  const [tab, setTab] = useState<(typeof tabs)[number]['id']>('employees');
  const [version, setVersion] = useState(0);
  const base = `/organizations/${organization.id}/hr`;
  const path = `${base}/${tab}`;
  const branches = organization.branches;
  const reload = () => setVersion((current) => current + 1);
  const employeePicker = <RelatedSelect<Employee> path={`${base}/employees`} label="Employee" name="employeeId"
    display={({ name, number }) => `${name} (${number})`} required />;

  return <>
    <ModuleNav current={tab} items={tabs} onSelect={setTab} />
    <div className="content-grid module-layout" key={tab}>
      {tab === 'employees' && <>
        <ModuleList<Employee> title="Employee directory" path={path} branches={branches} version={version} exportAllowed columns={[
          { key: 'name', label: 'Employee', render: ({ name }) => <strong>{name}</strong> },
          { key: 'number', label: 'Employee number', render: ({ number }) => number },
          { key: 'branch', label: 'Branch', render: ({ branchId }) => branchName(branches, branchId) },
        ]} />
        <ModuleCreate title="Add employee" path={path} onSaved={reload} buildBody={(data) => ({
          name: formValue(data, 'name'), number: formValue(data, 'number'), branchId: formValue(data, 'branchId'),
        })}>
          <label>Employee name<input name="name" maxLength={120} required /></label>
          <label>Employee number<input name="number" maxLength={40} required /></label>
          <BranchSelect branches={branches} />
        </ModuleCreate>
      </>}
      {tab === 'attendance' && <>
        <ModuleList<Attendance> title="Attendance records" path={path} branches={branches} version={version} exportAllowed columns={[
          { key: 'employee', label: 'Employee', render: ({ employeeName, employeeId }) => employeeName ?? employeeId },
          { key: 'start', label: 'Clock-in', render: ({ startedAt }) => readableDate(startedAt) },
          { key: 'end', label: 'Clock-out', render: ({ endedAt }) => readableDate(endedAt) },
        ]} />
        <ModuleCreate title="Record attendance" path={path} onSaved={reload} buildBody={(data) => ({
          employeeId: formValue(data, 'employeeId'), startedAt: instant(formValue(data, 'startedAt')),
          endedAt: instant(formValue(data, 'endedAt')),
        })}>
          {employeePicker}
          <label>Clock-in<input name="startedAt" type="datetime-local" required /></label>
          <label>Clock-out<input name="endedAt" type="datetime-local" /></label>
        </ModuleCreate>
      </>}
      {tab === 'leave' && <>
        <ModuleList<Leave> title="Leave requests" path={path} branches={branches} version={version} exportAllowed columns={[
          { key: 'employee', label: 'Employee', render: ({ employeeName, employeeId }) => employeeName ?? employeeId },
          { key: 'start', label: 'Starts', render: ({ startsOn }) => startsOn },
          { key: 'end', label: 'Ends', render: ({ endsOn }) => endsOn },
          { key: 'status', label: 'Status', render: ({ status }) => <span className="tag role-value">{status}</span> },
          { key: 'decision', label: 'Decision', render: ({ id, status }) => status === 'pending' ? <div className="inline-actions">
            <RowAction label="Approve" path={`${path}/${id}/decision`} body={{ decision: 'approved' }} onSaved={reload} />
            <RowAction label="Reject" path={`${path}/${id}/decision`} body={{ decision: 'rejected' }} onSaved={reload} />
          </div> : '—' },
        ]} />
        <ModuleCreate title="Request leave" path={path} onSaved={reload} buildBody={(data) => ({
          employeeId: formValue(data, 'employeeId'), startsOn: formValue(data, 'startsOn'), endsOn: formValue(data, 'endsOn'),
        })}>
          {employeePicker}
          <label>Start date<input name="startsOn" type="date" required /></label>
          <label>End date<input name="endsOn" type="date" required /></label>
        </ModuleCreate>
      </>}
    </div>
  </>;
}
