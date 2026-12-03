import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { downloadCsv } from './api.ts';
import type { Organization } from './api.ts';
import { BranchSelect, ModuleCreate, formValue } from './module-workspace.tsx';
import { StockData, StockTable, displayMoney, moneyMinor, useStockData } from './stock-workspace.tsx';

type Count = number | string;
type Summary = {
  netRevenueMinor: string;
  cogsMinor: string | null;
  grossMarginMinor: string | null;
  taxMinor: string;
  expenseMinor: string;
  otherIncomeMinor: string;
  netCashMinor: string;
  saleCount: Count;
  returnCount: Count;
  customersSeen: Count;
  repeatCustomers: Count;
  lowStockSkus: Count;
};
type Entry = {
  id: string;
  branchId: string;
  branchName: string;
  day: string;
  description: string;
  amountMinor: string;
  currency: string;
  kind: string;
};
type Period = { start: string; end: string; branch: string };

function localDay(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

function monthToDate(): Period {
  const today = new Date();
  const end = localDay(today);
  return { start: `${end.slice(0, 7)}-01`, end, branch: '' };
}

export function financeAvailable(organization: Organization) {
  return ['owner', 'manager', 'accountant'].includes(organization.role);
}

function basePath(organization: Organization) {
  return `/organizations/${organization.id}/finance`;
}

function reportQuery(period: Period) {
  const params = new URLSearchParams({ start: period.start, end: period.end, currency: 'INR' });
  if (period.branch) params.set('branch', period.branch);
  return params;
}

function money(value: string | null) {
  return value === null ? 'Unavailable' : displayMoney(value, 'INR');
}

function count(value: Count) {
  return BigInt(value).toLocaleString('en-IN');
}

function rate(repeat: Count, customers: Count) {
  if (!BigInt(customers)) return 'Unavailable';
  const tenths = (BigInt(repeat) * 1000n + BigInt(customers) / 2n) / BigInt(customers);
  return `${tenths / 10n}.${tenths % 10n}%`;
}

function ReportFilters({
  organization, period, onChange,
}: { organization: Organization; period: Period; onChange: (value: Period) => void }) {
  const [draft, setDraft] = useState(period);
  const [error, setError] = useState('');
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const span = (Date.parse(draft.end) - Date.parse(draft.start)) / 86_400_000;
    if (!Number.isFinite(span) || span < 0 || span >= 366) {
      setError('Choose an inclusive period of 1 to 366 days.');
      return;
    }
    setError('');
    onChange(draft);
  }
  return <section className="card stack" aria-label="Report filters">
    <form className="finance-filters" onSubmit={apply}>
      <label>Start date<input type="date" required value={draft.start}
        onChange={(event) => setDraft({ ...draft, start: event.target.value })} /></label>
      <label>End date<input type="date" required value={draft.end}
        onChange={(event) => setDraft({ ...draft, end: event.target.value })} /></label>
      <label>Branch<select value={draft.branch} onChange={(event) => setDraft({ ...draft, branch: event.target.value })}>
        <option value="">All accessible branches</option>
        {organization.branches.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <button type="submit" className="secondary">Apply filters</button>
    </form>
    {error && <p role="alert" className="feedback error">{error}</p>}
    <p className="muted">Showing {period.start} to {period.end}, inclusive · INR</p>
  </section>;
}

function Metric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return <article className="card finance-metric">
    <h2>{label}</h2>
    <strong>{value}</strong>
    {detail && <p className="muted">{detail}</p>}
  </article>;
}

function FinanceTotals({ summary }: { summary: Summary }) {
  return <>
    <div className="finance-grid">
      <Metric label="Net sales revenue" value={money(summary.netRevenueMinor)} detail="Sales less returns, before tax." />
      <Metric label="Cost of goods sold" value={money(summary.cogsMinor)} detail="Recorded sale item costs, less returned costs." />
      <Metric label="Gross margin" value={money(summary.grossMarginMinor)} detail="Net sales revenue less cost of goods sold." />
      <Metric label="Tax recorded" value={money(summary.taxMinor)} />
      <Metric label="Other income" value={money(summary.otherIncomeMinor)} />
      <Metric label="Expenses" value={money(summary.expenseMinor)} />
      <Metric label="Net cash movement" value={money(summary.netCashMinor)} detail="Recorded payments and other income less refunds and expenses." />
    </div>
    {(summary.cogsMinor === null || summary.grossMarginMinor === null) &&
      <p className="feedback" role="status">Some sold items have no recorded cost. Cost of goods sold and gross margin are unavailable for this period.</p>}
  </>;
}

function Ledger({ path, period, entries }: { path: string; period: Period; entries: ReturnType<typeof useStockData<{ items: Entry[] }>> }) {
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  async function exportEntries() {
    setExporting(true);
    setError('');
    try {
      const query = reportQuery(period);
      query.set('format', 'csv');
      await downloadCsv(`${path}?${query}`, 'finance-ledger.csv');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The export could not be downloaded.');
    } finally {
      setExporting(false);
    }
  }

  return <section className="card stack">
    <div className="module-list-title">
      <h2>Cash ledger</h2>
      <button type="button" className="secondary" disabled={exporting} onClick={() => void exportEntries()}>
        {exporting ? 'Preparing CSV…' : 'Export CSV'}
      </button>
    </div>
    {error && <p className="feedback error" role="alert">{error}</p>}
    <StockData state={entries}>{({ items }) => <StockTable title="Cash ledger" items={items} columns={[
      { label: 'Date', render: ({ day }) => day },
      { label: 'Branch', render: ({ branchName }) => branchName },
      { label: 'Description', render: ({ description }) => description },
      { label: 'Type', render: ({ kind }) => <span className="tag role-value">{kind.replaceAll('_', ' ')}</span> },
      { label: 'Cash movement', render: ({ amountMinor, currency }) => displayMoney(amountMinor, currency) },
    ]} />}</StockData>
  </section>;
}

function EntryForm({ organization, onSaved }: { organization: Organization; onSaved: () => void }) {
  const [kind, setKind] = useState<'expenses' | 'income'>('expenses');
  return <>
    <label className="finance-entry-picker">Entry type<select value={kind}
      onChange={(event) => setKind(event.target.value === 'income' ? 'income' : 'expenses')}>
      <option value="expenses">Expense</option><option value="income">Other income</option>
    </select></label>
    <ModuleCreate key={kind} title={kind === 'expenses' ? 'Record expense' : 'Record other income'} idempotent
      path={`${basePath(organization)}/${kind}`} onSaved={onSaved} buildBody={(data) => {
        const amountMinor = moneyMinor(formValue(data, 'amount'));
        if (amountMinor === '0') throw new Error('Enter an amount greater than zero.');
        return {
          branchId: formValue(data, 'branchId'), description: formValue(data, 'description'),
          businessDate: formValue(data, 'businessDate'), amountMinor, currency: 'INR',
        };
      }}>
      <BranchSelect branches={organization.branches} />
      <label>Description<input name="description" required maxLength={240} /></label>
      <label>Amount (₹)<input name="amount" inputMode="decimal" required /></label>
      <label>Business date<input name="businessDate" type="date" required defaultValue={localDay(new Date())} /></label>
    </ModuleCreate>
  </>;
}

export function FinanceWorkspace({ organization }: { organization: Organization }) {
  const [period, setPeriod] = useState(monthToDate);
  const [version, setVersion] = useState(0);
  const base = basePath(organization);
  const query = reportQuery(period);
  const summary = useStockData<Summary>(`${base}/summary?${query}`, version);
  const entries = useStockData<{ items: Entry[] }>(`${base}/entries?${query}`, version);

  return <>
    <ReportFilters organization={organization} period={period} onChange={setPeriod} />
    <StockData state={summary}>{(data) => <FinanceTotals summary={data} />}</StockData>
    <div className="content-grid module-layout">
      <Ledger path={`${base}/entries`} period={period} entries={entries} />
      {organization.branches.length > 0 && <div className="stack">
        <EntryForm organization={organization} onSaved={() => setVersion((current) => current + 1)} />
      </div>}
    </div>
  </>;
}

export function InsightWorkspace({ organization }: { organization: Organization }) {
  const [period, setPeriod] = useState(monthToDate);
  const summary = useStockData<Summary>(`${basePath(organization)}/summary?${reportQuery(period)}`);
  return <>
    <ReportFilters organization={organization} period={period} onChange={setPeriod} />
    <StockData state={summary}>{(record) => <section className="finance-grid" aria-label="Business metrics">
      <Metric label="Net sales revenue" value={money(record.netRevenueMinor)} />
      <Metric label="Gross margin" value={money(record.grossMarginMinor)}
        detail={record.grossMarginMinor === null ? 'Some sold items have no recorded cost.' : 'Net sales less recorded item costs.'} />
      <Metric label="Sales" value={count(record.saleCount)} />
      <Metric label="Returns" value={count(record.returnCount)} />
      <Metric label="Identified customers" value={count(record.customersSeen)} detail="Distinct customers linked to sales during this period." />
      <Metric label="Repeat customers" value={BigInt(record.customersSeen) === 0n ? "No linked customers" : count(record.repeatCustomers)} detail={BigInt(record.customersSeen) === 0n ? undefined : `Repeat customer rate · ${rate(record.repeatCustomers, record.customersSeen)}`} />
      <Metric label="Stock at or below zero" value={count(record.lowStockSkus)} detail="Current tracked branch and SKU pairs. The date filter does not apply to this metric." />
    </section>}</StockData>
  </>;
}

export function OverviewFinance({ organization, children }: { organization: Organization; children?: ReactNode }) {
  const [period] = useState(monthToDate);
  const summary = useStockData<Summary>(`${basePath(organization)}/summary?${reportQuery(period)}`);
  return <section className="card stack" aria-label="This month's business results">
    <div className="module-list-title"><h2>This month</h2>{children}</div>
    <StockData state={summary}>{(record) => <dl className="overview-metrics">
      <div><dt>Net sales revenue</dt><dd>{money(record.netRevenueMinor)}</dd></div>
      <div><dt>Gross margin</dt><dd>{money(record.grossMarginMinor)}</dd></div>
      <div><dt>Net cash movement</dt><dd>{money(record.netCashMinor)}</dd></div>
    </dl>}</StockData>
  </section>;
}
