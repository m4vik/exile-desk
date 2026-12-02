import {CurrencyIcon} from './currencyArt';
import React,{useEffect,useRef,useState} from 'react';
import {read,write} from './native';
import {addSale,positionResult,type TradePlan,type TradePosition,type TradeSale} from '../shared/tradeJournal';

const money=(amount:number)=>amount.toLocaleString('ru',{maximumFractionDigits:6});
const key='trade-positions';
const parse=(text:string)=>Number(text.trim().replace(',','.'));

function Position({value,busy,onSale}:{value:TradePosition;busy:boolean;onSale:(sale:TradeSale)=>Promise<void>}){
 const [quantity,setQuantity]=useState('');
 const [price,setPrice]=useState('');
 const [cost,setCost]=useState('');
 const [error,setError]=useState('');
 const result=positionResult(value);
 const exchange=value.exchange;
 const buyCurrency=exchange?.buyCurrency??value.quote;
 return <details>
  <summary><CurrencyIcon id={value.base} /> {value.base} / <CurrencyIcon id={value.quote} /> {value.quote} · {value.league} · {new Date(value.at).toLocaleString('ru')}</summary>
  <p>В позиции {money(result.remaining)} из {money(value.quantity)} {value.base}. Плановая прибыль {money(result.target)} {value.quote}.</p>
  <p>Покупка по {money(value.buy)} {buyCurrency} за единицу · расходы {money(value.cost)} {buyCurrency} · золото {money(value.gold)}.</p>
  {exchange&&<p>На момент расчёта 1 Divine Orb = {money(exchange.exaltedPerDivine)} Exalted Orb · {
   exchange.source==='manual'?'ручной курс':exchange.source==='demo'?'демо-сводка':'GGG Currency Exchange'
  }{exchange.hour!==undefined?' · '+new Date(exchange.hour*1000).toLocaleString('ru'):''}.</p>}
  <p>Реализовано {money(result.realized)} {value.quote} с учётом себестоимости проданной части и расходов на её продажу.</p>
  {value.sales.map((sale,i)=><p key={i}>{new Date(sale.at).toLocaleString('ru')} · {sale.quantity} × {money(sale.price)} {value.quote} · расходы {money(sale.cost)}</p>)}
  {result.remaining>0&&<form onSubmit={event=>{
   event.preventDefault();setError('');
   void onSale({quantity:parse(quantity),price:parse(price),cost:parse(cost),at:Date.now()})
    .then(()=>{setQuantity('');setPrice('');setCost('')}).catch(e=>setError(e instanceof Error?e.message:String(e)));
  }}>
   <div className="fields">
    <label>Продано<input inputMode="numeric" required value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
    <label>Фактическая цена за единицу, {value.quote}<input inputMode="decimal" required value={price} onChange={e=>setPrice(e.target.value)}/></label>
    <label>Расходы на эту продажу, {value.quote}<input inputMode="decimal" value={cost} onChange={e=>setCost(e.target.value)}/></label>
   </div>
   <button disabled={busy}>Записать продажу</button>
  </form>}
  {error&&<p role="alert">{error}</p>}
 </details>;
}

export function TradeJournal({draft,league}:{draft:TradePlan|null;league:string}){
 const [positions,setPositions]=useState<TradePosition[]>([]);
 const [ready,setReady]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const saving=useRef(false);
 useEffect(()=>{
  let live=true;
  void read<TradePosition[]>(key,[]).then(data=>{if(live){setPositions(data);setReady(true)}},e=>{if(live)setError(String(e))});
  return ()=>{live=false};
 },[]);

 async function save(next:TradePosition[]){
  if(!ready||saving.current)throw Error('Журнал ещё сохраняется.');
  saving.current=true;setBusy(true);
  try{await write(key,next);setPositions(next)}
  finally{saving.current=false;setBusy(false)}
 }
 const visible=positions.filter(position=>position.league===league);
 return <section>
  <h2>Позиции и продажи</h2>
  <button disabled={!draft||!ready||busy} onClick={()=>{
   if(!draft)return;
   setError('');
   void save([{...draft,id:crypto.randomUUID(),at:Date.now(),sales:[]},...positions]).catch(e=>setError(String(e)));
  }}>Записать покупку из расчёта</button>
  {visible.map(position=><Position key={position.id} value={position} busy={busy} onSale={async sale=>{
   const updated=addSale(position,sale);
   await save(positions.map(row=>row.id===position.id?updated:row));
  }}/>)}
  {ready&&!visible.length&&<p>Покупок в этой лиге пока нет.</p>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}

