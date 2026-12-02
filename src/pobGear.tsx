import React,{useEffect,useState} from 'react';
import {read,write} from './native';
import {readPobGear,type PobGear} from './pob';
import {ItemComparison} from './itemComparison';
import {PobStats} from './pobStats';

export function PobGearPanel({candidate}:{candidate:string}){
 const [input,setInput]=useState('');
 const [gear,setGear]=useState<PobGear|null>(null);
 const [setId,setSetId]=useState('');
 const [slotName,setSlotName]=useState('');
 const [ready,setReady]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 function show(data:PobGear|null){
  setGear(data);setSetId(data?.active??'');setSlotName('');
 }
 useEffect(()=>{
  let live=true;
  void read<PobGear|null>('pob-gear',null).then(data=>{if(live){show(data);setReady(true)}},e=>{if(live)setError(String(e))});
  return ()=>{live=false};
 },[]);
 async function load(){
  setBusy(true);setError('');
  try{const data=await readPobGear(input);await write('pob-gear',data);show(data);setInput('')}
  catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{setBusy(false)}
 }
 const set=gear?.sets.find(s=>s.id===setId)??gear?.sets[0];
 const slot=set?.slots.find(s=>s.name===slotName)??set?.slots[0];
 return <>
  <section><h2>Экипировка из PoB2</h2>
   <label>Код экспорта или XML<textarea rows={3} value={input} onChange={e=>setInput(e.target.value)}/></label>
   <button disabled={!ready||busy||!input.trim()} onClick={()=>void load()}>Импортировать экипировку</button>
   {error&&<p role="alert">{error}</p>}
   {gear&&set&&slot&&<>
    <p>{gear.title}</p>
    <div className="fields">
     <label>Набор экипировки<select value={set.id} onChange={e=>{setSetId(e.target.value);setSlotName('')}}>{gear.sets.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
     <label>Слот PoB2<select value={slot.name} onChange={e=>setSlotName(e.target.value)}>{set.slots.map(s=><option key={s.name}>{s.name}</option>)}</select></label>
    </div>
    <details><summary>Текст предмета из PoB2</summary><pre>{slot.text}</pre></details>
    {!candidate.trim()&&<p>Вставь найденный предмет в поле выше, чтобы сравнить его с этим слотом.</p>}
   </>}
  </section>
  {slot&&candidate.trim()&&<ItemComparison baseline={slot.text} candidate={candidate} title={'Сравнение со слотом '+slot.name}/>}
  <PobStats/>
 </>;
}
