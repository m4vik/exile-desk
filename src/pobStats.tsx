import React,{useState} from 'react';
import {getPobGearSets,openPob} from './pob';

const labels:Record<string,string>={
 FullDPS:'Полный DPS',CombinedDPS:'Суммарный DPS основного умения',TotalDPS:'DPS попаданий',
 TotalEHP:'Эффективный запас здоровья',Life:'Здоровье',EnergyShield:'Энергетический щит',
 Armour:'Броня',Evasion:'Уклонение',FireResist:'Сопротивление огню',ColdResist:'Сопротивление холоду',
 LightningResist:'Сопротивление молнии',ChaosResist:'Сопротивление хаосу',
};
const number=(value:number)=>value.toLocaleString('ru',{maximumFractionDigits:3});

function xmlShape(node: Element | null): unknown {
 if (!node) return null;
 return [
  node.tagName,
  [...node.attributes].map(a=>[a.name,a.value]).sort(([a],[b])=>a.localeCompare(b)),
  [...node.childNodes].flatMap(child=>{
   if(child.nodeType===Node.ELEMENT_NODE)return [xmlShape(child as Element)];
   const text=child.nodeType===Node.TEXT_NODE||child.nodeType===Node.CDATA_SECTION_NODE ? child.textContent?.trim() : '';
   return text?[text]:[];
  }),
 ];
}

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
 const {active,sets}=getPobGearSets(doc);
 const activeSet=sets.find(set=>set.id===active);
 const items=doc.querySelector('PathOfBuilding > Items');
 const activeElement=[...items?.children??[]].find(child=>child.tagName==='ItemSet'&&child.getAttribute('id')===active)??items;
 const itemSettings=activeElement?.cloneNode(true) as Element | undefined;
 for(const child of itemSettings?.querySelectorAll('Item,ItemSet,Slot')??[])child.remove();
 itemSettings?.removeAttribute('title');
 const context={
  character:JSON.stringify(['className','ascendClassName','secondaryAscendClassName','level','targetVersion'].map(attr=>build.getAttribute(attr))),
  skills:JSON.stringify([build.getAttribute('mainSocketGroup'),xmlShape(doc.querySelector('PathOfBuilding > Skills'))]),
  tree:JSON.stringify(xmlShape(doc.querySelector('PathOfBuilding > Tree'))),
  config:JSON.stringify(xmlShape(doc.querySelector('PathOfBuilding > Config'))),
  gear:JSON.stringify([active,activeSet?.weaponSet,xmlShape(itemSettings??null)]),
 };
 return {title,stats,context,slots:new Map(activeSet?.slots.map(slot=>[slot.name,slot.text.replace(/\r\n/g,'\n')]))};
}

export function PobStats({baseXml}:{baseXml?:string}){
 const [before,setBefore]=useState('');
 const [after,setAfter]=useState('');
 const [error,setError]=useState('');
 const [result,setResult]=useState<Awaited<ReturnType<typeof readStats>>[]>();
 const [busy,setBusy]=useState(false);
 async function compare(){
  setBusy(true);setError('');setResult(undefined);
  try{setResult(await Promise.all([readStats(before.trim()||baseXml||''),readStats(after)]))}
  catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{setBusy(false)}
 }
 const [a,b]=result??[];
 const contextLabels={character:'персонаж или версия',skills:'умения',tree:'дерево',config:'условия расчёта',gear:'активный набор или его настройки'} as const;
 const changed=a&&b?(Object.keys(contextLabels) as (keyof typeof contextLabels)[]).filter(key=>a.context[key]!==b.context[key]):[];
 const changedSlots=a&&b?[...new Set([...a.slots.keys(),...b.slots.keys()])].filter(key=>a.slots.get(key)!==b.slots.get(key)):[];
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
  <p>В PoB2 замени предмет в выбранном слоте, сохрани билд и вставь новый экспорт. Для сравнения одной замены сохрани то же умение, дерево, набор и условия расчёта.</p>
  <div className="fields">
   <label>Экспорт до замены<textarea rows={3} disabled={busy} value={before} placeholder={baseXml?'По умолчанию используется импортированная экипировка':undefined} onChange={e=>{setBefore(e.target.value);setResult(undefined)}}/></label>
   <label>Экспорт после замены<textarea rows={3} disabled={busy} value={after} onChange={e=>{setAfter(e.target.value);setResult(undefined)}}/></label>
  </div>
  <button disabled={busy||!(before.trim()||baseXml)||!after.trim()} onClick={()=>void compare()}>Сравнить результаты PoB2</button>
  {error&&<p role="alert">{error}</p>}
  {a&&b&&<>
   <p>{a.title} → {b.title}</p>
   {changed.length>0&&<p role="status">Различаются {changed.map(key=>contextLabels[key]).join(', ')}. Дельта учитывает все изменения между экспортами.</p>}
   {changedSlots.length>0&&<p>Изменившиеся слоты активного набора · {changedSlots.join(', ')}</p>}
   {changedSlots.length===0&&<p>Изменений экипировки активного набора в экспортах не найдено.</p>}
   {changed.length===0&&changedSlots.length===1&&<p>В проверенных разделах изменился один слот, остальные параметры совпадают.</p>}
   {main.length>0&&table(main)}
   {extra.length>0&&<details><summary>Другие общие показатели · {extra.length}</summary>{table(extra)}</details>}
   {common.length===0&&<p>Общих числовых показателей в экспортах нет.</p>}
  </>}
 </details></section>;
}
