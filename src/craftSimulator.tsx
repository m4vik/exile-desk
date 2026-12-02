import React,{useEffect,useState} from 'react';
import {craftOutcomes,readAffixes,rollCraft,type CraftItem,type Entry,type Operation,type Side} from '../shared/craftSimulation';
import {read,write} from './native';
import {readCraftPool,type CraftPool} from '../shared/craftPool';

type Step={item:CraftItem;label:string};
type Branch={name:string;steps:Step[]};
type Project={pool:Entry[];poolInfo?:Omit<CraftPool,'entries'>;branches:Branch[];branch:number;step:number};
const key='craft-simulator';
const operations={exalt:'Exalted Orb',augment:'Orb of Augmentation',annul:'Orb of Annulment',regal:'Regal Orb',chaos:'Chaos Orb'};

export function CraftSimulator(){
 const [project,setProject]=useState<Project|null>(null);
 const [ready,setReady]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [base,setBase]=useState('');
 const [level,setLevel]=useState('');
 const [imported,setImported]=useState<CraftPool>();
 const [kind,setKind]=useState('rare');
 const [mods,setMods]=useState('');
 const [pool,setPool]=useState('');
 const [operation,setOperation]=useState<Operation>('exalt');
 const [side,setSide]=useState<Side|''>('');
 useEffect(()=>{
  let live=true;
  void read<Project|null>(key,null).then(data=>{if(live){setProject(data);setReady(true)}},e=>{if(live)setError(String(e))});
  return ()=>{live=false};
 },[]);
 async function save(next:Project){
  setBusy(true);setError('');
  try{await write(key,next);setProject(next)}
  catch(e){setError(String(e))}
  finally{setBusy(false)}
 }
 function create(){
  try{
   const rarity=kind.startsWith('magic')?'magic':'rare';
   const rareLimit=kind.endsWith('jewel')?2:3,limit=rarity==='magic'?1:rareLimit;
   const affixes=readAffixes(mods,false);
   const name=imported?.base??base.trim();
   if(!name)throw Error('Укажи название базы.');
   const itemLevel=level.trim()?Number(level):undefined;
   if((imported&&itemLevel===undefined)||(itemLevel!==undefined&&(!Number.isSafeInteger(itemLevel)||itemLevel<1||itemLevel>100)))throw Error('Укажи уровень предмета от 1 до 100.');
   if(new Set(affixes.map(mod=>mod.group)).size!==affixes.length||
     (['prefix','suffix'] as const).some(s=>affixes.filter(mod=>mod.side===s).length>limit))throw Error('Проверь лимиты слотов и уникальность групп.');
   const initial:Step={item:{name,rarity,limit,rareLimit,level:itemLevel,mods:affixes},label:'Исходный предмет'};
   const poolInfo=imported?{base:imported.base,patch:imported.patch,source:imported.source}:undefined;
   void save({pool:imported?.entries??readAffixes(pool,true),poolInfo,branches:[{name:'Основная ветка',steps:[initial]}],branch:0,step:0});
  }catch(e){setError(e instanceof Error?e.message:String(e))}
 }
 const branch=project?.branches[project.branch];
 const step=branch&&project?branch.steps[project.step]:undefined;
 const outcomes=step?craftOutcomes(step.item,operation,project!.pool,side||undefined):[];
 const total=outcomes.reduce((sum,entry)=>sum+entry.weight,0);
 function roll(){
  if(!project||!branch)return;
  const result=rollCraft(outcomes,Math.random());
  if(!result)return;
  const change=result.removed?'− '+result.removed.name+' / + '+result.mod.name:result.mod.name;
  const steps=[...branch.steps.slice(0,project.step+1),{item:result.item,label:operations[operation]+' · '+change}];
  const diverged=project.step<branch.steps.length-1;
  const branches=diverged?[...project.branches,{name:'Вариант '+(project.branches.length+1),steps}]:project.branches.map((b,i)=>i===project.branch?{...b,steps}:b);
  void save({...project,branches,branch:diverged?branches.length-1:project.branch,step:steps.length-1});
 }
 return <section><details><summary>Симулятор крафта</summary>
  <p>Укажи явные модификаторы и пул для своей базы. Веса определяют шансы внутри введённого пула. Annulment выбирает среди незаблокированных строк модели с равным весом.</p>
  <fieldset disabled={!ready||busy} style={{border:0,padding:0,margin:0}}>
   <details open={!project}><summary>Настройка базы и пула</summary>
    <div className="fields">
     <label>База<input readOnly={!!imported} value={imported?.base??base} onChange={e=>setBase(e.target.value)}/></label>
     <label>Уровень предмета<input type="number" min={1} max={100} value={level} onChange={e=>setLevel(e.target.value)}/></label>
     <label>Редкость и слоты<select value={kind} onChange={e=>setKind(e.target.value)}><option value="rare">Редкая экипировка · 3 + 3</option><option value="jewel">Редкий самоцвет · 2 + 2</option><option value="magic">Магическая экипировка · 1 + 1</option><option value="magic-jewel">Магический самоцвет · 1 + 1</option></select></label>
    </div>
    <label>Модификаторы предмета · сторона | группа | название | lock
     <textarea rows={3} placeholder="prefix | life | Maximum Life" value={mods} onChange={e=>setMods(e.target.value)}/></label>
    {!imported&&<label>Пул добавления · сторона | группа | название | вес
     <textarea rows={4} placeholder="suffix | cold_res | Cold Resistance | 1000" value={pool} onChange={e=>setPool(e.target.value)}/></label>}
    <div className="actions">
     <label className="file">Импорт пула JSON<input type="file" accept=".json" onChange={e=>{
      const file=e.target.files?.[0];e.target.value='';
      if(file)void file.text().then(text=>{setImported(readCraftPool(text));setError('')}).catch(err=>setError(err instanceof Error?err.message:String(err)));
     }}/></label>
     {imported&&<button onClick={()=>setImported(undefined)}>Вернуться к ручному пулу</button>}
    </div>
    {imported&&<p>{imported.patch} · {imported.source} · {imported.entries.length} модификаторов</p>}
    <details><summary>Формат файла пула</summary>
     <pre>{JSON.stringify({format:'exile-desk-craft-pool-v1',base:'Название базы',patch:'Версия игры',source:'Источник весов',entries:[{side:'suffix',group:'cold_res',name:'Cold Resistance',weight:1000,minLevel:12}]},null,2)}</pre>
    </details>
    <p>Сторона — prefix или suffix. Пометь строку lock, если этот модификатор нельзя удалять.</p>
    <button onClick={()=>{if(!project||confirm('Заменить текущую симуляцию со всеми ветками?'))create()}}>Создать виртуальный предмет</button>
   </details>
   {project&&branch&&step&&<>
    <h2>{step.item.name}</h2>
    {step.item.level!==undefined&&<p>Уровень предмета {step.item.level}</p>}
    {project.poolInfo&&<p>Пул {project.poolInfo.patch} · {project.poolInfo.source}</p>}
    <p>Префиксы {step.item.mods.filter(m=>m.side==='prefix').length} / {step.item.limit} · суффиксы {step.item.mods.filter(m=>m.side==='suffix').length} / {step.item.limit}</p>
    <ul>{step.item.mods.map((mod,index)=><li key={index}>{mod.side==='prefix'?'Префикс':'Суффикс'} · {mod.name}{mod.protected?' · защищён':''}</li>)}</ul>
    <div className="fields">
     <label>Ветка<select value={project.branch} onChange={e=>{const n=Number(e.target.value);void save({...project,branch:n,step:project.branches[n].steps.length-1})}}>{project.branches.map((b,i)=><option key={i} value={i}>{b.name}</option>)}</select></label>
     <label>Шаг<select value={project.step} onChange={e=>void save({...project,step:Number(e.target.value)})}>{branch.steps.map((s,i)=><option key={i} value={i}>{i} · {s.label}</option>)}</select></label>
     <label>Валюта<select value={operation} onChange={e=>setOperation(e.target.value as Operation)}>{Object.entries(operations).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
     <label>{operation==='chaos'?'Сторона удаления':'Сторона операции'}<select value={side} onChange={e=>setSide(e.target.value as Side|'')}><option value="">Обе стороны</option><option value="prefix">Только префиксы</option><option value="suffix">Только суффиксы</option></select></label>
    </div>
    {operation==='chaos'&&<p>Модель Chaos выбирает доступный модификатор для удаления с равным весом и затем добавляет модификатор по весам пула. Освободившаяся группа снова доступна.</p>}
    {outcomes.length>0&&<details><summary>Исходы и шансы в модели · {outcomes.length}</summary><ul>{outcomes.map(({mod,removed,weight},i)=><li key={i}>{removed?'− '+removed.name+' / + ':''}{mod.name} · {(weight/total).toLocaleString('ru',{style:'percent',maximumFractionDigits:3})}</li>)}</ul></details>}
    {outcomes.length===0&&<p>Для предмета и выбранной валюты нет доступных исходов.</p>}
    <button disabled={!outcomes.length||!Number.isFinite(total)} onClick={roll}>{project.step<branch.steps.length-1?'Применить и создать ветку':'Применить в симуляции'}</button>
   </>}
  </fieldset>
  {error&&<p role="alert">{error}</p>}
 </details></section>;
}
