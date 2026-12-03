import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {products} from './catalog.mjs';
import './style.css';
function App(){
 const [active,setActive]=useState('os');
 const [records,setRecords]=useState({});
 const [name,setName]=useState('');
 const product=products.find(p=>p.id===active);
 const rows=records[active]||[];
 const editable=['crm','hr','inventory','projects'].includes(active);
 function add(e){e.preventDefault();if(!name.trim()||!editable)return;setRecords(old=>({...old,[active]:[...(old[active]||[]),{id:crypto.randomUUID(),name:name.trim()}]}));setName('');}
 return <div className="shell"><aside><h1>VARDAAN</h1><p>Manage. Grow. Prosper.</p><nav aria-label="Products">{products.map(p=><button key={p.id} aria-current={active===p.id?'page':undefined} onClick={()=>{setActive(p.id);setName('')}}>{p.name}</button>)}</nav></aside><main><header><span className="tag">LOCAL DEMO • NOT CONNECTED</span><h2>{product.name}</h2><p>{product.description}</p></header><section className="grid">{product.features.map(f=><article key={f}><h3>{f}</h3><p>Planned capability</p></article>)}</section>{editable&&<section><h3>Temporary demo records</h3><form onSubmit={add}><label htmlFor="record">Record name</label><input id="record" value={name} onChange={e=>setName(e.target.value)} maxLength={100} required/><button>Add demo record</button></form><ul>{rows.map(row=><li key={row.id}>{row.name}</li>)}</ul></section>}{active==='pay'&&<p>Cashfree checkout is disabled until secure server integration is implemented.</p>}<footer>Prototype only. Records reset on reload. Do not enter personal or financial information.</footer></main></div>;
}
createRoot(document.getElementById('root')).render(<App/>);

