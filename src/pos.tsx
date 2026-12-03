import { useState } from 'react';
import type { Organization } from './api.ts';
import { ModuleCreate, RowAction, formValue, readableDate } from './module-workspace.tsx';
import { BranchPicker, LineInputs, StockData, StockTable, displayMoney, saleItems, useStockData } from './stock-workspace.tsx';
import type { Variant } from './stock-workspace.tsx';

type Sale = {
  id: string; number: string; totalMinor: string; currency: string; soldAt: string; reversesSaleId?: string | null;
};
type Invoice = Sale & {
  items: { id?: string; name: string; quantity: string; netMinor: string }[];
  method?: string | null;
};

export function PosWorkspace({ organization }: { organization: Organization }) {
  const [branch, setBranch] = useState(organization.branches[0]?.id ?? '');
  const [invoice, setInvoice] = useState('');
  const [version, setVersion] = useState(0);
  const base = `/organizations/${organization.id}`;
  const query = `?branch=${encodeURIComponent(branch)}`;
  const sales = useStockData<{ items: Sale[] }>(branch ? `${base}/pos/sales${query}` : undefined, version);
  const catalog = useStockData<{ items: Variant[] }>(branch ? `${base}/inventory/catalog${query}` : undefined, version);
  const detail = useStockData<Invoice>(invoice ? `${base}/pos/sales/${invoice}` : undefined, version);
  const reload = () => setVersion((current) => current + 1);
  const canReturn = organization.role === 'owner' || organization.role === 'manager';

  return <>
    <BranchPicker branches={organization.branches} branch={branch} onChange={(id) => { setBranch(id); setInvoice(''); }} />
    {branch && <div className="content-grid module-layout" key={branch}>
      <section className="card stack">
        <h2>Sales and invoices</h2>
        <StockData state={sales}>{({ items }) => <StockTable title="Sales and invoices" items={items} columns={[
          { label: 'Document', render: ({ id, number, reversesSaleId }) =>
            <button type="button" className="text-button" onClick={() => setInvoice(id)}>{number} {reversesSaleId && '(Return)'}</button> },
          { label: 'Recorded', render: ({ soldAt }) => readableDate(soldAt) },
          { label: 'Total', render: ({ totalMinor, currency }) => displayMoney(totalMinor, currency) },
          { label: 'Return', render: ({ id, reversesSaleId }) => canReturn && !reversesSaleId && !items.some((sale) => sale.reversesSaleId === id)
            ? <RowAction label="Return sale" confirmation="Confirm return" path={`${base}/pos/sales/${id}/return`} onSaved={reload} idempotent /> : '—' },
        ]} />}</StockData>
      </section>
      <StockData state={catalog}>{({ items }) => items.length ? <ModuleCreate
        title="Record sale" path={`${base}/pos/sales`} onSaved={reload} idempotent buildBody={(data) => ({
          branchId: branch, method: formValue(data, 'method'), items: saleItems(data),
        })}>
        <LineInputs variants={items} showPrices maxLines={50} />
        <label>Payment method<select name="method" required defaultValue="cash">
          <option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option>
          <option value="bank">Bank transfer</option><option value="other">Other</option>
        </select></label>
        <p className="muted">Record a payment made outside Vardaan.</p>
      </ModuleCreate> : <p className="muted">No catalogue items are available for sale.</p>}</StockData>
    </div>}
    {invoice && <section className="card stack print-invoice" aria-label="Invoice details">
      <div className="module-list-title">
        <h2>Invoice details</h2>
        <div className="inline-actions invoice-controls">
          {detail.data && <button type="button" className="secondary" onClick={() => window.print()}>Print document</button>}
          <button type="button" className="secondary" onClick={() => setInvoice('')}>Close invoice</button>
        </div>
      </div>
      <StockData state={detail}>{(record) => <>
        <p><strong>{record.reversesSaleId ? 'Credit note' : 'Invoice'} {record.number}</strong><br />
          {organization.name} · {readableDate(record.soldAt)}</p>
        <StockTable title="Invoice line items" items={record.items.map((item, index) => ({ ...item, id: item.id ?? String(index) }))} columns={[
          { label: 'Item', render: ({ name }) => name },
          { label: 'Quantity', render: ({ quantity }) => quantity },
          { label: 'Amount', render: ({ netMinor }) => displayMoney(netMinor, record.currency) },
        ]} />
        <p><strong>Total {displayMoney(record.totalMinor, record.currency)}</strong></p>
        {record.method && <p className="role-value">Payment method · {record.method}</p>}
      </>}</StockData>
    </section>}
  </>;
}
