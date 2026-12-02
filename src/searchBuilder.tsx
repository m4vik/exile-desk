import React,{useState} from 'react';
import {buildSearchQuery,searchLimit} from '../shared/searchQuery';

export function SearchBuilder({onUse}:{onUse:(query:string)=>void}){
 const [wanted,setWanted]=useState('');
 const [avoided,setAvoided]=useState('');
 const [mode,setMode]=useState<'any'|'all'>('any');
 const [sample,setSample]=useState('');
 const [message,setMessage]=useState('');
 let result: ReturnType<typeof buildSearchQuery>|undefined;
 let error='';
 try {result=buildSearchQuery(wanted,avoided,mode)} catch (e) {error=(e as Error).message}
 const query=result?.output??'';
 const valid=!!query&&query.length<=searchLimit;
 return <section>
  <h2>Конструктор поиска</h2>
  <div className="fields">
   <label>Искать · одна фраза на строку<textarea value={wanted} onChange={e=>setWanted(e.target.value)} placeholder="movement speed"/></label>
   <label>Исключить · одна фраза на строку<textarea value={avoided} onChange={e=>setAvoided(e.target.value)} placeholder="corrupted"/></label>
  </div>
  <label>Совпадения<select value={mode} onChange={e=>setMode(e.target.value==='any'?'any':'all')}>
   <option value="any">Любая из искомых фраз</option><option value="all">Все искомые фразы</option>
  </select></label>
  <label>Строка для поиска в игре<input readOnly value={query}/></label>
  <small>{query.length} / {searchLimit} символов</small>
  {error&&<p role="alert">{error}</p>}
  {query.length>searchLimit&&<p role="alert">Сократи фразы или убери лишние условия.</p>}
  <label>Пример текста предмета<textarea value={sample} onChange={e=>setSample(e.target.value)}/></label>
  {valid&&sample.trim()&&<p role="status">{result!.matches(sample)?'Пример подходит':'Пример не подходит'}</p>}
  <div className="actions">
   <button disabled={!valid} onClick={()=>{navigator.clipboard.writeText(query).then(()=>setMessage('Скопировано')).catch(e=>setMessage(String(e)))}}>Копировать результат</button>
   <button disabled={!valid} onClick={()=>{onUse(query);setMessage('Строка перенесена в поисковые пресеты.')}}>Передать в пресеты</button>
  </div>
  {message&&<p role="status">{message}</p>}
 </section>;
}
