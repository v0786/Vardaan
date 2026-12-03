import { useState } from 'react';
import type { Organization } from './api.ts';
import {
  BranchSelect, ModuleCreate, ModuleList, ModuleNav, RelatedSelect, RowAction,
  branchName, formValue, instant, readableDate,
} from './module-workspace.tsx';

type Contact = { id: string; name: string; branchId: string; email?: string | null; phone?: string | null };
type Lead = { id: string; title: string; stage: string; branchId: string; contactId?: string | null };
type Activity = { id: string; title: string; leadId: string; leadTitle?: string; dueAt?: string | null; completedAt?: string | null };

const tabs = [
  { id: 'contacts', label: 'Contacts' },
  { id: 'leads', label: 'Pipeline' },
  { id: 'activities', label: 'Follow-ups' },
] as const;

function LeadActions({ lead, path, onSaved }: { lead: Lead; path: string; onSaved: () => void }) {
  const [stage, setStage] = useState(lead.stage);
  if (lead.stage === 'won') return <span className="tag enabled">Customer</span>;
  return <div className="lead-actions">
    <label>Stage for {lead.title}<select value={stage} onChange={(event) => setStage(event.target.value)}>
      <option value="new">New</option><option value="qualified">Qualified</option><option value="lost">Lost</option>
    </select></label>
    {stage !== lead.stage && <RowAction label="Save stage" path={`${path}/stage`} body={{ stage }} onSaved={onSaved} />}
    {lead.stage !== 'lost' && <RowAction label="Convert to customer" path={`${path}/convert`} onSaved={onSaved} />}
  </div>;
}

export function CrmWorkspace({ organization }: { organization: Organization }) {
  const [tab, setTab] = useState<(typeof tabs)[number]['id']>('contacts');
  const [version, setVersion] = useState(0);
  const base = `/organizations/${organization.id}/crm`;
  const path = `${base}/${tab}`;
  const branches = organization.branches;
  const reload = () => setVersion((current) => current + 1);
  const exportAllowed = organization.role === 'owner' || organization.role === 'manager';

  return <>
    <ModuleNav current={tab} items={tabs} onSelect={setTab} />
    <div className="content-grid module-layout" key={tab}>
      {tab === 'contacts' && <>
        <ModuleList<Contact> title="Contacts" path={path} branches={branches} version={version} exportAllowed={exportAllowed} columns={[
          { key: 'name', label: 'Name', render: ({ name }) => <strong>{name}</strong> },
          { key: 'branch', label: 'Branch', render: ({ branchId }) => branchName(branches, branchId) },
          { key: 'email', label: 'Email', render: ({ email }) => email || '—' },
          { key: 'phone', label: 'Phone', render: ({ phone }) => phone || '—' },
        ]} />
        <ModuleCreate title="Add contact" path={path} onSaved={reload} buildBody={(data) => ({
          name: formValue(data, 'name'), branchId: formValue(data, 'branchId'),
          email: formValue(data, 'email') || undefined, phone: formValue(data, 'phone') || undefined,
        })}>
          <label>Name<input name="name" maxLength={120} required /></label>
          <BranchSelect branches={branches} />
          <label>Email<input name="email" type="email" maxLength={254} /></label>
          <label>Phone<input name="phone" type="tel" maxLength={40} /></label>
        </ModuleCreate>
      </>}
      {tab === 'leads' && <>
        <ModuleList<Lead> title="Pipeline" path={path} branches={branches} version={version} exportAllowed={exportAllowed} columns={[
          { key: 'title', label: 'Lead', render: ({ title }) => <strong>{title}</strong> },
          { key: 'branch', label: 'Branch', render: ({ branchId }) => branchName(branches, branchId) },
          { key: 'stage', label: 'Stage', render: ({ stage }) => <span className="tag role-value">{stage}</span> },
          { key: 'actions', label: 'Actions', render: (lead) => <LeadActions key={lead.stage} lead={lead} path={`${path}/${lead.id}`} onSaved={reload} /> },
        ]} />
        <ModuleCreate title="Add lead" path={path} onSaved={reload} buildBody={(data) => ({
          title: formValue(data, 'title'), branchId: formValue(data, 'branchId'),
          contactId: formValue(data, 'contactId') || undefined, stage: 'new',
        })}>
          <label>Lead title<input name="title" maxLength={120} required /></label>
          <BranchSelect branches={branches} />
          <RelatedSelect<Contact> path={`${base}/contacts`} label="Contact" name="contactId" display={({ name }) => name} />
        </ModuleCreate>
      </>}
      {tab === 'activities' && <>
        <ModuleList<Activity> title="Follow-ups" path={path} branches={branches} version={version} exportAllowed={exportAllowed} columns={[
          { key: 'title', label: 'Activity', render: ({ title }) => <strong>{title}</strong> },
          { key: 'lead', label: 'Lead', render: ({ leadTitle }) => leadTitle ?? '—' },
          { key: 'due', label: 'Due', render: ({ dueAt }) => readableDate(dueAt) },
          { key: 'status', label: 'Status', render: ({ id, completedAt }) => completedAt
            ? <span className="tag enabled">Complete</span>
            : <RowAction label="Mark complete" path={`${path}/${id}/complete`} onSaved={reload} /> },
        ]} />
        <ModuleCreate title="Add follow-up" path={path} onSaved={reload} buildBody={(data) => ({
          title: formValue(data, 'title'), leadId: formValue(data, 'leadId'), dueAt: instant(formValue(data, 'dueAt')),
        })}>
          <label>Activity title<input name="title" maxLength={120} required /></label>
          <RelatedSelect<Lead> path={`${base}/leads`} label="Lead" name="leadId" display={({ title }) => title} required />
          <label>Due date and time<input name="dueAt" type="datetime-local" /></label>
        </ModuleCreate>
      </>}
    </div>
  </>;
}
