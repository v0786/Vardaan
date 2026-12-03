import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { api } from './api.ts';
import type { Branch, Organization } from './api.ts';
import { formValue } from './module-workspace.tsx';

export type Variant = {
  id: string;
  name: string;
  sku: string;
  unit: string;
  currency: string;
  unitPriceMinor: string;
  unitCostMinor?: string | null;
  onHand: string;
};

export function stockAvailable(organization: Organization, module: 'inventory' | 'pos') {
  return organization.role === 'owner' || organization.role === 'manager'
    || (module === 'pos' && organization.role === 'cashier');
}

export function useStockData<T>(path: string | undefined, version = 0) {
  const [result, setResult] = useState<{ path: string; version: number; data?: T; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!path) return;
    const request = new AbortController();
    void api<T>(path, { signal: request.signal }).then((data) => {
      if (!request.signal.aborted) setResult({ path, version, data });
    }).catch((failure: unknown) => {
      if (!request.signal.aborted) setResult({
        path, version, error: failure instanceof Error ? failure.message : 'The request failed.',
      });
    });
    return () => request.abort();
  }, [path, version, attempt]);
  const current = result?.path === path && result?.version === version ? result : undefined;
  return {
    data: current?.data, error: current?.error,
    loading: !!path && !current,
    retry: () => { setResult(undefined); setAttempt((previous) => previous + 1); },
  };
}

export function BranchPicker({
  branches, branch, onChange,
}: { branches: Branch[]; branch: string; onChange: (id: string) => void }) {
  return branches.length ? <label className="stock-branch-picker">Working branch
    <select value={branch} onChange={(event) => onChange(event.target.value)}>
      {branches.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
    </select>
  </label> : <p className="feedback" role="status">Your account has no assigned branches.</p>;
}

export function moneyMinor(value: string) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) throw new Error('Enter a price with at most two decimal places.');
  const [whole, decimals = ''] = value.split('.');
  const amount = BigInt(whole) * 100n + BigInt(decimals.padEnd(2, '0'));
  if (amount > 999_999_999_999_999_999n) throw new Error('The price is too high.');
  return amount.toString();
}

export function displayMoney(value: string | null | undefined, currency: string) {
  if (value === null || value === undefined) return '—';
  const amount = BigInt(value);
  const absolute = amount < 0n ? -amount : amount;
  const symbol = currency === 'INR' ? '₹' : `${currency} `;
  return `${amount < 0n ? '−' : ''}${symbol}${(absolute / 100n).toLocaleString('en-IN')}.${String(absolute % 100n).padStart(2, '0')}`;
}

export function StockData<T>({
  state, children,
}: { state: ReturnType<typeof useStockData<T>>; children: (data: T) => ReactNode }) {
  if (state.loading) return <p role="status" className="muted">Loading…</p>;
  if (state.error) return <div className="inline-actions">
    <p role="alert" className="feedback error">{state.error}</p>
    <button type="button" className="secondary" onClick={state.retry}>Retry</button>
  </div>;
  return state.data === undefined ? null : children(state.data);
}

export function StockTable<T extends { id: string }>({
  title, items, columns,
}: { title: string; items: T[]; columns: { label: string; render: (item: T) => ReactNode }[] }) {
  return items.length ? <div className="module-table-wrap" aria-label={title} tabIndex={0}>
    <table><thead><tr>{columns.map(({ label }) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{items.map((item) => <tr key={item.id}>
        {columns.map(({ label, render }) => <td key={label}>{render(item)}</td>)}
      </tr>)}</tbody>
    </table>
  </div> : <p className="muted">No records yet.</p>;
}

export function VariantSelect({ variants, name = 'variantId' }: { variants: Variant[]; name?: string }) {
  return <label>Item<select name={name} defaultValue="" required>
    <option value="" disabled>Select an item</option>
    {variants.map(({ id, name, sku }) => <option key={id} value={id}>{name} ({sku})</option>)}
  </select></label>;
}

function quantityMicros(value: string) {
  if (!/^\d{1,12}(?:\.\d{1,6})?$/.test(value)) return 0n;
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(6, '0'));
}

type Line = { id: number; variantId: string; quantity: string };

export function LineInputs({
  variants, cost = false, showPrices = false, maxLines = 100,
}: { variants: Variant[]; cost?: boolean; showPrices?: boolean; maxLines?: number }) {
  const [rows, setRows] = useState<Line[]>([{ id: 0, variantId: '', quantity: '' }]);
  const prices = new Map(variants.map((variant) => [variant.id, variant]));
  function update(id: number, value: Partial<Omit<Line, 'id'>>) {
    setRows((current) => current.map((row) => row.id === id ? { ...row, ...value } : row));
  }

  const total = rows.reduce((sum, row) => {
    const variant = prices.get(row.variantId);
    return variant
      ? sum + (quantityMicros(row.quantity) * BigInt(variant.unitPriceMinor) + 500_000n) / 1_000_000n
      : sum;
  }, 0n);

  return <div className="stack stock-lines">
    {rows.map(({ id, variantId, quantity }, index) => <fieldset key={id} className="stack">
      <legend>Item {index + 1}</legend>
      <label>Item<select name={`variantId-${id}`} required value={variantId}
        onChange={(event) => update(id, { variantId: event.target.value })}>
        <option value="" disabled>Select an item</option>
        {variants.map((variant) => <option value={variant.id} key={variant.id}>
          {variant.name} ({variant.sku}){showPrices ? ` · ${displayMoney(variant.unitPriceMinor, variant.currency)}` : ''}
        </option>)}
      </select></label>
      {showPrices && prices.has(variantId) && <small className="muted">
        In stock · {prices.get(variantId)?.onHand} {prices.get(variantId)?.unit}
      </small>}
      <label>Quantity<input name={`quantity-${id}`} type="number" min="0.000001" step="0.000001"
        required value={quantity} onChange={(event) => update(id, { quantity: event.target.value })} /></label>
      {cost && <label>Unit cost (₹)<input name={`unitCost-${id}`} inputMode="decimal" required /></label>}
      {rows.length > 1 && <button type="button" className="text-button" onClick={() =>
        setRows((current) => current.filter((row) => row.id !== id))
      }>Remove item {index + 1}</button>}
    </fieldset>)}
    <button type="button" className="secondary" disabled={rows.length >= maxLines} onClick={() =>
      setRows((current) => [...current, { id: Math.max(...current.map(({ id }) => id)) + 1, variantId: '', quantity: '' }])
    }>Add another item</button>
    {showPrices && <p><strong>Estimated total {displayMoney(total.toString(), 'INR')}</strong></p>}
  </div>;
}

function itemRows(data: FormData) {
  const rows = [...data.keys()].filter((key) => key.startsWith('variantId-')).map((key) => {
    const suffix = key.slice('variantId-'.length);
    const variantId = formValue(data, key);
    const quantity = formValue(data, `quantity-${suffix}`);
    if (quantityMicros(quantity) === 0n) throw new Error('Enter positive quantities with up to six decimal places.');
    return { variantId, quantity, suffix };
  });
  if (!rows.length) throw new Error('Add at least one item.');
  if (new Set(rows.map(({ variantId }) => variantId)).size !== rows.length) {
    throw new Error('Enter each item once. Combine quantities on its line.');
  }
  return rows.sort((first, second) => first.variantId.localeCompare(second.variantId));
}

export function saleItems(data: FormData) {
  return itemRows(data).map(({ variantId, quantity }) => ({ variantId, quantity }));
}

export function purchaseItems(data: FormData) {
  return itemRows(data).map(({ variantId, quantity, suffix }) => ({
    variantId, quantity, unitCostMinor: moneyMinor(formValue(data, `unitCost-${suffix}`)),
  }));
}
