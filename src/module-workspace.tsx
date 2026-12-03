import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { api, runMutation } from './api.ts';
import type { Branch, Organization } from './api.ts';

type Page<T> = { items: T[]; nextCursor: string | null };
type ListItem = { id: string };
type Cell<T> = (item: T) => ReactNode;

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'The request failed. Try again.';
}

export function formValue(data: FormData, field: string) {
  return String(data.get(field) ?? '').trim();
}

export function instant(value: string) {
  return value ? new Date(value).toISOString() : undefined;
}

export function readableDate(value?: string | null) {
  return value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
}

export function moduleAvailable(organization: Organization, module: 'crm' | 'hr') {
  return organization.role === 'owner' || organization.role === 'manager'
    || (module === 'crm' && organization.role === 'staff');
}

export function BranchSelect({ branches, name = 'branchId' }: { branches: Branch[]; name?: string }) {
  return <label>Branch<select name={name} defaultValue="" required>
    <option value="" disabled>Select a branch</option>
    {branches.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
  </select></label>;
}

export function branchName(branches: Branch[], id?: string | null) {
  return branches.find((branch) => branch.id === id)?.name ?? '—';
}

export function RelatedSelect<T extends ListItem>({
  path, name, label, required = false, display,
}: {
  path: string; name: string; label: string; required?: boolean; display: (item: T) => string;
}) {
  const [search, setSearch] = useState('');
  const [options, setOptions] = useState<T[]>([]);
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    const timer = window.setTimeout(() => {
      const query = new URLSearchParams();
      if (search.trim()) query.set('q', search.trim());
      void api<Page<T>>(path + (query.size ? `?${query}` : ''), { signal: request.signal }).then((page) => {
        setOptions(page.items);
        setMore(!!page.nextCursor);
        setError('');
      }).catch((failure: unknown) => {
        if (!request.signal.aborted) setError(errorMessage(failure));
      });
    }, 180);
    return () => { window.clearTimeout(timer); request.abort(); };
  }, [path, search]);
  return <div className="related-field">
    <label>{label}<select name={name} defaultValue="" required={required}>
      <option value="">{required ? `Select ${label.toLowerCase()}` : 'None'}</option>
      {options.map((item) => <option key={item.id} value={item.id}>{display(item)}</option>)}
    </select></label>
    {(more || search) && <label>Find {label.toLowerCase()}<input value={search}
      onChange={(event) => setSearch(event.target.value)} type="search" /></label>}
    {error && <p role="alert" className="feedback error">{error}</p>}
  </div>;
}

export function ModuleCreate({
  title, path, buildBody, onSaved, children, idempotent,
}: {
  title: string;
  path: string;
  buildBody: (data: FormData) => object;
  onSaved: () => void;
  children: ReactNode;
  idempotent?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setFeedback(undefined);
    setBusy(true);
    try {
      await runMutation(path, buildBody(data), idempotent);
      form.reset();
      setFeedback({ error: false, text: 'Saved.' });
      onSaved();
    } catch (error) {
      setFeedback({ error: true, text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  return <section className="card">
    <h2>{title}</h2>
    <form className="stack" onSubmit={(event) => void submit(event)}>
      {children}
      {feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'feedback error' : 'feedback'}>{feedback.text}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Saving…' : title}</button>
    </form>
  </section>;
}

export function RowAction({
  label, path, body = {}, onSaved, idempotent, confirmation,
}: {
  label: string; path: string; body?: object; onSaved: () => void; idempotent?: boolean; confirmation?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pendingConfirmation, setPendingConfirmation] = useState(false);
  async function run() {
    setError('');
    setBusy(true);
    try {
      await runMutation(path, body, idempotent);
      setPendingConfirmation(false);
      onSaved();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  return <span className="row-action"><button type="button" className="secondary" disabled={busy}
    onClick={() => {
      if (confirmation && !pendingConfirmation) setPendingConfirmation(true);
      else void run();
    }}>{busy ? 'Saving…' : pendingConfirmation ? confirmation : label}</button>
    {pendingConfirmation && !busy && <button type="button" className="text-button"
      onClick={() => { setPendingConfirmation(false); setError(''); }}>Cancel</button>}
    {error && <small role="alert" className="feedback error">{error}</small>}
  </span>;
}

export function ModuleNav<T extends string>(
  { current, items, onSelect }: { current: T; items: readonly { id: T; label: string }[]; onSelect: (value: T) => void },
) {
  return <nav className="module-tabs" aria-label="Module sections">
    {items.map(({ id, label }) => <button type="button" key={id} className="secondary"
      aria-current={current === id ? 'page' : undefined} onClick={() => onSelect(id)}>{label}</button>)}
  </nav>;
}

export function ModuleList<T extends ListItem>({
  title, path, branches, version, columns, exportAllowed,
}: {
  title: string;
  path: string;
  branches: Branch[];
  version: number;
  columns: { key: string; label: string; render: Cell<T> }[];
  exportAllowed?: boolean;
}) {
  const [draft, setDraft] = useState('');
  const [filters, setFilters] = useState({ q: '', branch: '' });
  const [cursor, setCursor] = useState('');
  const [page, setPage] = useState<Page<T>>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.branch) params.set('branch', filters.branch);
  const exportParams = new URLSearchParams(params);
  exportParams.set('format', 'csv');
  if (cursor) params.set('after', cursor);
  const url = path + (params.size ? `?${params}` : '');

  useEffect(() => {
    const request = new AbortController();
    setLoading(true);
    setError('');
    void api<Page<T>>(url, { signal: request.signal }).then(setPage).catch((failure: unknown) => {
      if (!request.signal.aborted) setError(errorMessage(failure));
    }).finally(() => {
      if (!request.signal.aborted) setLoading(false);
    });
    return () => request.abort();
  }, [url, version, attempt]);

  async function download() {
    setExporting(true);
    setExportError('');
    try {
      const response = await fetch(`/api/v1${path}?${exportParams}`, { credentials: 'same-origin' });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error?.message ?? 'The export could not be downloaded.');
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `${path.split('/').at(-1)}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (failure) {
      setExportError(errorMessage(failure));
    } finally {
      setExporting(false);
    }
  }

  return <section className="card module-table-card">
    <div className="module-list-title">
      <h2>{title}</h2>
      {exportAllowed && <button type="button" className="secondary" disabled={exporting}
        onClick={() => void download()}>{exporting ? 'Preparing CSV…' : 'Export CSV'}</button>}
    </div>
    {exportError && <p className="feedback error" role="alert">{exportError}</p>}
    <form className="module-filters" onSubmit={(event) => {
      event.preventDefault();
      setCursor('');
      setFilters({ ...filters, q: draft.trim() });
    }}>
      <label>Search<input type="search" maxLength={120} value={draft} onChange={(event) => setDraft(event.target.value)} /></label>
      {branches.length > 0 && <label>Filter by branch<select value={filters.branch}
        onChange={(event) => { setCursor(''); setFilters({ ...filters, branch: event.target.value }); }}>
        <option value="">All accessible branches</option>
        {branches.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>}
      <button className="secondary">Search</button>
    </form>
    {loading && <p role="status" className="muted">Loading…</p>}
    {error && <div className="inline-actions"><p className="feedback error" role="alert">{error}</p>
      <button type="button" className="secondary" onClick={() => setAttempt((current) => current + 1)}>Retry</button></div>}
    {!loading && !error && page && (page.items.length > 0
      ? <div className="module-table-wrap" tabIndex={0} aria-label={title}>
        <table><thead><tr>{columns.map(({ key, label }) => <th scope="col" key={key}>{label}</th>)}</tr></thead>
          <tbody>{page.items.map((item) => <tr key={item.id}>{columns.map(({ key, render }) => <td key={key}>{render(item)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      : <p className="muted">No records match these filters.</p>)}
    {!loading && !error && (cursor || page?.nextCursor) && <div className="module-pager">
      {cursor && <button className="secondary" type="button" onClick={() => setCursor('')}>First page</button>}
      {page?.nextCursor && <button className="secondary" type="button" onClick={() => {
        if (page.nextCursor) setCursor(page.nextCursor);
      }}>Next page</button>}
    </div>}
  </section>;
}
