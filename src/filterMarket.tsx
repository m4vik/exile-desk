import React,{useEffect,useState} from 'react';
import {priceTiers,applyPriceTiers} from '../shared/lootFilter';
import {loadMaterialMarket,materialCategories,type MaterialCategory} from './materialMarket';

export function FilterMarket({host,token,source,onApply}:{host:string;token:string;source:string;onApply:(source:string)=>void}){
 const [category,setCategory]=useState<MaterialCategory>('Currency');
 const [minimum,setMinimum]=useState('0,01');
 const [high,setHigh]=useState('0,1');
 const [request,setRequest]=useState(0);
 const [snapshot,setSnapshot]=useState<Awaited<ReturnType<typeof loadMaterialMarket>>>();
 const [status,setStatus]=useState('');
 useEffect(()=>{
  if(!request)return;
  const controller=new AbortController();
  setSnapshot(undefined);setStatus('Загрузка цен…');
  void loadMaterialMarket(host,token,category,controller.signal).then(data=>{
   if(!controller.signal.aborted){setSnapshot(data);setStatus('')}
  },error=>{if(!controller.signal.aborted)setStatus(String(error))});
  return ()=>controller.abort();
 },[host,token,category,request]);
 const minimumValue=Number(minimum.replace(',','.'));
 const highValue=Number(high.replace(',','.'));
 let tiers:ReturnType<typeof priceTiers>|undefined;
 let problem='';
 if(snapshot)try{tiers=priceTiers(snapshot.quotes,minimumValue,highValue)}catch(e){problem=(e as Error).message}
 const origin=snapshot?.source;
 const format=(p:number)=>p.toLocaleString('ru',{maximumFractionDigits:6});
 return <section><h2>Подсветка по рыночной цене</h2>
  <div className="fields">
   <label>Категория<select value={category} onChange={e=>{setSnapshot(undefined);setCategory(e.target.value as MaterialCategory)}}>{Object.entries(materialCategories).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label>
   <label>Голубая рамка от, Divine<input inputMode="decimal" value={minimum} onChange={e=>setMinimum(e.target.value)}/></label>
   <label>Золотая рамка от, Divine<input inputMode="decimal" value={high} onChange={e=>setHigh(e.target.value)}/></label>
  </div>
  <button onClick={()=>setRequest(n=>n+1)}>Загрузить сводку</button>
  {status&&<p role="status">{status}</p>}{problem&&<p role="alert">{problem}</p>}
  {origin&&<p>poe.ninja · {origin.league} · {new Date(origin.received).toLocaleString('ru')}{origin.stale?' · архивная сводка':''}</p>}
  {tiers&&origin&&<>
   {([['Золотая рамка',tiers.high],['Голубая рамка',tiers.medium]] as const).map(([label,items])=>
    <details key={label}><summary>{label} · {items.length}</summary><ul>{items.map(([name,price])=><li key={name}>{name} · {format(price)} Divine</li>)}</ul></details>)}
   <p>Эти правила показа будут стоять перед остальными правилами фильтра. Для сопоставления используются английские имена баз.</p>
   <button disabled={!tiers.high.length&&!tiers.medium.length} onClick={()=>{
    onApply(applyPriceTiers(source,category,tiers,'poe.ninja · '+origin.league+' · '+new Date(origin.received).toISOString()+' · '+minimumValue+' / '+highValue+' Divine'));
    setStatus('Правила добавлены в черновик.');
   }}>Применить к черновику</button>
  </>}
 </section>;
}
