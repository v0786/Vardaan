import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {products} from './catalog.mjs';
import './style.css';
function Workspace(){
 const [active,setActive]=useState('os');
 const [records,setRecords]=useState({});
 const [name,setName]=useState('');
 const product=products.find(p=>p.id===active);
 const rows=records[active]||[];
 const editable=['crm','hr','inventory','projects'].includes(active);
 function add(e){e.preventDefault();if(!name.trim()||!editable)return;setRecords(old=>({...old,[active]:[...(old[active]||[]),{id:crypto.randomUUID(),name:name.trim()}]}));setName('');}
 return <div className="shell"><aside><h1>VARDAAN</h1><p>Manage. Grow. Prosper.</p><nav aria-label="Products">{products.map(p=><button key={p.id} aria-current={active===p.id?'page':undefined} onClick={()=>{setActive(p.id);setName('')}}>{p.name}</button>)}</nav></aside><main><header><span className="tag">LOCAL DEMO • NOT CONNECTED</span><h2>{product.name}</h2><p>{product.description}</p></header><section className="grid">{product.features.map(f=><article key={f}><h3>{f}</h3><p>Planned capability</p></article>)}</section>{editable&&<section><h3>Temporary demo records</h3><form onSubmit={add}><label htmlFor="record">Record name</label><input id="record" value={name} onChange={e=>setName(e.target.value)} maxLength={100} required/><button>Add demo record</button></form><ul>{rows.map(row=><li key={row.id}>{row.name}</li>)}</ul></section>}{active==='pay'&&<p>Cashfree checkout is disabled until secure server integration is implemented.</p>}<footer>Prototype only. Records reset on reload. Do not enter personal or financial information.</footer></main></div>;
}
function App(){
 const [signed,setSigned]=useState(()=>sessionStorage.getItem('vardaan-demo')==='yes');
 const [email,setEmail]=useState('demo@vardaan.app');
 const [password,setPassword]=useState('');
 const [error,setError]=useState('');
 if(signed)return <><div style={{padding:'10px 20px',display:'flex',justifyContent:'space-between',background:'#0b1426',color:'#d5b675'}}><span>Isolated prototype • sample data only</span><button onClick={()=>{sessionStorage.removeItem('vardaan-demo');setSigned(false)}}>Sign out</button></div><Workspace/></>;
 return <main style={{maxWidth:440,margin:'10vh auto',padding:24}}><h1>VARDAAN OS</h1><p>Explore the isolated demo workspace.</p><form onSubmit={e=>{e.preventDefault();if(email.trim().toLowerCase()==='demo@vardaan.app'&&password==='Vardaan@2026'){sessionStorage.setItem('vardaan-demo','yes');setSigned(true);setError('')}else setError('Use the published demo credentials.')}}><label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required/></label><button type="submit">Enter demo</button></form>{error&&<p role="alert">{error}</p>}<p>Public demo credentials: demo@vardaan.app / Vardaan@2026</p><p>Not real authentication. No server connection. Do not enter private business data.</p></main>;
}
createRoot(document.getElementById('root')).render(<App/>);

