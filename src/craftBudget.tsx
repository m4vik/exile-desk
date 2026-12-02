import React,{useEffect,useState} from 'react';
import {stashValue,type Holding} from '../shared/stash';
import type {QuoteSource,MaterialQuote} from '../shared/materialPrices';
import {loadMaterialMarket,materialCategories,type MaterialCategory} from './materialMarket';

export type BudgetRow=Holding & {quote?:QuoteSource};

export function CraftBudget({rows,onChange,host,token}:{rows:BudgetRow[];onChange:(rows:BudgetRow[])=>void;host:string;token:string}){
 const [name,setName]=useState('');
 const [quantity,setQuantity]=useState('1');
 const [price,setPrice]=useState('');
 const [editing,setEditing]=useState<string>();
 const [error,setError]=useState('');
 const [category,setCategory]=useState<MaterialCategory>('Currency');
 const [quotes,setQuotes]=useState<MaterialQuote[]>([]);
 const [source,setSource]=useState<QuoteSource>();
 const [usedQuote,setUsedQuote]=useState<QuoteSource>();
 const [marketStatus,setMarketStatus]=useState('');
 const [request,setRequest]=useState(0);
 const {total,missing}=stashValue(rows);
 const format=(value:number)=>value.toLocaleString('ru',{maximumFractionDigits:6});

 useEffect(()=>{
  if(!request)return;
  const controller=new AbortController();
  setMarketStatus('Загрузка цен…');setQuotes([]);setSource(undefined);
  void (async()=>{
   const {quotes,source}=await loadMaterialMarket(host,token,category,controller.signal);
   if(controller.signal.aborted)return;
   setQuotes(quotes);setSource(source);setMarketStatus('');
  })().catch(e=>{if(!controller.signal.aborted)setMarketStatus(String(e))});
  return ()=>controller.abort();
 },[request,category,host,token]);

 function clear(){
  setName('');setQuantity('1');setPrice('');setEditing(undefined);setUsedQuote(undefined);setError('');
 }
 function submit(event:React.FormEvent){
  event.preventDefault();
  const count=Number(quantity);
  const cost=price.trim()?Number(price.replace(',','.')):null;
  if(!name.trim()||!Number.isSafeInteger(count)||count<1||
    (cost!==null&&(!Number.isFinite(cost*count)||cost<0))){
   setError('Укажи название, целое количество и цену от нуля или оставь цену пустой.');return;
  }
  const row={id:editing??crypto.randomUUID(),name:name.trim(),quantity:count,price:cost,quote:usedQuote};
  const next=editing?rows.map(item=>item.id===editing?row:item):[...rows,row];
  if(!Number.isFinite(stashValue(next).total)){setError('Сумма слишком велика.');return}
  onChange(next);clear();
 }

 return <section>
  <h2>Смета крафта</h2>
  <p>Известная стоимость <strong>{format(total)} Divine</strong>{missing.length>0&&' · без цены: '+missing.length}</p>
  {rows.map(row=><div className="checkrow" key={row.id}>
   <p>{row.name} × {row.quantity} · {row.price===null?'Цена неизвестна':format(row.quantity*row.price)+' Divine'}{row.quote&&<><br/><small>poe.ninja · {row.quote.league} · {new Date(row.quote.received).toLocaleString('ru')}{row.quote.stale?' · архивная сводка':''}</small></>}</p>
   <div>
    <button onClick={()=>{setEditing(row.id);setName(row.name);setQuantity(String(row.quantity));setPrice(row.price===null?'':String(row.price));setUsedQuote(row.quote);setError('')}}>Изменить</button>
    <button aria-label={'Убрать '+row.name+' из сметы'} onClick={()=>{onChange(rows.filter(item=>item.id!==row.id));if(editing===row.id)clear()}}>×</button>
   </div>
  </div>)}
  <form onSubmit={submit}>
   <div className="fields">
    <label>Материал<input value={name} onChange={event=>{setName(event.target.value);setUsedQuote(undefined)}}/></label>
    <label>Количество<input inputMode="numeric" value={quantity} onChange={event=>setQuantity(event.target.value)}/></label>
    <label>Цена за единицу, Divine<input inputMode="decimal" value={price} onChange={event=>{setPrice(event.target.value);setUsedQuote(undefined)}}/></label>
   </div>
   <button disabled={!name.trim()}>{editing?'Применить изменения':'Добавить материал'}</button>
   {editing&&<button type="button" onClick={clear}>Отмена</button>}
  </form>
  <div className="actions">
   <select aria-label="Категория материала" value={category} onChange={event=>{setSource(undefined);setQuotes([]);setCategory(event.target.value as MaterialCategory)}}>{Object.entries(materialCategories).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>
   <button onClick={()=>setRequest(n=>n+1)}>Загрузить цены</button>
   {source&&<select aria-label="Материал из рыночной сводки" value="" onChange={event=>{
    if(!event.target.value)return;
    const quote=quotes[Number(event.target.value)];
    setName(quote.name);setPrice(String(quote.price));setUsedQuote(source);
   }}><option value="">Выбрать материал по цене poe.ninja</option>{quotes.map((quote,index)=>
    <option key={index} value={index}>{quote.name} · {format(quote.price)} Divine</option>
   )}</select>}
  </div>
  {source&&<p>poe.ninja · {source.league} · получено {new Date(source.received).toLocaleString('ru')}{source.stale?' · архивная сводка':''}</p>}
  {marketStatus&&<p role="status">{marketStatus}</p>}
  {error&&<p role="alert">{error}</p>}
 </section>
}
