import React, { useEffect, useRef, useState } from 'react';

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0,
});
const dateFormat = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', timeZone: 'UTC',
});
const formatDate = (date) => dateFormat.format(new Date(date));
const formatCount = (value) => value.toLocaleString('en-IN');

function Metric({ label, value, note, previous, current }) {
  const change = previous ? ((current - previous) / previous * 100).toFixed(1) : null;
  return <article className="metric">
    <h3>{label}</h3>
    <strong>{value}</strong>
    {change === null
      ? <p>{note}</p>
      : <p><span className={Number(change) >= 0 ? 'gain' : 'loss'}>
          {Number(change) > 0 ? '+' : ''}{change}%
        </span> vs previous period</p>}
  </article>;
}

function SalesChart({ points, compare, setCompare }) {
  const canvas = useRef(null);
  const [selected, setSelected] = useState(null);
  const activePoint = points.find((point) => point.date === selected) ?? points.at(-1);

  useEffect(() => {
    const element = canvas.current;
    const ctx = element.getContext('2d');
    if (!ctx) return;
    function draw() {
      const { width, height } = element.getBoundingClientRect();
      if (width <= 0 || height <= 0) return;
      const ratio = window.devicePixelRatio || 1;
      element.width = width * ratio;
      element.height = height * ratio;
      ctx.scale(ratio, ratio);
      const left = 58;
      const right = width - 12;
      const bottom = height - 32;
      const ceiling = Math.ceil(Math.max(...points.map((point) =>
        compare ? Math.max(point.sales, point.previousSales) : point.sales
      )) / 10000) * 10000;
      const x = (index) => left + index * (right - left) / (points.length - 1);
      const y = (value) => bottom - value / ceiling * (bottom - 14);
      ctx.font = '11px system-ui';
      ctx.fillStyle = '#526078';
      for (let i = 0; i <= 4; i++) {
        const value = ceiling * i / 4;
        const position = y(value);
        ctx.fillText('₹' + value / 1000 + 'k', 5, position + 4);
        ctx.strokeStyle = '#e3e9e7';
        ctx.beginPath();
        ctx.moveTo(left, position);
        ctx.lineTo(right, position);
        ctx.stroke();
      }
      ctx.textAlign = 'center';
      for (const index of [0, Math.floor(points.length / 2), points.length - 1]) {
        const labelX = Math.min(width - 25, x(index));
        ctx.fillText(formatDate(points[index].date), labelX, height - 9);
      }
      function line(key, color, dash) {
        ctx.beginPath();
        points.forEach((point, index) => {
          if (index === 0) ctx.moveTo(x(index), y(point[key]));
          else ctx.lineTo(x(index), y(point[key]));
        });
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.setLineDash(dash);
        ctx.stroke();
      }
      if (compare) line('previousSales', '#64789c', [5, 5]);
      line('sales', '#08765a', []);
      ctx.beginPath();
      ctx.fillStyle = '#08765a';
      ctx.arc(x(points.indexOf(activePoint)), y(activePoint.sales), 4, 0, Math.PI * 2);
      ctx.fill();
    }
    const observer = new ResizeObserver(draw);
    observer.observe(element);
    return () => observer.disconnect();
  }, [points, compare, activePoint]);

  return <section className="panel" aria-labelledby="sales-title">
    <div className="panel-heading">
      <div><h3 id="sales-title">Sales trend</h3><p>Daily sales in Indian rupees</p></div>
      <label className="check"><input type="checkbox" checked={compare}
        onChange={(event) => setCompare(event.target.checked)} /> Compare previous period</label>
    </div>
    <canvas ref={canvas} aria-hidden="true" />
    <div className="chart-details">
      <label>Inspect day <select aria-label="Inspect day" value={activePoint.date} onChange={(event) => setSelected(event.target.value)}>
        {points.map((point) => <option key={point.date} value={point.date}>{formatDate(point.date)}</option>)}
      </select></label>
      <p><strong>{currency.format(activePoint.sales)}</strong> current
        {compare && <> · {currency.format(activePoint.previousSales)} on {formatDate(activePoint.previousDate)}</>}
      </p>
    </div>
  </section>;
}

function Activity({ rows }) {
  const [search, setSearch] = useState('');
  const [module, setModule] = useState('');
  const [status, setStatus] = useState('');
  const filtered = rows.filter((row) =>
    row.name.toLowerCase().includes(search.trim().toLowerCase()) &&
    (!module || row.module === module) && (!status || row.status === status));
  return <section className="panel" aria-labelledby="activity-title">
    <div className="panel-heading"><h3 id="activity-title">Recent activity</h3></div>
    <div className="filters">
      <label>Search activity<input type="search" value={search} placeholder="Search by name"
        onChange={(event) => setSearch(event.target.value)} /></label>
      <label>Module<select aria-label="Module" value={module} onChange={(event) => setModule(event.target.value)}>
        <option value="">All modules</option>
        {['CRM', 'Finance', 'Inventory', 'POS', 'Projects'].map((item) => <option key={item}>{item}</option>)}
      </select></label>
      <label>Status<select aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
        <option value="">All statuses</option>
        {['Completed', 'Pending', 'Low stock'].map((item) => <option key={item}>{item}</option>)}
      </select></label>
    </div>
    {filtered.length === 0 ? <p className="empty" role="status">No activity matches these filters.</p>
      : <div className="table-scroll" tabIndex={0} role="region" aria-label="Activity results">
        <table>
          <thead><tr><th scope="col">Activity</th><th scope="col">Module</th><th scope="col">Status</th>
            <th scope="col">Date</th><th scope="col" className="numeric">Amount</th></tr></thead>
          <tbody>{filtered.map((row) => <tr key={row.name}>
            <th scope="row">{row.name}</th><td>{row.module}</td>
            <td><span className="status" data-status={row.status}>{row.status}</span></td>
            <td>{formatDate(row.date)}</td>
            <td className="numeric">{row.amount === null ? '—' : currency.format(row.amount)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
  </section>;
}

export default function Overview() {
  const [range, setRange] = useState('14');
  const [compare, setCompare] = useState(false);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState(null);
  const current = result?.range === range && result.retry === retry ? result : null;
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/overview?days=' + range, { signal: controller.signal });
        if (!response.ok) throw new Error('Request failed');
        const data = await response.json();
        if (!controller.signal.aborted) setResult({ range, retry, data });
      } catch {
        if (!controller.signal.aborted) setResult({ range, retry, failed: true });
      }
    }
    load();
    return () => controller.abort();
  }, [range, retry]);
  const dashboard = current?.data;
  const metrics = dashboard?.metrics;

  return <>
    <header className="page-heading">
      <div><span className="tag">Demo data</span><h2>Business overview</h2>
        <p>{dashboard ? formatDate(dashboard.start) + ' – ' + formatDate(dashboard.end) : 'Sales and recent business activity'}</p></div>
      <label>Date range <select aria-label="Date range" value={range} onChange={(event) => setRange(event.target.value)}>
        <option value="7">Last 7 days</option><option value="14">Last 14 days</option><option value="30">Last 30 days</option>
      </select></label>
    </header>
    {!current && <p className="panel" role="status">Loading overview…</p>}
    {current?.failed && <div className="panel"><p role="alert">Couldn’t load the overview.</p>
      <button type="button" onClick={() => setRetry(retry + 1)}>Try again</button></div>}
    {dashboard && <>
      <div className="metrics" aria-label="Business metrics">
        <Metric label="Sales" value={currency.format(metrics.sales)} current={metrics.sales} previous={metrics.previousSales} />
        <Metric label="Orders" value={formatCount(metrics.orders)} current={metrics.orders} previous={metrics.previousOrders} />
        <Metric label="Outstanding invoices" value={formatCount(metrics.outstanding)} note="Awaiting payment" />
        <Metric label="Low-stock items" value={formatCount(metrics.lowStock)} note="Below reorder point" />
      </div>
      <SalesChart points={dashboard.trend} compare={compare} setCompare={setCompare} />
    </>}
    <div hidden={!dashboard}>
      <Activity rows={dashboard?.activity ?? []} />
    </div>
  </>;
}
