import React,{useEffect,useMemo,useRef,useState} from 'react';
import {baseTypeRule,checkFilter,editFilterStyle,filterRules,previewStyle,type StyleCommand} from '../shared/lootFilter';
import {call,isTauri,read,write} from './native';
import {FilterMarket} from './filterMarket';

type Revision={name:string;source:string;at:number};
const historyKey='loot-filter-history';
const starter:Revision={name:'ExileDesk.filter',source:'Show\n',at:0};
type ActiveFilter={path:string;source:string|null;digest:string|null;occupied:boolean};
const commands:Record<StyleCommand,string>={
 SetTextColor:'Цвет текста',SetBackgroundColor:'Фон',SetBorderColor:'Рамка',
 SetFontSize:'Размер текста',PlayAlertSound:'Звук',
};

function RuleStyleEditor({onApply,disabled}:{onApply:(command:StyleCommand,args:string[])=>void;disabled:boolean}){
 const [command,setCommand]=useState<StyleCommand>('SetTextColor');
 const [color,setColor]=useState('#ffd478');
 const [opacity,setOpacity]=useState('255');
 const [font,setFont]=useState('40');
 const [sound,setSound]=useState('1');
 const [volume,setVolume]=useState('150');
 const isColor=command.endsWith('Color');
 return <form onSubmit={event=>{
  event.preventDefault();
  const rgb=color.slice(1).match(/../g)?.map(hex=>String(parseInt(hex,16)))??[];
  onApply(command,isColor?[...rgb,opacity]:command==='SetFontSize'?[font]:sound==='None'?['None']:[sound,volume]);
 }}>
  <fieldset disabled={disabled} style={{border:0,margin:0,padding:0}}>
   <div className="fields">
    <label>Свойство блока<select value={command} onChange={event=>setCommand(event.target.value as StyleCommand)}>
     {Object.entries(commands).map(([key,title])=><option key={key} value={key}>{title}</option>)}
    </select></label>
    {isColor?<><label>Цвет<input type="color" value={color} onChange={e=>setColor(e.target.value)}/></label>
     <label>Непрозрачность (0–255)<input type="number" min="0" max="255" required value={opacity} onChange={e=>setOpacity(e.target.value)}/></label></>:
     command==='SetFontSize'?<label>Размер текста (1–45)<input type="number" min="1" max="45" required value={font} onChange={e=>setFont(e.target.value)}/></label>:
     <><label>Звук игры<select value={sound} onChange={e=>setSound(e.target.value)}>
      <option value="None">Без звука</option>{Array.from({length:16},(_,i)=><option key={i+1}>{i+1}</option>)}
     </select></label><label>Громкость (0–300)<input type="number" min="0" max="300" required disabled={sound==='None'} value={volume} onChange={e=>setVolume(e.target.value)}/></label></>}
   </div>
   <button>Применить к блоку</button>
  </fieldset>
 </form>;
}

export function LootFilter({host,token}:{host:string;token:string}){
 const [history,setHistory]=useState<Revision[]>([]);
 const [draft,setDraft]=useState(starter);
 const [selected,setSelected]=useState(0);
 const [action,setAction]=useState<'Show'|'Hide'>('Show');
 const [base,setBase]=useState('');
 const [ready,setReady]=useState(false);
 const [busy,setBusy]=useState(false);
 const [status,setStatus]=useState('');
 const [active,setActive]=useState<ActiveFilter>();
 const inFlight=useRef(false);
 const rules=useMemo(()=>filterRules(draft.source),[draft.source]);
 const errors=useMemo(()=>checkFilter(draft.source),[draft.source]);
 const rule=rules[selected];
 useEffect(()=>{
  let live=true;
  void read<Revision[]>(historyKey,[]).then(data=>{
   if(!live)return;
   setHistory(data);setDraft(data[0]??starter);setReady(true);
  },error=>{if(live)setStatus(String(error))});
  if(isTauri())void call<ActiveFilter>('loot_filter_status').then(data=>{if(live)setActive(data)},error=>{if(live)setStatus(String(error))});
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

 async function refresh(){
  try{setActive(await call<ActiveFilter>('loot_filter_status'));setStatus('Состояние рабочего файла обновлено.')}
  catch(error){setStatus(String(error))}
 }

 async function publish(revision:Revision,restorePrevious=false){
  if(!ready||inFlight.current||!active||active.occupied)return;
  const source=revision.source.replace(/^\uFEFF/,'');
  const problem=checkFilter(source)[0];
  if(problem){setStatus('Строка '+problem.line+' · '+problem.message);return}
  if(active.source===source){setStatus('Эта версия уже записана в папку игры.');return}
  inFlight.current=true;setBusy(true);
  try{
   // Preserve the installed version even if it originally came from a different session.
   const snapshot=active.source!==null&&!history.some(entry=>entry.source===active.source)
    ? [{name:'Рабочая версия PoE 2',source:active.source,at:Date.now()},...history]
    : history;
   const next=[{...revision,source,at:Date.now()},...snapshot];
   await write(historyKey,next);
   setHistory(next);
   setActive(await call<ActiveFilter>('write_loot_filter',{source,expected:active.digest}));
   setDraft({...revision,source});setSelected(0);
   setStatus((restorePrevious?'Версия восстановлена. ':'Рабочий фильтр записан. ')+
    'В PoE 2 выбери Exile Desk (managed) и обнови фильтр.');
  }catch(error){setStatus(String(error))}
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
  {isTauri()&&<section>
   <h2>Рабочий фильтр PoE 2</h2>
   <p>{active?.path ?? 'Папка игры определяется Windows.'}</p>
   <p>{active?.occupied?'Путь занят другим файлом.':active?.source!=null?'Рабочая версия найдена.':'Рабочий файл ещё не создан.'}
    {' '}Чтобы загрузить новую версию, выбери Exile Desk (managed) в настройках PoE 2 и обнови фильтр.</p>
   <div className="actions">
    <button className="primary" disabled={!ready||busy||!active||active.occupied||errors.length>0} onClick={()=>void publish(draft)}>Записать в PoE 2</button>
    <button disabled={busy} onClick={()=>void refresh()}>Обновить состояние файла</button>
    <button disabled={busy||active?.source==null} onClick={()=>{
     if(active?.source!=null)restore({name:'Exile Desk (managed).filter',source:active.source,at:0});
    }}>Открыть рабочую версию</button>
   </div>
  </section>}
  <section>
   <h2>Проверка черновика</h2>
   {errors.length>0
    ? <ul>{errors.slice(0,12).map((error,index)=><li key={index}>Строка {error.line} · {error.message}</li>)}</ul>
    : <p>Проверены блоки, кавычки и параметры редактора. Совместимость баз, импортов и остальных команд проверяет PoE 2 при загрузке.</p>}
  </section>
  <FilterMarket host={host} token={token} source={draft.source} onApply={source=>{
   if(!inFlight.current){setDraft({...draft,source});setSelected(0);}
  }}/>
  <section>
   <h2>Предпросмотр блока</h2>
   {rules.length>0?<select aria-label="Блок фильтра" value={selected} onChange={event=>setSelected(Number(event.target.value))}>{rules.map((r,index)=><option key={r.line} value={index}>Строка {r.line} · {r.action}</option>)}</select>:<p>Блоков пока нет.</p>}
   {rule&&<>
    <pre>{rule.body.join('\n')}</pre>
    {rule.action!=='Import'&&<span className="loot-sample" style={previewStyle(rule)}>{rule.action==='Hide'?'Скрытый предмет':'Метка предмета'}</span>}
    {rule.action!=='Import'&&<RuleStyleEditor disabled={busy} onApply={(command,args)=>{
     try{setDraft({...draft,source:editFilterStyle(draft.source,rule.line,command,args)});setStatus('Стиль блока обновлён.')}
     catch(error){setStatus(String(error))}
    }}/>}
   </>}
  </section>
  {history.length>0&&<section>
   <h2>История версий</h2>
   {history.map((revision,index)=><div className="actions" key={revision.at+'-'+index}>
    <span>{revision.name} · {new Date(revision.at).toLocaleString('ru')}</span>
    <button disabled={busy} onClick={()=>restore(revision)}>Открыть версию</button>
    {active?.source!=null&&active.source!==revision.source&&<button disabled={busy} onClick={()=>void publish(revision,true)}>Восстановить в PoE 2</button>}
   </div>)}
  </section>}
 </>;
}
