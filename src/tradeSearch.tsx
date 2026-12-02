import {UniqueRolls} from './uniqueRolls';
import React,{useEffect,useState} from 'react';
import {compareItems} from '../shared/itemComparison';
import {call,read,write} from './native';

type Link={id:string;title:string;url:string};
const key='saved-trade-searches';

export function TradeSearch({raw}:{raw:string}){
 const [league,setLeague]=useState('Standard');
 const [links,setLinks]=useState<Link[]>([]);
 const [selected,setSelected]=useState<string[]>([]);
 const [budget,setBudget]=useState('');
 const [url,setUrl]=useState('');
 const [title,setTitle]=useState('');
 const [busy,setBusy]=useState(false);
 const [ready,setReady]=useState(false);
 const [status,setStatus]=useState('');
 const heading=raw.split(/\r?\n-{4,}/)[0].split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!s.includes(':'));
 const stats=compareItems(raw,raw);
 useEffect(()=>{setSelected([])},[raw]);
 useEffect(()=>{
  let live=true;
  void Promise.all([read('league','Standard'),read<Link[]>(key,[])]).then(([l,data])=>{
   if(live){setLeague(l);setLinks(data);setReady(true)}
  },e=>{if(live)setStatus(String(e))});
  return ()=>{live=false};
 },[]);
 async function run(action:()=>Promise<unknown>){
  setBusy(true);setStatus('');
  try{await action()}catch(error){setStatus(error instanceof Error?error.message:String(error))}
  finally{setBusy(false)}
 }
 async function save(){
  const official=await call<string>('trade_link',{url,open:false});
  if(links.some(link=>link.url===official))throw Error('Эта ссылка уже сохранена.');
  const next=[{id:crypto.randomUUID(),title:title.trim(),url:official},...links];
  await write(key,next);setLinks(next);setUrl('');setTitle('');setStatus('Поиск сохранён.');
 }
 function open(url:string){void run(()=>call('trade_link',{url,open:true}))}
 function copyFilters(){
  const lines=[...heading,league,budget.trim()?'До '+budget.trim()+' Divine':'',
   ...stats.filter(stat=>selected.includes(stat.key)).map(stat=>[stat.after,stat.percent?'%':'',' ',stat.label].join(''))];
  void run(async()=>{await navigator.clipboard.writeText(lines.filter(Boolean).join('\n'));setStatus('Ориентиры скопированы.')});
 }
 return <><section><details><summary>Поиск улучшения и ссылки Trade</summary>
  <p>Лига {league}. Выбери значимые свойства текущего предмета и используй их как ориентиры для фильтров в Trade.</p>
  {stats.length>0&&<>
   {heading.length>0&&<p>{heading.join(' · ')}</p>}
   <fieldset disabled={busy} style={{border:0,padding:0}}>
    {stats.map(stat=><div className="checkrow" key={stat.key}><label>
     <input type="checkbox" checked={selected.includes(stat.key)} onChange={e=>setSelected(e.target.checked?[...selected,stat.key]:selected.filter(id=>id!==stat.key))}/>
     {stat.after}{stat.percent?'%':''} {stat.label}
    </label></div>)}
    <label>Бюджет, Divine<input inputMode="decimal" value={budget} onChange={e=>setBudget(e.target.value)}/></label>
    <button disabled={!selected.length} onClick={copyFilters}>Копировать ориентиры</button>
   </fieldset>
  </>}
  <button disabled={busy||!ready} onClick={()=>open('https://www.pathofexile.com/trade2/search/poe2/'+encodeURIComponent(league))}>Открыть Trade PoE 2 ↗</button>
  <form onSubmit={e=>{e.preventDefault();if(title.trim()&&url.trim())void run(save)}}>
   <div className="fields">
    <label>Название поиска<input value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label>Ссылка поисковой выдачи Trade<input type="url" value={url} onChange={e=>setUrl(e.target.value)}/></label>
   </div>
   <button disabled={!ready||busy||!title.trim()||!url.trim()}>Сохранить поиск</button>
  </form>
  {links.map(link=><p key={link.id}><button disabled={busy} onClick={()=>open(link.url)}>{link.title} ↗</button> <button disabled={busy} onClick={()=>{
   if(confirm('Удалить сохранённый поиск «'+link.title+'»?'))void run(async()=>{
    const next=links.filter(row=>row.id!==link.id);await write(key,next);setLinks(next);
   });
  }}>Удалить</button></p>)}
  {status&&<p role="status">{status}</p>}
 </details></section><UniqueRolls key={heading.join("|")} baseline={raw}/></>;
}
