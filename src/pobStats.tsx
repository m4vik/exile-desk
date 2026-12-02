import React,{useState} from 'react';
import {openPob} from './pob';

const labels:Record<string,string>={
 FullDPS:'Полный DPS',CombinedDPS:'Суммарный DPS основного умения',TotalDPS:'DPS попаданий',
 TotalEHP:'Эффективный запас здоровья',Life:'Здоровье',EnergyShield:'Энергетический щит',
 Armour:'Броня',Evasion:'Уклонение',FireResist:'Сопротивление огню',ColdResist:'Сопротивление холоду',
 LightningResist:'Сопротивление молнии',ChaosResist:'Сопротивление хаосу',
};
const number=(value:number)=>value.toLocaleString('ru',{maximumFractionDigits:3});

async function readStats(input:string){
 const {doc,title}=await openPob(input);
 const build=doc.querySelector('PathOfBuilding > Build')!;
 const stats=new Map<string,number>();
 for(const stat of build.querySelectorAll(':scope > PlayerStat, :scope > MinionStat')){
  const name=stat.getAttribute('stat'),raw=stat.getAttribute('value');
  if(!name||!raw?.trim()||!Number.isFinite(Number(raw)))continue;
  stats.set(stat.tagName==='MinionStat'?'minion:'+name:name,Number(raw));
 }
 if(!stats.size)throw Error('Экспорт не содержит числовых результатов расчёта PoB2.');
 const config=doc.querySelector('PathOfBuilding > Config')?.outerHTML??'';
 return {title,stats,config,skill:build.getAttribute('mainSocketGroup'),version:build.getAttribute('targetVersion'),level:build.getAttribute('level')};
}

export function PobStats(){
 const [before,setBefore]=useState('');
 const [after,setAfter]=useState('');
 const [error,setError]=useState('');
 const [result,setResult]=useState<Awaited<ReturnType<typeof readStats>>[]>();
 const [busy,setBusy]=useState(false);
 async function compare(){
  setBusy(true);setError('');setResult(undefined);
  try{setResult(await Promise.all([readStats(before),readStats(after)]))}
  catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{setBusy(false)}
 }
 const [a,b]=result??[];
 const changed=a&&b&&(['title','level','skill','version','config'] as const).some(key=>a[key]!==b[key]);
 const common=a&&b?[...new Set([...Object.keys(labels),...a.stats.keys()])].filter(key=>a.stats.has(key)&&b.stats.has(key)):[];
 function table(keys:string[]){
  return <table className="item-differences"><thead><tr><th>Показатель PoB2</th><th>До</th><th>После</th><th>Разница</th></tr></thead><tbody>
   {keys.map(key=>{
    const left=a.stats.get(key)!,right=b.stats.get(key)!,delta=right-left;
    return <tr key={key}><td>{labels[key]??key.replace(/^minion:/,'Приспешник · ')}</td><td>{number(left)}</td><td>{number(right)}</td><td>{delta>0?'+':''}{number(delta)}</td></tr>;
   })}
  </tbody></table>;
 }
 const main=common.filter(key=>Object.hasOwn(labels,key)),extra=common.filter(key=>!Object.hasOwn(labels,key));
 return <section><details><summary>DPS и защита по двум экспортам PoB2</summary>
  <p>Импортируй билд до и после замены. Для оценки одной вещи сохрани одинаковые настройки расчёта и основное умение в PoB2.</p>
  <div className="fields">
   <label>Экспорт до замены<textarea rows={3} disabled={busy} value={before} onChange={e=>{setBefore(e.target.value);setResult(undefined)}}/></label>
   <label>Экспорт после замены<textarea rows={3} disabled={busy} value={after} onChange={e=>{setAfter(e.target.value);setResult(undefined)}}/></label>
  </div>
  <button disabled={busy||!before.trim()||!after.trim()} onClick={()=>void compare()}>Сравнить результаты PoB2</button>
  {error&&<p role="alert">{error}</p>}
  {a&&b&&<>
   <p>{a.title} → {b.title}</p>
   {changed&&<p role="status">В экспортах различаются параметры билда или расчёта. Дельта учитывает все изменения между версиями.</p>}
   {main.length>0&&table(main)}
   {extra.length>0&&<details><summary>Другие общие показатели · {extra.length}</summary>{table(extra)}</details>}
   {common.length===0&&<p>Общих числовых показателей в экспортах нет.</p>}
  </>}
 </details></section>;
}
