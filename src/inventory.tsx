import { useState } from 'react';
import type { Organization } from './api.ts';
import { ModuleCreate, ModuleNav, RowAction, formValue, readableDate } from './module-workspace.tsx';
import {
  BranchPicker, LineInputs, StockData, StockTable, VariantSelect,
  displayMoney, moneyMinor, purchaseItems, useStockData,
} from './stock-workspace.tsx';
import type { Variant } from './stock-workspace.tsx';

type Items<T> = { items: T[] };
type Supplier = { id: string; name: string; email?: string | null };
type Order = { id: string; number: string; supplierName: string; status: string; currency: string };
type Movement = { id: string; sku: string; quantityDelta: string; reason: string; occurredAt: string };

const tabs = [
  { id: 'catalog', label: 'Catalogue' },
  { id: 'movements', label: 'Stock ledger' },
  { id: 'suppliers', label: 'Suppliers' },
  { id: 'orders', label: 'Purchase orders' },
] as const;

export function InventoryWorkspace({ organization }: { organization: Organization }) {
  const [tab, setTab] = useState<(typeof tabs)[number]['id']>('catalog');
  const [branch, setBranch] = useState(organization.branches[0]?.id ?? '');
  const [version, setVersion] = useState(0);
  const base = `/organizations/${organization.id}/inventory`;
  const query = `?branch=${encodeURIComponent(branch)}`;
  const catalog = useStockData<Items<Variant>>(branch && tab !== 'suppliers' ? `${base}/catalog${query}` : undefined, version);
  const movements = useStockData<Items<Movement>>(branch && tab === 'movements' ? `${base}/movements${query}` : undefined, version);
  const suppliers = useStockData<Items<Supplier>>(tab === 'suppliers' || tab === 'orders' ? `${base}/suppliers` : undefined, version);
  const orders = useStockData<Items<Order>>(branch && tab === 'orders' ? `${base}/orders${query}` : undefined, version);
  const reload = () => setVersion((current) => current + 1);

  return <>
    <div className="stock-toolbar">
      <ModuleNav current={tab} items={tabs} onSelect={setTab} />
      {tab !== 'suppliers' && <BranchPicker branches={organization.branches} branch={branch} onChange={setBranch} />}
    </div>
    <div className="content-grid module-layout" key={`${tab}:${branch}`}>
      {tab === 'catalog' && <>
        <section className="card stack"><h2>Item catalogue</h2>
          <StockData state={catalog}>{({ items }) => <StockTable title="Item catalogue" items={items} columns={[
            { label: 'Item', render: ({ name, sku }) => <><strong>{name}</strong><br />{sku}</> },
            { label: 'On hand', render: ({ onHand, unit }) => `${onHand} ${unit}` },
            { label: 'Sale price', render: ({ unitPriceMinor, currency }) => displayMoney(unitPriceMinor, currency) },
            { label: 'Unit cost', render: ({ unitCostMinor, currency }) => displayMoney(unitCostMinor, currency) },
          ]} />}</StockData>
        </section>
        <ModuleCreate title="Add catalogue item" path={`${base}/catalog`} onSaved={reload} buildBody={(data) => ({
          name: formValue(data, 'name'), sku: formValue(data, 'sku'), unit: formValue(data, 'unit'),
          currency: 'INR', unitPriceMinor: moneyMinor(formValue(data, 'price')),
          unitCostMinor: formValue(data, 'cost') ? moneyMinor(formValue(data, 'cost')) : undefined,
        })}>
          <label>Item name<input name="name" required maxLength={120} /></label>
          <label>SKU<input name="sku" required maxLength={64} /></label>
          <label>Unit<input name="unit" required maxLength={24} placeholder="piece" /></label>
          <label>Sale price (₹)<input name="price" inputMode="decimal" required /></label>
          <label>Unit cost (₹)<input name="cost" inputMode="decimal" /></label>
        </ModuleCreate>
      </>}
      {tab === 'movements' && branch && <>
        <section className="card stack"><h2>Stock movements</h2>
          <StockData state={movements}>{({ items }) => <StockTable title="Stock movements" items={items} columns={[
            { label: 'SKU', render: ({ sku }) => <strong>{sku}</strong> },
            { label: 'Quantity change', render: ({ quantityDelta }) => quantityDelta },
            { label: 'Reason', render: ({ reason }) => reason.replaceAll('_', ' ') },
            { label: 'Recorded', render: ({ occurredAt }) => readableDate(occurredAt) },
          ]} />}</StockData>
        </section>
        <StockData state={catalog}>{({ items }) => items.length ? <ModuleCreate
          title="Adjust stock" path={`${base}/adjust`} onSaved={reload} idempotent buildBody={(data) => ({
            branchId: branch, variantId: formValue(data, 'variantId'), delta: formValue(data, 'delta'),
          })}>
          <VariantSelect variants={items} />
          <label>Quantity change<input name="delta" type="number" step="0.000001" required /></label>
          <small className="muted">Use a negative quantity to remove stock.</small>
        </ModuleCreate> : <p className="muted">Add a catalogue item before adjusting stock.</p>}</StockData>
      </>}
      {tab === 'suppliers' && <>
        <section className="card stack"><h2>Suppliers</h2>
          <StockData state={suppliers}>{({ items }) => <StockTable title="Suppliers" items={items} columns={[
            { label: 'Name', render: ({ name }) => <strong>{name}</strong> },
            { label: 'Email', render: ({ email }) => email ?? '—' },
          ]} />}</StockData>
        </section>
        <ModuleCreate title="Add supplier" path={`${base}/suppliers`} onSaved={reload} buildBody={(data) => ({
          name: formValue(data, 'name'), email: formValue(data, 'email') || undefined,
        })}>
          <label>Supplier name<input name="name" required maxLength={120} /></label>
          <label>Email<input name="email" type="email" maxLength={254} /></label>
        </ModuleCreate>
      </>}
      {tab === 'orders' && branch && <>
        <section className="card stack"><h2>Purchase orders</h2>
          <StockData state={orders}>{({ items }) => <StockTable title="Purchase orders" items={items} columns={[
            { label: 'Number', render: ({ number }) => <strong>{number}</strong> },
            { label: 'Supplier', render: ({ supplierName }) => supplierName },
            { label: 'Status', render: ({ status }) => <span className="tag role-value">{status}</span> },
            { label: 'Actions', render: ({ id, status }) => status === 'ordered'
              ? <RowAction label="Receive order" path={`${base}/orders/${id}/receive`} onSaved={reload} /> : '—' },
          ]} />}</StockData>
        </section>
        <StockData state={suppliers}>{({ items: vendorItems }) => <StockData state={catalog}>
          {({ items: variants }) => vendorItems.length && variants.length ? <ModuleCreate title="Create purchase order" path={`${base}/orders`}
            onSaved={reload} buildBody={(data) => ({
              branchId: branch, supplierId: formValue(data, 'supplierId'), number: formValue(data, 'number'),
              currency: 'INR', items: purchaseItems(data),
            })}>
            <label>Supplier<select name="supplierId" required defaultValue="">
              <option value="" disabled>Select a supplier</option>
              {vendorItems.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select></label>
            <label>Order number<input name="number" required maxLength={64} /></label>
            <LineInputs variants={variants} cost />
          </ModuleCreate> : <p className="muted">Add a supplier and catalogue item before creating a purchase order.</p>}
        </StockData>}</StockData>
      </>}
    </div>
  </>;
}
