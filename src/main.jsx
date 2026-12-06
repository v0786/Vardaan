import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { products } from './catalog.mjs';
import { Pos } from './Pos.jsx';
import './style.css';

function App() {
  const [active, setActive] = useState('os');
  const [records, setRecords] = useState({});
  const [name, setName] = useState('');
  const product = products.find(p => p.id === active);
  const rows = records[active] || [];
  const editable = ['crm', 'hr', 'inventory', 'projects'].includes(active);
  const isPos = active === 'pos';

  function add(event) {
    event.preventDefault();
    if (!name.trim() || !editable) return;
    setRecords(old => ({
      ...old,
      [active]: [...(old[active] || []), { id: crypto.randomUUID(), name: name.trim() }],
    }));
    setName('');
  }

  return <div className="shell">
    <aside>
      <h1>VARDAAN</h1>
      <p>Manage. Grow. Prosper.</p>
      <nav aria-label="Products">
        {products.map(p => <button key={p.id} aria-current={active === p.id ? 'page' : undefined}
          onClick={() => {
            setActive(p.id);
            setName('');
          }}>{p.name}</button>)}
      </nav>
    </aside>
    <main>
      <header>
        {!isPos && <span className="tag">LOCAL DEMO • NOT CONNECTED</span>}
        <h2>{product.name}</h2>
        <p>{product.description}</p>
      </header>
      <Pos active={isPos} />
      {!isPos && <section className="grid">
        {product.features.map(feature => <article key={feature}>
          <h3>{feature}</h3>
          <p>Planned capability</p>
        </article>)}
      </section>}
      {editable && <section>
        <h3>Temporary demo records</h3>
        <form onSubmit={add}>
          <label htmlFor="record">Record name</label>
          <input id="record" value={name} onChange={event => setName(event.target.value)} maxLength={100} required />
          <button>Add demo record</button>
        </form>
        <ul>{rows.map(row => <li key={row.id}>{row.name}</li>)}</ul>
      </section>}
      {active === 'pay' && <p>Cashfree checkout is disabled until secure server integration is implemented.</p>}
      <footer>{isPos
        ? 'Internal demo. Completed sales stay in this browser. Use sample data only.'
        : 'Prototype only. Records in this module reset on reload. Do not enter personal or financial information.'}
      </footer>
    </main>
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
