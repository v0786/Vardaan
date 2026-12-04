import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { products } from './catalog.mjs';
import Overview from './Overview.jsx';
import './style.css';

const editableModules = ['crm', 'hr', 'inventory', 'projects'];

function App() {
  const [active, setActive] = useState('os');
  const [records, setRecords] = useState({});
  const [name, setName] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const product = products.find((item) => item.id === active);
  const editable = editableModules.includes(active);

  function add(event) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName || !editable) return;
    const record = { id: crypto.randomUUID(), name: trimmedName };
    setRecords((old) => ({ ...old, [active]: [...(old[active] ?? []), record] }));
    setName('');
  }

  return <div className="shell" data-collapsed={collapsed}>
    <aside>
      <div className="brand"><span className="brand-mark" aria-hidden="true">V</span><h1>Vardaan</h1></div>
      <button className="nav-toggle" type="button" aria-controls="products" aria-expanded={!collapsed}
        onClick={() => setCollapsed(!collapsed)}>{collapsed ? 'Show modules' : 'Hide modules'}</button>
      <nav id="products" aria-label="Products" hidden={collapsed}>
        {products.map((item) => <button key={item.id}
          aria-current={active === item.id ? 'page' : undefined}
          onClick={() => { setActive(item.id); setName(''); }}>
          {item.id === 'os' ? 'Overview' : item.name.replace('Vardaan ', '')}
        </button>)}
      </nav>
    </aside>
    <main>
      {active === 'os' ? <Overview /> : <>
        <header className="page-heading"><div><span className="tag">Demo module</span>
          <h2>{product.name}</h2><p>{product.description}</p></div></header>
        <section className="grid" aria-label="Planned capabilities">
          {product.features.map((feature) => <article className="panel" key={feature}>
            <h3>{feature}</h3><p>Planned capability</p>
          </article>)}
        </section>
        {editable && <section className="panel">
          <h3>Temporary demo records</h3>
          <form onSubmit={add}>
            <label htmlFor="record">Record name</label>
            <input id="record" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} required />
            <button>Add demo record</button>
          </form>
          <ul>{(records[active] ?? []).map((record) => <li key={record.id}>{record.name}</li>)}</ul>
        </section>}
        {active === 'pay' && <p>Cashfree checkout is disabled until secure server integration is implemented.</p>}
        <footer>Demo records reset on reload. Use sample information only.</footer>
      </>}
    </main>
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
