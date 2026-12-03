import { StrictMode, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { api, RequestError } from './api.ts';
import type { Organization, OrganizationSummary, Session } from './api.ts';
import { products } from './catalog.mjs';
import { CrmWorkspace } from './crm.tsx';
import { HrWorkspace } from './hr.tsx';
import { InventoryWorkspace } from './inventory.tsx';
import { PosWorkspace } from './pos.tsx';
import { FinanceWorkspace, InsightWorkspace, OverviewFinance, financeAvailable } from './finance.tsx';
import { stockAvailable } from './stock-workspace.tsx';
import { moduleAvailable, RowAction } from './module-workspace.tsx';
import { BillingWorkspace, billingAvailable } from './billing.tsx';
import './style.css';

type Panel = 'overview' | 'branches' | 'team' | 'modules' | 'crm' | 'hr' | 'inventory' | 'pos' | 'finance' | 'insight' | 'billing';

const navigation: { id: Panel; label: string; icon: string }[] = [
  { id: 'overview', label: 'Overview', icon: '◫' },
  { id: 'branches', label: 'Branches', icon: '◈' },
  { id: 'team', label: 'Team', icon: '◎' },
  { id: 'crm', label: 'CRM', icon: '◇' },
  { id: 'hr', label: 'HR', icon: '◉' },
  { id: 'inventory', label: 'Inventory', icon: '▤' },
  { id: 'pos', label: 'Point of sale', icon: '▧' },
  { id: 'finance', label: 'Finance', icon: '◩' },
  { id: 'insight', label: 'Insight', icon: '▥' },
  { id: 'modules', label: 'Modules', icon: '▦' },
  { id: 'billing', label: 'Billing', icon: '◇' },
];

function visiblePanel(organization: Organization | undefined, panel: Panel) {
  if (panel === 'crm' || panel === 'hr') return !!organization && moduleAvailable(organization, panel);
  if (panel === 'inventory' || panel === 'pos') return !!organization && stockAvailable(organization, panel);
  if (panel === 'finance' || panel === 'insight') return !!organization && financeAvailable(organization);
  if (panel === 'billing') return !!organization && billingAvailable(organization);
  return true;
}

function productAvailable(organization: Organization, product: string) {
  if (product === 'crm' || product === 'hr' || product === 'inventory' || product === 'pos' || product === 'finance' || product === 'insight') {
    return visiblePanel(organization, product);
  }
  return product === 'os' || organization.entitlements.includes(product);
}

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run, clearError: () => setError('') };
}

function values(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return new FormData(event.currentTarget);
}

function field(data: FormData, name: string) {
  return String(data.get(name) ?? '');
}

function Feedback({ error, children }: { error?: boolean; children?: ReactNode }) {
  return children ? <p className={error ? 'feedback error' : 'feedback'} role={error ? 'alert' : 'status'}>{children}</p> : null;
}

function Brand() {
  return <div className="brand"><span className="brand-mark" aria-hidden="true">V</span><span>Vardaan <small>OS</small></span></div>;
}

function Auth({ onSession }: { onSession: (session: Session) => void }) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [notice, setNotice] = useState('');
  const action = useAction();

  function submit(event: FormEvent<HTMLFormElement>) {
    const data = values(event);
    const credentials = { email: field(data, 'email').trim(), password: field(data, 'password') };
    setNotice('');
    void action.run(async () => {
      const response = await api<{ confirmationRequired?: boolean }>(`/auth/${mode}`, { body: credentials });
      if (response?.confirmationRequired) {
        setMode('signin');
        setNotice('Check your email to confirm your account, then sign in.');
        return;
      }
      onSession(await api<Session>('/session'));
    });
  }

  return <main className="auth-layout">
    <section className="auth-story" aria-label="Vardaan OS">
      <Brand />
      <div className="story-copy">
        <h1>Run your business<br />from one place.</h1>
        <p>Organize your branches, bring your team together, and manage the tools your business uses.</p>
      </div>
    </section>
    <section className="auth-form" aria-labelledby="auth-heading">
      <div className="auth-form-inner">
        <h2 id="auth-heading">{mode === 'signin' ? 'Sign in to your workspace' : 'Create your account'}</h2>
        <form className="stack" onSubmit={submit}>
          <label>Email address<input type="email" name="email" autoComplete="email" required /></label>
          <label>Password<input name="password" type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            minLength={mode === 'signup' ? 8 : undefined} required /></label>
          <Feedback error>{action.error}</Feedback>
          <Feedback>{notice}</Feedback>
          <button className="primary" disabled={action.busy}>{action.busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}</button>
        </form>
        <p className="muted auth-toggle">{mode === 'signin' ? 'New to Vardaan?' : 'Already have an account?'}{' '}
          <button type="button" className="text-button" disabled={action.busy}
            onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setNotice(''); action.clearError(); }}>
            {mode === 'signin' ? 'Create an account' : 'Sign in'}
          </button>
        </p>
      </div>
    </section>
  </main>;
}

function WorkspaceSetup({ onCreated }: { onCreated: (organization: OrganizationSummary) => void }) {
  const action = useAction();
  const [name, setName] = useState('');
  const [customSlug, setCustomSlug] = useState<string>();
  const slug = customSlug ?? name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 63).replace(/-$/, '');

  function submit(event: FormEvent<HTMLFormElement>) {
    const data = values(event);
    void action.run(async () => {
      const organization = await api<OrganizationSummary>('/organizations', {
        body: { name: name.trim(), slug: slug.trim(), branchName: field(data, 'branchName').trim() },
      });
      onCreated(organization);
    });
  }

  return <section className="card setup-card">
    <h2>Create a workspace</h2>
    <p className="muted">Set up your organization and its first branch.</p>
    <form className="stack" onSubmit={submit}>
      <label>Organization name<input value={name} onChange={(event) => setName(event.target.value)} name="name" maxLength={120} required /></label>
      <label>Workspace identifier<input value={slug} onChange={(event) => setCustomSlug(event.target.value)} name="slug" autoCapitalize="none"
        pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength={63} aria-describedby="slug-hint" required /></label>
      <small className="muted field-hint" id="slug-hint">Use lowercase letters, numbers, and hyphens.</small>
      <label>First branch name<input name="branchName" maxLength={120} placeholder="Main branch" required /></label>
      <Feedback error>{action.error}</Feedback>
      <button className="primary" disabled={action.busy}>{action.busy ? 'Creating workspace…' : 'Create workspace'}</button>
    </form>
  </section>;
}

function AcceptInvitation({ initialToken, onAccepted }: { initialToken: string; onAccepted: () => Promise<void> }) {
  const action = useAction();
  function submit(event: FormEvent<HTMLFormElement>) {
    const data = values(event);
    void action.run(async () => {
      await api('/invitations/accept', { body: { token: field(data, 'token').trim() } });
      await onAccepted();
    });
  }
  return <section className="card setup-card">
    <h2>Join a workspace</h2>
    <form className="stack" onSubmit={submit}>
      <label>Invitation token<input name="token" defaultValue={initialToken} autoCapitalize="none" autoComplete="off" maxLength={43} required /></label>
      <Feedback error>{action.error}</Feedback>
      <button className="secondary" disabled={action.busy}>{action.busy ? 'Joining workspace…' : 'Accept invitation'}</button>
    </form>
  </section>;
}

function Branches({ organization, refresh }: { organization: Organization; refresh: () => Promise<void> }) {
  const action = useAction();
  const [notice, setNotice] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const data = values(event);
    setNotice('');
    void action.run(async () => {
      await api(`/organizations/${organization.id}/branches`, {
        body: { name: field(data, 'name').trim(), code: field(data, 'code').trim() },
      });
      form.reset();
      setNotice('Branch added.');
      await refresh();
    });
  }
  return <div className="content-grid">
    <section className="card">
      <h2>Branch directory</h2>
      {organization.branches.length ? <ul className="directory">{organization.branches.map((branch) =>
        <li key={branch.id}><span className="branch-icon" aria-hidden="true">◈</span><strong>{branch.name}</strong><span className="tag">{branch.code}</span></li>,
      )}</ul> : <p className="muted">No branches are available to your account.</p>}
    </section>
    {organization.role === 'owner' && <section className="card">
      <h2>Add a branch</h2>
      <form className="stack" onSubmit={submit}>
        <label>Branch name<input name="name" maxLength={120} required /></label>
        <label>Branch code<input name="code" maxLength={32} pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
          autoCapitalize="none" placeholder="market-road" required /></label>
        <Feedback error>{action.error}</Feedback>
        <Feedback>{notice}</Feedback>
        <button className="primary" disabled={action.busy}>{action.busy ? 'Adding branch…' : 'Add branch'}</button>
      </form>
    </section>}
  </div>;
}

type TeamMember = { id: string; email: string | null; role: string; branchIds: string[] };

function TeamAccess({ organization }: { organization: Organization }) {
  const [members, setMembers] = useState<TeamMember[]>();
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const base = `/organizations/${organization.id}/members`;
  useEffect(() => {
    const request = new AbortController();
    setError('');
    void api<{ items: TeamMember[] }>(base, { signal: request.signal }).then(({ items }) => setMembers(items)).catch((failure: unknown) => {
      if (!request.signal.aborted) setError(message(failure));
    });
    return () => request.abort();
  }, [base, version]);

  return <section className="card">
    <h2>Branch access</h2>
    <Feedback error>{error}</Feedback>
    {!members && !error && <Feedback>Loading team members…</Feedback>}
    {members?.length === 0 && <p className="muted">No members are available.</p>}
    {members?.map(({ id, email, role, branchIds }) =>
      <details className="member-access" key={id}>
        <summary><strong>{email ?? id}</strong><span className="tag role-value">{role}</span></summary>
        {role === 'owner' ? <p className="muted">Owners can access all active branches.</p>
          : <ul className="directory">{organization.branches.map((branch) => {
            const granted = branchIds.includes(branch.id);
            return <li key={branch.id}><span>{branch.name}</span><RowAction
              label={granted ? 'Remove access' : 'Grant access'} path={`${base}/${id}/branches`}
              body={{ branchId: branch.id, granted: !granted }} onSaved={() => setVersion((current) => current + 1)} /></li>;
          })}</ul>}
      </details>,
    )}
  </section>;
}

function Team({ organization }: { organization: Organization }) {
  const action = useAction();
  const [token, setToken] = useState('');
  const [copied, setCopied] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    const data = values(event);
    setToken('');
    setCopied(false);
    void action.run(async () => {
      const result = await api<{ token: string }>(`/organizations/${organization.id}/invitations`, {
        body: { email: field(data, 'email').trim(), role: field(data, 'role') },
      });
      setToken(result.token);
    });
  }

  if (organization.role !== 'owner') {
    return <section className="card"><h2>Team access</h2><p className="muted">Your workspace owner can invite team members.</p></section>;
  }

  return <div className="content-grid"><section className="card setup-card">
    <h2>Invite a team member</h2>
    <form className="stack" onSubmit={submit}>
      <label>Work email<input type="email" name="email" required /></label>
      <label>Role<select name="role" defaultValue="staff">
        <option value="staff">Staff</option><option value="manager">Manager</option>
        <option value="cashier">Cashier</option><option value="accountant">Accountant</option>
      </select></label>
      <Feedback error>{action.error}</Feedback>
      <button className="primary" disabled={action.busy}>{action.busy ? 'Creating invitation…' : 'Create invitation'}</button>
    </form>
    {token && <div className="invitation-result stack">
      <p>Share this single-use token with the person you invited.</p>
      <label>Invitation token<input readOnly value={token} onFocus={(event) => event.currentTarget.select()} /></label>
      {navigator.clipboard && <button className="secondary" type="button"
        onClick={() => void action.run(async () => {
          await navigator.clipboard.writeText(token);
          setCopied(true);
        })}>Copy token</button>}
      <Feedback>{copied && 'Token copied.'}</Feedback>
    </div>}
  </section><TeamAccess organization={organization} /></div>;
}

function Modules({ organization, onNavigate }: { organization: Organization; onNavigate: (panel: Panel) => void }) {
  return <section className="module-grid" aria-label="Workspace modules">{products.map((product) => {
    const enabled = productAvailable(organization, product.id);
    const panel = product.id === 'crm' || product.id === 'hr' || product.id === 'inventory' || product.id === 'pos' || product.id === 'finance' || product.id === 'insight' ? product.id : undefined;
    return <article className="card module-card" key={product.id}>
      <span className={enabled ? 'tag enabled' : 'tag'}>{enabled ? 'Included' : 'No access'}</span>
      <h2>{product.name}</h2><p className="muted">{product.description}</p>
      {enabled && panel && <button type="button" className="secondary module-open" onClick={() => onNavigate(panel)}>Open {navigation.find(({ id }) => id === panel)?.label}</button>}
    </article>;
  })}</section>;
}

function Overview({ organization, onNavigate }: { organization: Organization; onNavigate: (panel: Panel) => void }) {
  return <>
    <div className="stats">
      <article className="card stat"><span>Accessible branches</span><strong>{organization.branches.length}</strong></article>
      <article className="card stat"><span>Included modules</span><strong>{products.filter((product) => productAvailable(organization, product.id)).length}</strong></article>
      <article className="card stat"><span>Your workspace role</span><strong className="role-value">{organization.role}</strong></article>
    </div>
    {financeAvailable(organization) && <OverviewFinance organization={organization}>
      <button className="secondary" type="button" onClick={() => onNavigate('insight')}>Open insight</button>
    </OverviewFinance>}
    <section className="card">
      <h2>Workspace management</h2>
      <div className="quick-links">
        {navigation.filter(({ id }) => id !== 'overview' && visiblePanel(organization, id)).map(({ id, icon, label }) =>
          <button key={id} className="secondary quick-link" onClick={() => onNavigate(id)}>
            <span aria-hidden="true">{icon}</span>{label}<span className="quick-arrow" aria-hidden="true">→</span>
          </button>,
        )}
      </div>
    </section>
  </>;
}

function WorkspaceDetails({
  id, panel, onNavigate, onResolved,
}: { id: string; panel: Panel; onNavigate: (panel: Panel) => void; onResolved: (value: Organization) => void }) {
  const [organization, setOrganization] = useState<Organization>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    api<Organization>(`/organizations/${id}`, { signal: request.signal }).then((value) => {
      if (!request.signal.aborted) {
        setOrganization(value);
        onResolved(value);
      }
    }).catch((failure: unknown) => {
      if (!request.signal.aborted) setError(message(failure));
    });
    return () => request.abort();
  }, [id, attempt, onResolved]);

  async function refresh() {
    const value = await api<Organization>(`/organizations/${id}`);
    setOrganization(value);
    onResolved(value);
  }

  if (error) return <section className="card"><Feedback error>{error}</Feedback>
    <button className="secondary" onClick={() => { setError(''); setAttempt(attempt + 1); }}>Retry</button>
  </section>;
  if (!organization) return <Feedback>Loading workspace…</Feedback>;
  if (!visiblePanel(organization, panel)) return <Feedback error>Your role does not have access to this section.</Feedback>;

  return <>
    <header className="page-title"><p className="eyebrow">{organization.name}</p><h1>{navigation.find((item) => item.id === panel)?.label}</h1></header>
    {panel === 'overview' && <Overview organization={organization} onNavigate={onNavigate} />}
    {panel === 'branches' && <Branches organization={organization} refresh={refresh} />}
    {panel === 'team' && <Team organization={organization} />}
    {panel === 'modules' && <Modules organization={organization} onNavigate={onNavigate} />}
    {panel === 'crm' && visiblePanel(organization, panel) && <CrmWorkspace organization={organization} />}
    {panel === 'hr' && visiblePanel(organization, panel) && <HrWorkspace organization={organization} />}
    {panel === 'inventory' && visiblePanel(organization, panel) && <InventoryWorkspace organization={organization} />}
    {panel === 'pos' && visiblePanel(organization, panel) && <PosWorkspace organization={organization} />}
    {panel === 'finance' && visiblePanel(organization, panel) && <FinanceWorkspace organization={organization} />}
    {panel === 'insight' && visiblePanel(organization, panel) && <InsightWorkspace organization={organization} />}
    {panel === 'billing' && <BillingWorkspace organization={organization} />}
  </>;
}

function Workspace({ session, onSession }: { session: Session; onSession: (session: Session | null) => void }) {
  const [returningWorkspace] = useState(() => {
    const query = new URLSearchParams(window.location.search);
    const organization = query.get('billingOrg');
    return query.get('billing') === 'return' && session.organizations.some(({ id }) => id === organization)
      ? organization : null;
  });
  const [selected, setSelected] = useState<string | null>(returningWorkspace ?? session.organizations[0]?.id ?? null);
  const [panel, setPanel] = useState<Panel>(returningWorkspace ? 'billing' : 'overview');
  useEffect(() => {
    const location = new URL(window.location.href);
    if (location.searchParams.get('billing') !== 'return') return;
    location.searchParams.delete('billing');
    location.searchParams.delete('billingOrg');
    window.history.replaceState(null, '', location.pathname + location.search + location.hash);
  }, []);
  const [notice, setNotice] = useState('');
  const action = useAction();
  const [access, setAccess] = useState<Organization>();
  const activeId = session.organizations.some(({ id }) => id === selected) ? selected : null;
  const initials = session.email.slice(0, 1).toUpperCase();

  function select(id: string | null) {
    setSelected(id);
    setAccess(undefined);
    setPanel('overview');
    setNotice('');
  }

  function organizationCreated(organization: OrganizationSummary) {
    onSession({ ...session, organizations: [...session.organizations, organization] });
    select(organization.id);
    setNotice('Workspace created.');
  }

  async function invitationAccepted() {
    const updated = await api<Session>('/session');
    const joined = updated.organizations.find(({ id }) => !session.organizations.some((organization) => organization.id === id));
    onSession(updated);
    select(joined?.id ?? updated.organizations[0]?.id ?? null);
    setNotice('Invitation accepted.');
  }

  return <div className="app-layout">
    <a className="skip-link" href="#workspace-content">Skip to main content</a>
    <aside className="sidebar" aria-label="Workspace navigation">
      <Brand />
      <div className="workspace-picker">
        <label htmlFor="workspace">Workspace</label>
        <select id="workspace" value={activeId ?? ''} onChange={(event) => select(event.target.value || null)}>
          <option value="">Create or join a workspace</option>
          {session.organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
        </select>
      </div>
      {activeId && <nav aria-label="Workspace sections">
        {navigation.filter(({ id }) => visiblePanel(access?.id === activeId ? access : undefined, id)).map(({ id, icon, label }) =>
          <button className="nav-item" key={id} type="button" aria-current={panel === id ? 'page' : undefined} onClick={() => setPanel(id)}>
            <span aria-hidden="true">{icon}</span>{label}
          </button>,
        )}
      </nav>}
    </aside>
    <div className="app-body">
      <header className="account-bar">
        <div className="account"><span className="avatar" aria-hidden="true">{initials}</span><span>{session.email}</span></div>
        <button className="secondary" disabled={action.busy} onClick={() => void action.run(async () => {
          await api('/auth/signout', { body: {} });
          onSession(null);
        })}>{action.busy ? 'Signing out…' : 'Sign out'}</button>
      </header>
      <main className="workspace-content" id="workspace-content">
        <Feedback error>{action.error}</Feedback>
        <Feedback>{notice}</Feedback>
        {activeId ? <WorkspaceDetails key={activeId} id={activeId} panel={panel} onNavigate={setPanel} onResolved={setAccess} /> : <>
          <header className="page-title"><h1>Set up your workspace</h1></header>
          <div className="content-grid">
            <WorkspaceSetup onCreated={organizationCreated} />
            <AcceptInvitation initialToken="" onAccepted={invitationAccepted} />
          </div>
        </>}
      </main>
    </div>
  </div>;
}

function App() {
  const [session, setSession] = useState<Session | null>();
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    api<Session>('/session', { signal: request.signal }).then(setSession).catch((error: unknown) => {
      if (request.signal.aborted) return;
      if (error instanceof RequestError && error.status === 401) setSession(null);
      else setLoadError(message(error));
    });
    return () => request.abort();
  }, [attempt]);

  if (session === undefined) return <main className="loading">
    <Brand />
    {loadError ? <>
      <Feedback error>{loadError}</Feedback>
      <button className="secondary" onClick={() => { setLoadError(''); setAttempt(attempt + 1); }}>Retry</button>
    </> : <Feedback>Loading your session…</Feedback>}
  </main>;
  return session ? <Workspace session={session} onSession={setSession} /> : <Auth onSession={setSession} />;
}

// Supabase confirmation redirects can carry tokens in the URL fragment.
const confirmation = new URLSearchParams(window.location.hash.slice(1));
if (confirmation.has('access_token') || confirmation.has('refresh_token')) {
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<StrictMode><App /></StrictMode>);
