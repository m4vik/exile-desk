import React,{useEffect,useState} from 'react';
import {emotionName,instillingShopping} from '../shared/instilling';
import type {Holding} from '../shared/stash';
import {loadMaterialMarket} from './materialMarket';
import {read} from './native';
import recipes from './instillingRecipes.json';

const format=(n:number)=>n.toLocaleString('ru',{maximumFractionDigits:6});

export function Instilling({host,token}:{host:string;token:string}){
 const [search,setSearch]=useState('');
 const [selected,setSelected]=useState<typeof recipes[number]>();
 const [stash,setStash]=useState<Holding[]>([]);
 const [league,setLeague]=useState('');
 const [request,setRequest]=useState(0);
 const [status,setStatus]=useState('');
 const [snapshot,setSnapshot]=useState<Awaited<ReturnType<typeof loadMaterialMarket>>>();
 useEffect(()=>{
  let active=true;
  void read('league','Standard').then(async league=>{
   const items=await read<Holding[]>('stash-divine:'+league,[]);
   if(active){setLeague(league);setStash(items)}
  }).catch(e=>{if(active)setStatus(String(e))});
  return ()=>{active=false};
 },[]);
 useEffect(()=>{
  if(!request)return;
  const controller=new AbortController();
  setSnapshot(undefined);setStatus('Загрузка цен…');
  void loadMaterialMarket(host,token,'Delirium',controller.signal).then(data=>{
   if(!controller.signal.aborted){
    if(data.source.league!==league){setStatus('Лига изменилась. Открой раздел заново.');return}
    setSnapshot(data);setStatus('');
   }
  },e=>{if(!controller.signal.aborted)setStatus(String(e))});
  return ()=>controller.abort();
 },[host,token,request,league]);

 const query=search.trim().toLowerCase();
 const matches=query?recipes.filter(recipe=>recipe.name.toLowerCase().includes(query)):[];
 const estimate=selected&&instillingShopping(selected.recipe,stash,snapshot?.quotes??[]);
 return <section>
  <h2>Instilling амулета</h2>
  <p>Рецепты из экспорта дерева GGG от 4 сентября 2026. Остатки берутся из личного сундука лиги {league||'…'} по английскому названию материала.</p>
  <label>Английское имя пассивки<input value={search} onChange={e=>{setSearch(e.target.value);setSelected(undefined)}} placeholder="Self Immolation"/></label>
  {query&&<select aria-label="Пассивка" value={selected?.id??''} onChange={e=>setSelected(matches.find(r=>r.id===e.target.value))}>
   <option value="">{matches.length?'Найдено: '+matches.length:'Совпадений нет'}</option>
   {matches.map(r=><option key={r.id} value={r.id}>{r.name}{matches.some(other=>other.name===r.name&&other.id!==r.id)?' · '+r.id:''}</option>)}
  </select>}
  {selected&&estimate&&<>
   <p>{selected.recipe.map(emotionName).join(' + ')}</p>
   <button disabled={!league} onClick={()=>setRequest(n=>n+1)}>Загрузить цены Liquid Emotions</button>
   {snapshot&&<p>poe.ninja · {snapshot.source.league} · {new Date(snapshot.source.received).toLocaleString('ru')}{snapshot.source.stale?' · архивная сводка':''}</p>}
   <table className="item-differences"><thead><tr><th>Материал</th><th>Нужно</th><th>В сундуке</th><th>Докупить</th><th>Цена за единицу, Divine</th></tr></thead><tbody>
    {estimate.rows.map(row=><tr key={row.name}><td>{row.name}</td><td>{row.required}</td><td>{row.owned}</td><td>{row.missing}</td><td>{row.unitPrice===undefined?'—':format(row.unitPrice)}</td></tr>)}
   </tbody></table>
   <p>{estimate.rows.every(r=>r.missing===0)?'Все материалы есть в сундуке.':(estimate.unpriced===0?'Стоимость закупки ':'Известная часть стоимости ')+format(estimate.total)+' Divine'+(estimate.unpriced?' · без цены: '+estimate.unpriced:'')}</p>
  </>}
  {status&&<p role="status">{status}</p>}
 </section>;
}
