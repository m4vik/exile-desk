import React,{useEffect,useMemo,useRef,useState} from 'react';
import {baseTypeRule,filterRules,previewStyle} from '../shared/lootFilter';
import {read,write} from './native';
import {FilterMarket} from './filterMarket';

type Revision={name:string;source:string;at:number};
const historyKey='loot-filter-history';
const starter:Revision={name:'ExileDesk.filter',source:'Show\n',at:0};

export function LootFilter({host,token}:{host:string;token:string}){
 const [history,setHistory]=useState<Revision[]>([]);
 const [draft,setDraft]=useState(starter);
 const [selected,setSelected]=useState(0);
 const [action,setAction]=useState<'Show'|'Hide'>('Show');
 const [base,setBase]=useState('');
 const [ready,setReady]=useState(false);
 const [busy,setBusy]=useState(false);
 const [status,setStatus]=useState('');
 const inFlight=useRef(false);
 const rules=useMemo(()=>filterRules(draft.source),[draft.source]);
 const rule=rules[selected];
 useEffect(()=>{
  let live=true;
  void read<Revision[]>(historyKey,[]).then(data=>{
   if(!live)return;
   setHistory(data);setDraft(data[0]??starter);setReady(true);
  },error=>{if(live)setStatus(String(error))});
  return ()=>{live=false};
 },[]);

 async function save(){
  if(!ready||inFlight.current)return;
  if(!draft.name.trim()||!draft.source.trim()){setStatus('Введи имя файла и текст фильтра.');return}
  if(history[0]?.name===draft.name&&history[0].source===draft.source){setStatus('Эта версия уже сохранена.');return}
  inFlight.current=true;setBusy(true);
  const next=[{...draft,at:Date.now()},...history];
  try{await write(historyKey,next);setHistory(next);setStatus('Версия сохранена.')}
  catch(error){setStatus(String(error))}
  finally{inFlight.current=false;setBusy(false)}
 }
 function download(){
  const name=draft.name.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/\.filter$/i,'');
  const url=URL.createObjectURL(new Blob([draft.source],{type:'text/plain;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;link.download=(name||'ExileDesk')+'.filter';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 function restore(revision:Revision){
  setDraft(revision);setSelected(0);setStatus('Версия открыта в редакторе. Сохрани или скачай её.');
 }
 return <>
  <section>
   <h2>Лут-фильтр</h2>
   <fieldset disabled={!ready||busy} style={{border:0,margin:0,padding:0}}>
    <label>Имя файла<input value={draft.name} onChange={event=>setDraft({...draft,name:event.target.value})}/></label>
    <label>Текст фильтра<textarea rows={15} spellCheck={false} value={draft.source} onChange={event=>{setDraft({...draft,source:event.target.value});setSelected(0)}}/></label>
    <div className="actions">
     <label className="file">Открыть .filter<input type="file" accept=".filter,text/plain" onChange={event=>{
      const file=event.target.files?.[0];event.target.value='';
      if(file)void file.text().then(source=>restore({name:file.name,source,at:0}),error=>setStatus(String(error)));
     }}/></label>
     <button onClick={()=>void save()}>Сохранить версию</button>
     <button disabled={!draft.source.trim()} onClick={download}>Скачать .filter</button>
    </div>
    <form onSubmit={event=>{
     event.preventDefault();
     try{
      const block=baseTypeRule(action,base);
      setDraft({...draft,source:block+'\n'+draft.source.replace(/^\uFEFF/,'')});setBase('');setSelected(0);setStatus('Правило добавлено в начало фильтра.');
     }catch(error){setStatus(error instanceof Error?error.message:String(error))}
    }}>
     <div className="fields">
      <label>Действие<select value={action} onChange={event=>setAction(event.target.value==='Hide'?'Hide':'Show')}><option value="Show">Показать</option><option value="Hide">Скрыть</option></select></label>
      <label>Точное имя базы в игре<input value={base} onChange={event=>setBase(event.target.value)} placeholder="Divine Orb"/></label>
     </div>
     <button disabled={!base.trim()}>Добавить правило сверху</button>
    </form>
   </fieldset>
   {status&&<p role="status">{status}</p>}
  </section>
  <FilterMarket host={host} token={token} source={draft.source} onApply={source=>{setDraft({...draft,source});setSelected(0)}}/>
  <section>
   <h2>Предпросмотр блока</h2>
   {rules.length>0?<select aria-label="Блок фильтра" value={selected} onChange={event=>setSelected(Number(event.target.value))}>{rules.map((r,index)=><option key={r.line} value={index}>Строка {r.line} · {r.action}</option>)}</select>:<p>Блоков пока нет.</p>}
   {rule&&<>
    <pre>{rule.body.join('\n')}</pre>
    {rule.action!=='Import'&&<span className="loot-sample" style={previewStyle(rule)}>{rule.action==='Hide'?'Скрытый предмет':'Метка предмета'}</span>}
   </>}
  </section>
  {history.length>0&&<section>
   <h2>История версий</h2>
   {history.map((revision,index)=><p key={revision.at+'-'+index}>{revision.name} · {new Date(revision.at).toLocaleString('ru')}　<button disabled={busy} onClick={()=>restore(revision)}>Открыть версию</button></p>)}
  </section>}
 </>;
}
