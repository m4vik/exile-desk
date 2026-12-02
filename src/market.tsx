import {TradeJournal} from './tradeJournal';
import React,{useEffect,useState} from 'react';
import {convertAmount,flip,type Market,type Pair,type Point} from '../shared/market';
import {read,write} from './native';
const fmt=(n:number)=>n.toLocaleString('ru',{maximumFractionDigits:4});
const known:Record<string,string>={CurrencyModValues:'Divine Orb',CurrencyRerollRare:'Chaos Orb',CurrencyAddModToRare:'Exalted Orb',CurrencyUpgradeToUnique:'Orb of Chance',CurrencyRerollUnique:'Vaal Orb'};
function name(id:string){const tail=id.split('/').pop()??id;return known[tail]??tail.replace(/([a-z])([A-Z])/g,'$1 $2')}
const pairKey=(p:Pick<Pair,'base'|'quote'>)=>p.base+'|'+p.quote;
function Chart({points}:{points:Point[]}){
 if(!points.length)return <p>За выбранный период обменов нет.</p>;
 const lo=Math.min(...points.map(p=>p.rate)),hi=Math.max(...points.map(p=>p.rate)),end=points.at(-1)!.hour,start=end-23*3600;
 const x=(h:number)=>12+(h-start)/82800*476,y=(v:number)=>90-(v-lo)/(hi-lo||1)*75;
 const maxVol=Math.max(...points.map(p=>p.baseVolume));
 return <><svg viewBox="0 0 500 135" role="img" aria-label="Почасовой курс и проторгованный объём">{[20,55,90].map(v=><line key={v} x1="0" x2="500" y1={v} y2={v} stroke="#303640"/>)}{points.map((p,i)=><g key={p.hour}><title>{new Date(p.hour*1000).toLocaleString()} · {fmt(p.rate)} · объём {fmt(p.baseVolume)}</title>{i>0&&p.hour-points[i-1].hour===3600&&<line stroke="#a8e8bb" strokeWidth="2" x1={x(points[i-1].hour)} y1={y(points[i-1].rate)} x2={x(p.hour)} y2={y(p.rate)}/>}<circle cx={x(p.hour)} cy={y(p.rate)} r="2.5" fill="#a8e8bb"/><rect x={x(p.hour)-4} y={131-p.baseVolume/maxVol*25} width="8" height={p.baseVolume/maxVol*25} fill="#597b65"/></g>)}</svg><small>Курс {fmt(lo)} — {fmt(hi)}　·　столбцы: объём базовой валюты</small></>
}
export function MarketPage({host,token}:{host:string;token:string}){
 const [leagues,setLeagues]=useState<string[]>([]),[league,setLeague]=useState(''),[pair,setPair]=useState(''),[filter,setFilter]=useState('');
 const [amount,setAmount]=useState('1');
 const [data,setData]=useState<Market>(),[msg,setMsg]=useState(''),[retry,setRetry]=useState(0),[rev,setRev]=useState(false),[fav,setFav]=useState<string[]>([]);
 const [values,setValues]=useState(['','','1','0','5','','0']),[records,setRecords]=useState<string[]>([]);
 const request=async<T,>(path:string,signal:AbortSignal):Promise<T>=>{const res=await fetch(host+path,{headers:token?{Authorization:'Bearer '+token}:{},signal});if(!res.ok)throw Error('HTTP '+res.status);return res.json()};
 useEffect(()=>{const controller=new AbortController();const {signal}=controller;
   (async()=>{const ls=await read<string[]>('leagues:'+host,[]);let live=ls;
     try{live=await request<string[]>('/v1/leagues',signal);if(live.length)await write('leagues:'+host,live);else throw Error('Сервер загружает архив')}catch(e){if(!signal.aborted)setMsg(String(e)+' · последняя копия')}
     const previous=await read('league','');if(!signal.aborted){setLeagues(live);setLeague(live.includes(previous)?previous:live[0]??'');setRecords(await read('trades',[]));setFav(await read('watch',[]))}
   })().catch(e=>!signal.aborted&&setMsg(String(e)));return()=>controller.abort();
 },[host,token,retry]);
 useEffect(()=>{if(!league)return;const controller=new AbortController();const {signal}=controller;
   setData(undefined);const key='market:'+host+':'+league+':'+pair+':'+rev;
   (async()=>{const pieces=pair.split('|');const query=new URLSearchParams({league});if(pieces.length===2){query.set('base',pieces[rev?1:0]);query.set('quote',pieces[rev?0:1])}
     let result:Market;
     try{result=await request<Market>('/v1/market?'+query,signal);if(signal.aborted)return;await write(key,result);setMsg('')}
     catch(e){if(signal.aborted)return;const cache=await read<Market|null>(key,null);setMsg(String(e)+(cache?' · сохранённый снимок':' · нет соединения'));if(!cache)return;result=cache}
     if(signal.aborted)return;setData(result);
     if(!pair&&result.pairs.length){const saved=await read('pair:'+league,'');if(signal.aborted)return;const initial=result.pairs.find(p=>pairKey(p)===saved)??result.pairs.find(p=>[p.base,p.quote].every(v=>['Divine Orb','Exalted Orb'].includes(name(v))))??result.pairs[0];setPair(pairKey(initial))}
   })().catch(e=>!signal.aborted&&setMsg(String(e)));return()=>controller.abort();
 },[league,pair,host,token,rev,retry]);
 const selected=pair.split('|');const base=name(selected[rev?1:0]??''),quote=name(selected[rev?0:1]??'');
 const [buy,sell,qty,cost,drop,depth,gold]=values.map(Number),calc=flip(buy,sell,qty,cost,drop,values[5]===''?null:depth);
 const sample=data?.points.at(-1);const p=data?.league===league && sample?.base===selected[rev?1:0] && sample?.quote===selected[rev?0:1]?sample:undefined;const equivalent=p?convertAmount(amount,p.rate):null;const favId=league+'|'+pair;
 function save<T>(key:string,v:T){void write(key,v).catch(e=>setMsg(String(e)))}
 const shown=(data?.pairs??[]).filter(p=>[name(p.base),name(p.quote)].join(' ').toLowerCase().includes(filter.toLowerCase())).sort((a,b)=>Number(fav.includes(league+'|'+pairKey(b)))-Number(fav.includes(league+'|'+pairKey(a))));
 const movers=(data?.league===league?data.pairs:[]).filter(p=>p.previousRate&&p.previousRate>0).map(p=>({pair:p,change:100*(p.rate/p.previousRate!-1)})).sort((a,b)=>Math.abs(b.change)-Math.abs(a.change)).slice(0,12);
 function selectPair(p:Pair){setPair(pairKey(p));setRev(false);setValues(['','','1','0','5','','0']);save('pair:'+league,pairKey(p))} return <><div className="actions"><select aria-label="Лига" value={league} onChange={e=>{setLeague(e.target.value);setPair('');setValues(['','','1','0','5','','0']);save('league',e.target.value)}}>{leagues.map(l=><option key={l}>{l}</option>)}</select><button onClick={()=>setRetry(retry+1)}>Обновить</button><small>GGG Currency Exchange</small></div>{msg&&<p role="status">{msg}</p>}
 <section><details><summary>Тепловая карта · изменение за час</summary><p>До 12 пар с наибольшим изменением среднего курса между двумя соседними часами.</p><div className="heatmap">{movers.map(({pair:p,change})=><button key={pairKey(p)} className={change>0?"gain":change<0?"loss":""} onClick={()=>selectPair(p)}><strong>{change>0?"+":""}{fmt(change)}%</strong><span>{name(p.base)} / {name(p.quote)}</span><small>{fmt(p.previousRate!)} → {fmt(p.rate)}</small></button>)}</div>{!movers.length&&<p>Нет сопоставимых данных за два соседних часа.</p>}</details></section><div className="marketgrid"><section><h2>Валютные пары</h2><input placeholder="Найти валюту" value={filter} onChange={e=>setFilter(e.target.value)}/><div className="pairlist">{shown.map(p=><button key={pairKey(p)} className={pairKey(p)===pair?'chosen':''} onClick={()=>selectPair(p)}>{fav.includes(league+'|'+pairKey(p))?'★ ':''}{name(p.base)} <small>/ {name(p.quote)}</small></button>)}</div></section>
 <section><small>Исполненные обмены · 24 часа</small><h2>{base||'Выбери пару'} {quote&&' / '+quote}</h2><div className="metric">{p?fmt(p.rate):'—'}</div><small>{quote} за 1 {base}</small><label>Конвертер · сумма в {base}<input inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} /></label><output aria-live="polite">{equivalent===null?"—":"≈ "+fmt(equivalent)+" "+quote}</output><Chart points={p?data?.points??[]:[]}/>{p&&<p>Последний час торгов: {new Date(p.hour*1000).toLocaleString('ru')}<br/>Оборот за период: {fmt(data!.points.reduce((a,p)=>a+p.baseVolume,0))} {base}</p>}<div className="actions"><button disabled={!pair} onClick={()=>{setRev(!rev);setValues(['','','1','0','5','','0'])}}>⇄ Направление</button><button disabled={!pair} onClick={()=>{const v=fav.includes(favId)?fav.filter(x=>x!==favId):[...fav,favId];setFav(v);save('watch',v)}}>{fav.includes(favId)?'★ В избранном':'☆ В избранное'}</button></div></section></div>
 <section><h2>Расчёт сделки</h2><div className="fields">{['Покупка за единицу','Продажа за единицу','Количество','Расходы в валюте','Снижение цены, %','Спрос по этой цене','Золото'].map((label,i)=><label key={label}>{label}<input type="number" step="any" min="0" value={values[i]} placeholder={i===5?'Неизвестно':'0'} onChange={e=>setValues(values.map((v,j)=>j===i?e.target.value:v))}/></label>)}</div>
 {calc&&<><p>Прибыль <strong>{fmt(calc.net)} {quote}</strong>　·　безубыточность {fmt(calc.breakEven)}　·　при снижении {fmt(calc.stress)}<br/>Запас {fmt(calc.margin*100)}%　·　{calc.remaining===null?'Спрос не указан':'Остаток '+fmt(calc.remaining)+' '+base}　·　золото {fmt(gold)}</p><button disabled={!p} onClick={()=>{const next=[new Date().toLocaleString()+' · '+league+' · '+base+' / '+quote+' · '+qty+' × '+buy+' → '+sell+' · итог '+fmt(calc.net)+' · золото '+gold,...records];setRecords(next);save('trades',next)}}>Сохранить расчёт</button></>}</section>
 <TradeJournal league={league} draft={calc&&league&&base&&quote&&Number.isSafeInteger(qty)&&Number.isFinite(buy*qty+cost)&&Number.isFinite(calc.net)&&Number.isFinite(gold)&&gold>=0?{league,base,quote,quantity:qty,buy,sell,cost,gold}:null}/>
 {records.length>0&&<section><h2>Журнал расчётов</h2>{records.slice(0,30).map((r,i)=><p key={i}>{r}</p>)}</section>}</>
}
