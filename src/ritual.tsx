import React,{useEffect,useState} from 'react';
import {bestRitualPlan,type RitualReward} from '../shared/ritual';
import {loadMaterialMarket} from './materialMarket';

const format=(n:number)=>n.toLocaleString('ru',{maximumFractionDigits:6});

export function Ritual({host,token}:{host:string;token:string}){
 const [raw,setRaw]=useState('');
 const [budget,setBudget]=useState('');
 const [snapshot,setSnapshot]=useState<Awaited<ReturnType<typeof loadMaterialMarket>>>();
 const [request,setRequest]=useState(0);
 const [message,setMessage]=useState('');
 const [result,setResult]=useState<{rewards:RitualReward[];plan:ReturnType<typeof bestRitualPlan>;market:boolean}>();
 useEffect(()=>{
  if(!request)return;
  const controller=new AbortController();
  setSnapshot(undefined);setResult(undefined);setMessage('Загрузка цен…');
  void loadMaterialMarket(host,token,'Ritual',controller.signal).then(data=>{
   if(!controller.signal.aborted){setSnapshot(data);setMessage('')}
  },e=>{if(!controller.signal.aborted)setMessage(String(e))});
  return ()=>controller.abort();
 },[host,token,request]);
 function calculate(){
  setMessage('');setResult(undefined);
  const normalize=(s:string)=>s.trim().toLowerCase();
  const quotes=new Map(snapshot?.quotes.map(q=>[normalize(q.name),q.price]));
  let market=false;
  try{
   const rewards=raw.split(/\r?\n/).flatMap((line,index)=>{
    if(!line.trim())return [];
    const [name,tributeText,quantityText,priceText,...rest]=line.split('|').map(s=>s.trim());
    const tribute=Number(tributeText),quantity=quantityText?Number(quantityText):1;
    const estimate=quotes.get(normalize(name));
    const price=priceText?Number(priceText.replace(',','.')):estimate??null;
    if(!name||!tributeText||rest.length||!Number.isSafeInteger(tribute)||tribute<0||
      !Number.isSafeInteger(quantity)||quantity<1||(price!==null&&(!Number.isFinite(price*quantity)||price<0))){
     throw Error('Проверь название, Tribute, количество и цену в строке '+(index+1)+'.');
    }
    if(!priceText&&estimate!==undefined)market=true;
    return [{name,tribute,quantity,price}];
   });
   if(!budget.trim()||!rewards.length)throw Error('Укажи доступный Tribute и добавь награды.');
   if(!Number.isFinite(rewards.reduce((sum,r)=>sum+(r.price??0)*r.quantity,0)))throw Error('Сумма цен слишком велика.');
   setResult({rewards,plan:bestRitualPlan(rewards,Number(budget)),market});
  }catch(e){setMessage(e instanceof Error?e.message:String(e))}
 }
 return <section>
  <h2>Награды Ritual</h2>
  <p>Введи одну награду на строку в формате «имя | Tribute за лот | количество | цена за штуку в Divine». Количество по умолчанию — 1. Пустая цена берётся по точному имени из сводки Ritual, если совпадение найдено.</p>
  <div className="actions"><button onClick={()=>setRequest(n=>n+1)}>Загрузить цены Ritual</button>
   {snapshot&&<small>poe.ninja · {snapshot.source.league} · {new Date(snapshot.source.received).toLocaleString('ru')}{snapshot.source.stale?' · архивная сводка':''}</small>}
  </div>
  <label>Доступный Tribute<input inputMode="numeric" value={budget} onChange={e=>{setBudget(e.target.value);setResult(undefined)}}/></label>
  <label>Награды<textarea rows={7} placeholder="Omen of Whittling | 4000 | 1" value={raw} onChange={e=>{setRaw(e.target.value);setResult(undefined)}}/></label>
  <button onClick={calculate}>Подобрать покупки</button>
  {message&&<p role="status">{message}</p>}
  {result&&<>
   <p>Подобранный набор · {format(result.plan.tribute)} Tribute · {format(result.plan.value)} Divine{result.market?' по сводке и введённым ценам':''}.</p>
   <table className="item-differences"><thead><tr><th>Награда</th><th>Tribute</th><th>Стоимость, Divine</th><th>В наборе</th></tr></thead><tbody>
    {result.rewards.map((reward,index)=><tr key={index}><td>{reward.name} × {reward.quantity}</td><td>{format(reward.tribute)}</td>
     <td>{reward.price===null?'Нет оценки':format(reward.price*reward.quantity)}</td><td>{result.plan.indices.includes(index)?'Да':'—'}</td></tr>)}
   </tbody></table>
  </>}
 </section>;
}
