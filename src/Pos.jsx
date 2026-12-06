import React, { useEffect, useRef, useState } from 'react';
import { fields, labels, sections, toMinor } from './pos-fields.mjs';

const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value / 100);
const displayDate = value => new Date(value).toLocaleString('en-IN');
const newLine = () => ({ key: crypto.randomUUID(), productId: '', quantity: 1, unit: 'base', modifier: '', discount: '', cost: '' });
const newTender = () => ({ key: crypto.randomUUID(), method: 'cash', amount: '' });

async function api(path, token, body) {
  const response = await fetch('/api/pos/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || 'The POS service is unavailable.');
    error.expired = response.status === 401;
    throw error;
  }
  return result;
}

function recordName(record) {
  const date = record.created_at ? ` · ${displayDate(record.created_at)}` : '';
  return record.data?.name || record.name ||
    [record.data?.table, record.data?.mode, record.data?.document, record.id.slice(0, 8)].filter(Boolean).join(' · ') + date;
}

function choices(workspace, kind, action) {
  const { records } = workspace;
  if (kind === 'product') return workspace.products;
  const referenced = (type, id) => records.some(record => record.kind === type && record.data.reference === id);
  return records.filter(record => {
    if (record.kind !== kind) return false;
    if (kind === 'open') return !referenced('close', record.id);
    if (kind === 'ticket') return !referenced('prepare', record.id) && !referenced('cancel', record.data.reference);
    if (kind === 'order') {
      if (referenced('cancel', record.id)) return false;
      if (action === 'ticket') return record.data.mode === 'restaurant' && !referenced('ticket', record.id);
      if (action === 'dispatch') {
        const shipped = records.filter(item => item.kind === 'dispatch' && item.data.reference === record.id)
          .flatMap(item => item.data.lines).reduce((total, line) => total + line.quantity, 0);
        return record.data.mode !== 'restaurant' && referenced('sale', record.id) &&
          shipped < record.data.lines.reduce((total, line) => total + line.quantity, 0);
      }
      return !referenced('sale', record.id);
    }
    if (kind === 'sale' && action === 'payment') {
      const received = records.filter(item => item.kind === 'payment' && item.data.reference === record.id)
        .reduce((total, item) => total + item.data.total, 0);
      return received < record.data.balance;
    }
    return true;
  });
}

function RepeatFields({ rows, setRows, fresh, title, children }) {
  function change(key, changes) {
    setRows(current => current.map(row => row.key === key ? { ...row, ...changes } : row));
  }
  return <fieldset>
    <legend>{title}</legend>
    {rows.map((row, index) => <div className="pos-edit-row" key={row.key}>
      {children(row, changes => change(row.key, changes), index)}
      <button type="button" onClick={() => setRows(current => current.filter(item => item.key !== row.key))}>Remove</button>
    </div>)}
    <button type="button" onClick={() => setRows(current => [...current, fresh()])}>Add {title === 'Tenders' ? 'tender' : 'item'}</button>
  </fieldset>;
}

function EntryForm({ action, workspace, submit, busy }) {
  const [values, setValues] = useState({});
  const [cart, setCart] = useState(() => [newLine()]);
  const [payments, setPayments] = useState(() => []);
  const [scan, setScan] = useState('');
  const [scanError, setScanError] = useState('');
  const canManage = ['owner', 'manager'].includes(workspace.role);
  const selectedOrder = workspace.records.find(record => record.kind === 'order' && record.id === values.reference);
  const restaurant = action === 'order' && values.mode === 'restaurant';
  const definitions = fields[action].filter(([key]) => {
    if (key === 'service' || key === 'table') return restaurant && (key === 'service' || (values.service ?? 'dine-in') === 'dine-in');
    if (key === 'lines' && action === 'sale') return !selectedOrder;
    if (key === 'customer' && action === 'sale') return !selectedOrder;
    if (key === 'credit') return canManage && selectedOrder?.data.mode === 'wholesale';
    return true;
  });
  const estimate = selectedOrder?.data.total ?? cart.reduce((total, line) => {
    const product = workspace.products.find(item => item.id === line.productId);
    if (!product) return total;
    const listed = values.mode === 'wholesale' && workspace.records.find(item => item.kind === 'price' &&
      item.data.reference === values.customer && item.data.productId === product.id);
    const amount = (listed ? listed.data.price : Number(product.price)) *
      Number(line.quantity) * (line.unit === 'case' ? product.case_size : 1) - toMinor(line.discount);
    return total + amount + Math.floor((amount * product.tax_bps + 5000) / 10000);
  }, 0);

  function addScanned() {
    const product = workspace.products.find(item => item.barcode && item.barcode === scan.trim());
    if (!product) {
      setScanError('No product has that barcode.');
      return;
    }
    setScanError('');
    setScan('');
    setCart(current => {
      const selected = current.find(item => item.productId === product.id);
      if (selected) return current.map(item => item.key === selected.key ? { ...item, quantity: Number(item.quantity) + 1 } : item);
      const line = { ...newLine(), productId: product.id };
      return current.some(item => !item.productId)
        ? current.map((item, index) => index === current.findIndex(empty => !empty.productId) ? line : item)
        : [...current, line];
    });
  }

  function save(event) {
    event.preventDefault();
    const input = {};
    for (const [key, , type, , initial] of definitions) {
      const value = values[key] ?? initial ?? (Array.isArray(type) ? type[0] : '');
      if (type === 'money') input[key] = toMinor(value);
      else if (type === 'positive') input[key] = Number(value);
      else if (type === 'lines') input[key] = cart.map(({ key: _, quantity, discount, cost, ...line }) => ({
        ...line, quantity: Number(quantity), discount: toMinor(discount), cost: toMinor(cost),
      }));
      else if (type === 'tenders') input[key] = payments.map(({ method, amount }) => ({ method, amount: toMinor(amount) }));
      else if (type === 'checkbox') input[key] = value === true;
      else input[key] = value;
    }
    submit(action, input);
  }

  return <form className="pos-entry" onSubmit={save}>
    <fieldset disabled={busy}>
      <legend>{labels[action]}</legend>
      {definitions.map(([key, label, type, optional, initial]) => {
        const value = values[key] ?? initial ?? (Array.isArray(type) ? type[0] : '');
        const update = event => setValues(current => ({ ...current,
          [key]: type === 'checkbox' ? event.target.checked : event.target.value,
        }));
        if (type === 'lines') return <React.Fragment key={key}>
          {['sale', 'order'].includes(action) && <div className="pos-edit-row">
            <label>Barcode<input value={scan} onChange={event => setScan(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') { event.preventDefault(); addScanned(); }
              }} /></label>
            <button type="button" onClick={addScanned}>Add barcode</button>
            {scanError && <p role="alert">{scanError}</p>}
          </div>}
          <RepeatFields rows={cart} setRows={setCart} fresh={newLine} title={label}>
            {(line, change) => <>
              <label>Product<select required value={line.productId} onChange={event => change({ productId: event.target.value })}>
                <option value="">Select a product</option>
                {workspace.products.map(product => <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>)}
              </select></label>
              <label>Quantity<input type="number" min="1" step="1" required value={line.quantity}
                onChange={event => change({ quantity: event.target.value })} /></label>
              <label>Unit<select value={line.unit} onChange={event => change({ unit: event.target.value })}>
                <option value="base">Base unit</option><option value="case">Case</option>
              </select></label>
              {action === 'purchase' && <label>Base unit cost in ₹<input type="number" min="0" step=".01" required
                value={line.cost} onChange={event => change({ cost: event.target.value })} /></label>}
              {restaurant && <label>Modifier<input maxLength={160} value={line.modifier}
                onChange={event => change({ modifier: event.target.value })} /></label>}
              {canManage && ['sale', 'order'].includes(action) && <label>Discount in ₹<input type="number" min="0" step=".01"
                value={line.discount} onChange={event => change({ discount: event.target.value })} /></label>}
            </>}
          </RepeatFields>
          {['sale', 'order'].includes(action) && <p>Order total {money(estimate)}</p>}
        </React.Fragment>;
        if (type === 'tenders') return <React.Fragment key={key}>
          {selectedOrder && <p>Order total {money(selectedOrder.data.total)}</p>}
          <RepeatFields rows={payments} setRows={setPayments} fresh={newTender} title="Tenders">
            {(tender, change) => <>
              <label>Method<select value={tender.method} onChange={event => change({ method: event.target.value })}>
                <option value="cash">Cash</option><option value="card">Card</option><option value="upi">UPI</option>
              </select></label>
              <label>Amount in ₹<input type="number" min=".01" step=".01" required value={tender.amount}
                onChange={event => change({ amount: event.target.value })} /></label>
            </>}
          </RepeatFields>
          {action === 'sale' && estimate > 0 && <button type="button" onClick={() =>
            setPayments([{ ...newTender(), amount: (estimate / 100).toFixed(2) }])}>Fill exact cash</button>}
        </React.Fragment>;
        if (type === 'checkbox') return <label className="pos-check" key={key}>
          <input type="checkbox" checked={value === true} onChange={update} />{label}
        </label>;
        if (Array.isArray(type) || !['text', 'money', 'positive'].includes(type)) {
          const options = Array.isArray(type) ? type.map(item => [item, item])
            : choices(workspace, type, action).map(item => [item.id, recordName(item)]);
          return <label key={key}>{label}<select required={!optional} value={value} onChange={update}>
            {!Array.isArray(type) && <option value="">{optional ? 'None' : 'Select a record'}</option>}
            {options.map(([option, name]) => <option key={option} value={option}>{name}</option>)}
          </select></label>;
        }
        return <label key={key}>{label}<input type={type === 'text' ? 'text' : 'number'} required={!optional}
          min={type === 'positive' ? 1 : 0} step={type === 'money' ? '.01' : '1'} maxLength={160} value={value} onChange={update} /></label>;
      })}
    </fieldset>
    <button className="pos-checkout" disabled={busy}>{busy ? 'Saving…' : labels[action]}</button>
  </form>;
}

function Document({ record, records, branch, close }) {
  const { data } = record;
  const parent = records.find(item => item.id === data.reference);
  const customer = records.find(item => item.id === data.customer)?.data.name;
  const vendor = records.find(item => item.id === data.vendor)?.data.name;
  return <section className="pos-receipt">
    <h3>{record.kind === 'sale' ? 'Sales receipt' : labels[record.kind]}</h3>
    <p>{branch.organization} · {branch.name}</p>
    <p className="pos-sale-id">{record.id}</p>
    <p>{displayDate(record.created_at)}</p>
    {parent && <p>Reference {recordName(parent)}</p>}
    {customer && <p>Customer {customer}</p>}
    {vendor && <p>Vendor {vendor}</p>}
    {data.document && <p>Vendor document {data.document}</p>}
    {data.table && <p>Table {data.table}</p>}
    {data.method && <p>Fulfillment {data.method}</p>}
    {data.note && <p>{data.note}</p>}
    {data.reason && <p>{data.reason}</p>}
    {data.lines && <ul className="pos-list">{data.lines.map((line, index) => <li key={`${line.productId}-${index}`}>
      <span>{line.name} · {line.quantity} {line.baseUnit}{line.modifier && <small>{line.modifier}</small>}</span>
      {line.total !== undefined && <span>{money(line.total)} <small>Tax {money(line.tax)}</small></span>}
      {line.cost !== undefined && <span>{money(line.cost * line.quantity)} <small>{money(line.cost)} per {line.baseUnit}</small></span>}
    </li>)}</ul>}
    {data.total !== undefined && <p className="pos-total"><strong>Total</strong><strong>{money(data.total)}</strong></p>}
    {data.tenders?.map((tender, index) => <p key={index}>{tender.method.toUpperCase()} {money(tender.amount)}</p>)}
    {data.balance > 0 && <p>Outstanding {money(data.balance - records.filter(item => item.kind === 'payment' &&
      item.data.reference === record.id).reduce((sum, item) => sum + item.data.total, 0))}</p>}
    {data.expected !== undefined && <p>Expected cash {money(data.expected)} · Counted {money(data.counted)} · Variance {money(data.variance)}</p>}
    {data.totals && Object.entries(data.totals).map(([method, amounts]) => <p key={method}>
      {method.toUpperCase()} received {money(amounts.sales)} · Refunded {money(amounts.refunds)}
    </p>)}
    {data.waste?.length > 0 && <p>Prepared stock recorded as waste.</p>}
    <div className="pos-menu"><button type="button" onClick={() => window.print()}>Print</button><button type="button" onClick={close}>Close</button></div>
  </section>;
}

function Report({ records }) {
  function localDay(value) {
    const parts = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date(value));
    return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type).value).join('-');
  }
  const [day, setDay] = useState(() => localDay(new Date()));
  const today = records.filter(record => localDay(record.created_at) === day);
  const total = kind => today.filter(record => record.kind === kind).reduce((amount, record) => amount + record.data.total, 0);
  const balance = records.filter(record => record.kind === 'sale').reduce((amount, record) => amount + record.data.balance, 0) -
    records.filter(record => record.kind === 'payment').reduce((amount, record) => amount + record.data.total, 0);
  const tenderTotal = (method, kinds) => today.filter(record => kinds.includes(record.kind))
    .flatMap(record => record.data.tenders).filter(tender => tender.method === method)
    .reduce((amount, tender) => amount + tender.amount, 0);
  return <section>
    <h3>Daily totals</h3>
    <label>Day <input type="date" value={day} onChange={event => setDay(event.target.value)} /></label>
    <ul className="pos-list">
      <li><span>Sales</span><strong>{money(total('sale'))}</strong></li>
      <li><span>Refunds</span><strong>{money(total('refund'))}</strong></li>
      <li><span>Credit collected</span><strong>{money(total('payment'))}</strong></li>
      {['cash', 'card', 'upi'].map(method => <li key={method}>
        <span>{method.toUpperCase()} received · refunded</span>
        <strong>{money(tenderTotal(method, ['sale', 'payment']))} · {money(tenderTotal(method, ['refund']))}</strong>
      </li>)}
      <li><span>Outstanding balance across all dates</span><strong>{money(balance)}</strong></li>
    </ul>
  </section>;
}

function orderStatus(order, records) {
  const linked = (kind, id = order.id) => records.filter(record => record.kind === kind && record.data.reference === id);
  if (linked('cancel').length) return 'Canceled';
  const sale = linked('sale')[0];
  const balance = sale && sale.data.balance - linked('payment', sale.id).reduce((total, item) => total + item.data.total, 0);
  const paid = !sale ? 'Awaiting payment' : balance > 0 ? `${money(balance)} outstanding` : 'Paid';
  if (order.data.mode === 'restaurant') {
    const ticket = linked('ticket')[0];
    const kitchen = ticket ? linked('prepare', ticket.id).length ? 'Prepared' : 'In kitchen' : 'Awaiting kitchen ticket';
    return `${kitchen} · ${paid}`;
  }
  const fulfilled = linked('dispatch').flatMap(record => record.data.lines).reduce((sum, line) => sum + line.quantity, 0);
  const ordered = order.data.lines.reduce((sum, line) => sum + line.quantity, 0);
  const delivery = fulfilled === ordered ? 'Fulfilled' : fulfilled > 0 ? 'Partially fulfilled' : 'Awaiting fulfillment';
  return `${delivery} · ${paid}`;
}

const historyKinds = {
  Sell: ['sale'], Orders: ['order', 'dispatch', 'cancel', 'ticket', 'prepare', 'payment'],
  Inventory: ['vendor', 'purchase', 'receive', 'supplierReturn', 'recipe', 'price'],
  Returns: ['refund'], Reports: ['open', 'close'], Settings: ['till', 'member', 'branch'],
};

export function Pos({ active }) {
  const [token, setToken] = useState('');
  const [branches, setBranches] = useState([]);
  const [branchId, setBranchId] = useState('');
  const [workspace, setWorkspace] = useState(null);
  const [tab, setTab] = useState('Sell');
  const [action, setAction] = useState('');
  const [document, setDocument] = useState(null);
  const [status, setStatus] = useState({ error: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const retry = useRef(null);
  const pending = useRef(false);

  function handleError(error) {
    if (error.expired) {
      setToken('');
      setWorkspace(null);
      setDocument(null);
      setAction('');
    }
    setStatus({ error: error.message, note: '' });
  }

  useEffect(() => {
    if (!active || !token || !branchId) return;
    let current = true;
    api('branches/' + branchId, token).then(result => {
      if (current) setWorkspace(result);
    }).catch(error => {
      if (current) handleError(error);
    });
    return () => { current = false; };
  }, [active, token, branchId, version]);

  async function signIn(event) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setStatus({ error: '', note: '' });
    try {
      const { token: signedIn } = await api('sign-in', '', Object.fromEntries(form));
      const available = await api('branches', signedIn);
      setToken(signedIn);
      setBranches(available);
      setBranchId(available[0]?.id ?? '');
    } catch (error) {
      handleError(error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function submit(kind, input) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setStatus({ error: '', note: '' });
    const signature = JSON.stringify({ branchId, kind, input });
    if (retry.current?.signature !== signature) retry.current = { signature, requestId: crypto.randomUUID() };
    try {
      const result = await api('branches/' + branchId, token, { kind, input, requestId: retry.current.requestId });
      retry.current = null;
      setDocument(result);
      setAction('');
      setStatus({ error: '', note: `${labels[kind]} saved.` });
      setWorkspace(current => ({ ...current, records: [result, ...current.records.filter(item => item.id !== result.id)] }));
      setVersion(current => current + 1);
      if (kind === 'branch') setBranches(await api('branches', token));
    } catch (error) {
      handleError(error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const branch = branches.find(item => item.id === branchId);
  const availableTabs = workspace ? Object.keys(sections).filter(name =>
    sections[name].some(kind => workspace.allowed.includes(kind))) : [];
  const selectedTab = availableTabs.includes(tab) ? tab : availableTabs[0];
  const visibleActions = (sections[selectedTab] ?? []).filter(kind => workspace.allowed.includes(kind));

  return <div className="pos" hidden={!active}>
    {status.error && <p role="alert">{status.error}</p>}
    {status.note && <p role="status">{status.note}</p>}
    {!token ? <section>
      <h3>Staff sign-in</h3>
      <form onSubmit={signIn}>
        <label>Email <input name="email" type="email" autoComplete="username" required /></label>
        <label>Password <input name="password" type="password" autoComplete="current-password" required /></label>
        <button disabled={busy}>Sign in</button>
      </form>
    </section> : <>
      <div className="pos-menu">
        {branch && <label>Branch <select disabled={busy} value={branchId} onChange={event => {
          setBranchId(event.target.value);
          setWorkspace(null);
          setAction('');
          setDocument(null);
          setStatus({ error: '', note: '' });
        }}>{branches.map(item => <option key={item.id} value={item.id}>{item.organization} · {item.name}</option>)}</select></label>}
        <button type="button" disabled={busy} onClick={() => {
          setToken('');
          setWorkspace(null);
          setDocument(null);
          setAction('');
          setStatus({ error: '', note: '' });
        }}>Sign out</button>
      </div>
      {!branch && <p>Your account has no assigned branches.</p>}
      {branch && !workspace && !status.error && <p role="status">Loading branch…</p>}
      {branch && workspace && <>
        <div className="pos-menu" aria-label="POS workspaces">
          {availableTabs.map(name => <button key={name} type="button" disabled={busy}
            aria-pressed={name === selectedTab} onClick={() => {
              setTab(name);
              setAction('');
              setDocument(null);
              setStatus({ error: '', note: '' });
              setVersion(current => current + 1);
            }}>{name}</button>)}
        </div>
        <section className="pos-actions">
          <h3>{selectedTab}</h3>
          <div className="pos-menu">
            {visibleActions.map(kind => <button key={kind} type="button" aria-pressed={action === kind}
              disabled={busy} onClick={() => { setAction(kind); setDocument(null); }}>{labels[kind]}</button>)}
          </div>
          {visibleActions.includes(action) && <EntryForm key={action} action={action} workspace={workspace} submit={submit} busy={busy} />}
        </section>
        {document && <Document record={document} records={workspace.records} branch={branch} close={() => setDocument(null)} />}
        {selectedTab === 'Inventory' && <section>
          <h3>Stock by product</h3>
          <ul className="pos-list">{workspace.products.map(product => <li key={product.id}>
            <span>{product.name} <small>{product.sku} · {money(Number(product.price))} per {product.base_unit}</small></span>
            <span>{Number(product.quantity) - Number(product.reserved)} available · {product.reserved} reserved</span>
          </li>)}</ul>
        </section>}
        {selectedTab === 'Inventory' && <section>
          <h3>Recent stock movements</h3>
          {workspace.movements.length === 0 && <p>Posted stock movements will appear here.</p>}
          <ul className="pos-list">{workspace.movements.map(move => <li key={move.record_id + move.product_id}>
            <span>{move.name}<small>{labels[move.kind]} · {displayDate(move.created_at)}</small></span>
            <span>{Number(move.quantity) > 0 ? '+' : ''}{move.quantity} {move.base_unit}</span>
          </li>)}</ul>
        </section>}
        {selectedTab === 'Reports' && <Report records={workspace.records} />}
        <section>
          <h3>{selectedTab} activity</h3>
          <ul className="pos-list">{workspace.records.filter(record => historyKinds[selectedTab]?.includes(record.kind)).map(record => <li key={record.id}>
            <span>{labels[record.kind]} <small>{recordName(record)}</small>
              {record.kind === 'order' && <small>{orderStatus(record, workspace.records)}</small>}</span>
            <button type="button" onClick={() => setDocument(record)}>View</button>
          </li>)}</ul>
        </section>
      </>}
    </>}
  </div>;
}
