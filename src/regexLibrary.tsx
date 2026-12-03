import {useEffect, useRef, useState} from 'react';
import {
  assignRegexShortcut, initialRegexLibrary, organizeRegexLibrary, regexCategories, regexCategoryCommands, regexCategoryForShortcut,
  regexLibraryKey, removeRegexEntry, saveRegexEntry, standardRegexCategories, unfiledRegex, withRegexRules,
  type RegexEntry, type RegexLibrary,
} from '../shared/regexLibrary';
import {searchLimit} from '../shared/searchQuery';
import {HotkeySettings, type Bindings} from './hotkeys';
import {broadcast, call, isTauri, read, subscribe} from './native';
import {CurrencyIcon} from './currencyArt';
import {RegexModPicker} from './regexModPicker';
import vendorPresets from './vendor-presets.json';

const changed = 'regex-library-changed';
type Update = (edit: (library: RegexLibrary) => RegexLibrary) => Promise<void>;
const blank = (category = unfiledRegex): RegexEntry => ({id: '', title: '', category, query: ''});
const icons: Record<string,string> = {'Вендоры':'gold','Карты':'waystone','Таблетки':'Ritual Tablet','Реликвии':'chaos'};
const categoryIcon = (category: string) => icons[category] ?? 'alchemy';

function ShortcutButton({value, onChange, label}: {value?:string; onChange:(value:string)=>void; label:string}) {
  const [recording,setRecording] = useState(false);
  return <span className="regex-shortcut-picker">
    <button type="button" aria-label={label} aria-pressed={recording} onBlur={() => setRecording(false)}
      onClick={() => setRecording(current => !current)} onKeyDown={event => {
        if (!recording || event.key === 'Tab') return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'Escape') {setRecording(false);return;}
        const key = event.code.replace(/^(?:Key|Digit)/,'');
        if (!/^(?:[A-Z0-9]|F(?:[1-9]|1\d|2[0-4])|Space)$/.test(key) || event.metaKey) return;
        if (!event.ctrlKey && !event.altKey && !event.shiftKey && !/^(?:\d|F\d+)$/.test(key)) return;
        onChange([event.ctrlKey && 'Ctrl',event.altKey && 'Alt',event.shiftKey && 'Shift',key].filter(Boolean).join('+'));
        setRecording(false);
      }}><kbd>{recording ? 'Нажми клавишу…' : value || 'Назначить'}</kbd></button>
    {!!value && <button type="button" aria-label={'Снять: ' + label} onClick={() => onChange('')}>×</button>}
  </span>;
}

async function loadLibrary() {
  const raw = await call<string | null>('data_get', {key:regexLibraryKey});
  const library = raw === null ? initialRegexLibrary(vendorPresets, await read('presets', {})) : JSON.parse(raw) as RegexLibrary;
  return {raw, library: organizeRegexLibrary(library,vendorPresets)};
}

export function useRegexLibrary() {
  const [library, setLibrary] = useState(() => organizeRegexLibrary(initialRegexLibrary(vendorPresets, {}),vendorPresets));
  const [error,setError] = useState('');
  useEffect(() => {
    let active = true;
    let sequence = 0;
    const refresh = async () => {
      const request = ++sequence;
      try {
        const {library} = await loadLibrary();
        if (active && request === sequence) {setLibrary(library);setError('');}
      } catch (issue) {if (active && request === sequence) setError(String(issue));}
    };
    const event = subscribe(changed, refresh);
    void event.then(refresh).catch(issue => { if (active) setError(String(issue)); });
    return () => {active = false;void event.then(stop => stop()).catch(() => undefined);};
  }, []);

  const update: Update = async edit => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const {raw, library} = await loadLibrary();
      const next = edit(library);
      if (await call<boolean>('compare_set_regex_library', {expected:raw, value:JSON.stringify(next)})) {
        setLibrary(next);
        await broadcast(changed);
        return;
      }
    }
    throw Error('Библиотека изменилась в другом окне. Повтори сохранение.');
  };
  return {library, update, error};
}

function CategorySelect({library, value, onChange, blankLabel = 'Все категории'}: {
  library: RegexLibrary; value: string; onChange: (value: string) => void; blankLabel?: string;
}) {
  const categories = [...new Set([...standardRegexCategories,...regexCategories(library),unfiledRegex])];
  if (value && !categories.includes(value)) categories.push(value);
  return <select value={value} onChange={event => onChange(event.target.value)}>
    <option value="">{blankLabel}</option>
    {categories.map(category => <option key={category}>{category}</option>)}
  </select>;
}

export function RegexEditor({library, update, draft, setDraft, inputRef}: {
  library: RegexLibrary; update: Update; draft: RegexEntry; setDraft: (entry: RegexEntry) => void;
  inputRef: React.Ref<HTMLInputElement>;
}) {
  const [category, setCategory] = useState('');
  const [editing,setEditing] = useState(false);
  const [bulk,setBulk] = useState(false);
  const [addingCategory,setAddingCategory] = useState(false);
  const [newCategory,setNewCategory] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const favoriteFilter = category === '@favorites';
  const categories = [...new Set([...standardRegexCategories,...regexCategories(library)])];
  const visible = library.entries.filter(entry => !category || (favoriteFilter ? entry.favorite : entry.category === category));
  const main = library.entries.find(entry => entry.id === library.quickId);
  async function perform(task: () => Promise<void>, success: string) {
    setBusy(true);
    try { await task();setMessage(success); }
    catch (issue) {setMessage(String(issue));}
    finally {setBusy(false);}
  }
  return <>
    <div className="sectionhead">
      <h2>Библиотека regex</h2>
      <div className="actions">
        <button type="button" onClick={() => setAddingCategory(!addingCategory)}>＋ Категория</button>
        <button type="button" onClick={() => setBulk(!bulk)} aria-pressed={bulk}>Редактировать список</button>
        <button className="primary" type="button" onClick={() => {setBulk(false);setDraft(blank(favoriteFilter ? undefined : category || undefined));setEditing(true);}}>＋ Новый regex</button>
      </div>
    </div>
    {addingCategory && <form className="actions" onSubmit={event => {
      event.preventDefault();
      const name = newCategory.trim();
      if (!name) return;
      void perform(async () => {
        await update(current => ({...current,customCategories:[...new Set([...(current.customCategories ?? []),name])]}));
        setCategory(name);setNewCategory('');setAddingCategory(false);
      }, 'Категория добавлена.');
    }}>
      <label>Название категории<input value={newCategory} onChange={event => setNewCategory(event.target.value)} maxLength={70}/></label>
      <button disabled={!newCategory.trim() || busy}>Добавить</button>
    </form>}
    <div className="regex-main-card">
      <div><small>Главный regex</small><strong>{main?.title ?? 'Выбери запись кнопкой «Главный»'}</strong></div>
      <div><small>Клавиша в PoE 2</small><ShortcutButton label="Клавиша главного regex" value={library.quickKey} onChange={key => {
        void perform(() => update(current => assignRegexShortcut(current,'main','',key)), 'Клавиша главного regex сохранена.');
      }}/></div>
    </div>
    <div className="actions regex-categories" aria-label="Категории regex">
      <button type="button" aria-pressed={!category} onClick={() => setCategory('')}>Все</button>
      <button type="button" aria-pressed={favoriteFilter} onClick={() => setCategory('@favorites')}>★ Избранные</button>
      {categories.map(name => <button key={name} type="button" aria-pressed={category === name} onClick={() => setCategory(name)}>
        <CurrencyIcon id={categoryIcon(name)} size={20}/>{name}
      </button>)}
    </div>
    {!!category && !favoriteFilter && <div className="regex-category-binding">
      <span>Открывать эту категорию в игре </span><ShortcutButton label={'Клавиша категории: ' + category} value={library.categoryKeys?.[category]}
        onChange={key => void perform(() => update(current => assignRegexShortcut(current,'category',category,key)), 'Клавиша категории сохранена.')}/>
    </div>}
    {bulk ? <BulkRegexEditor key={favoriteFilter ? '' : category} category={favoriteFilter ? '' : category}
      library={library} update={update} onClose={() => setBulk(false)}/> : <>
    <div className="regex-card-grid">
      {visible.map(entry => <article key={entry.id} className="regex-card" data-selected={entry.id === draft.id}>
        <button type="button" className="regex-card-open" onClick={() => {setDraft(entry);setEditing(true);}}>
          <CurrencyIcon id={categoryIcon(entry.category)} size={27}/>
          <div><strong>{entry.title}</strong><small>{entry.category}</small></div>
          {entry.description && <small className="regex-card-description">{entry.description}</small>}
          <code>{entry.query}</code>
        </button>
        <div className="actions">
          <button type="button" disabled={busy} aria-label={'Избранное: ' + entry.title} aria-pressed={!!entry.favorite}
            onClick={() => void perform(() => update(current => {
              const next = entry.favorite ? assignRegexShortcut(current,'favorite',entry.id,'') : current;
              return {...next,entries:next.entries.map(item => item.id === entry.id ? {...item,favorite:!item.favorite} : item)};
            }), 'Избранное обновлено.')}>{entry.favorite ? '★' : '☆'}</button>
          <button type="button" disabled={busy} aria-pressed={main?.id === entry.id} onClick={() =>
            void perform(() => update(current => ({...current,quickId:entry.id})), 'Главный regex выбран.')}>Главный</button>
          <button type="button" onClick={() => void perform(() => navigator.clipboard.writeText(entry.query), 'Regex скопирован.')}>Копировать</button>
          {entry.favorite && <ShortcutButton label={'Клавиша regex: ' + entry.title} value={library.favoriteKeys?.[entry.id]} onChange={key =>
            void perform(() => update(current => assignRegexShortcut(current,'favorite',entry.id,key)), 'Клавиша избранного regex сохранена.')}/>}
        </div>
      </article>)}
    </div>
    {!visible.length && <small>В этой категории пока нет regex.</small>}
    {(editing || draft.query || draft.id) && <div className="regex-editor-panel">
    <div className="sectionhead"><h3>{draft.id ? 'Редактировать regex' : 'Новый regex'}</h3>
      <button type="button" onClick={() => {setEditing(false);setDraft(blank());}}>Закрыть</button></div>
    <div className="fields">
      <label>Название regex<input value={draft.title} onChange={event => setDraft({...draft,title:event.target.value})}/></label>
      <label>Категория regex<input list="regex-editor-categories" value={draft.category} onChange={event => setDraft({...draft,category:event.target.value})}/></label>
      <datalist id="regex-editor-categories">{categories.map(name => <option key={name} value={name}/>)}</datalist>
    </div>
    <label>Что делает regex <input value={draft.description ?? ''} onChange={event => setDraft({...draft,description:event.target.value})}/></label>
    <RegexModPicker key={draft.id || draft.category} draft={draft} onChange={setDraft}/>
    <label>Строка для игрового поиска<input ref={inputRef} value={draft.query} readOnly={!!draft.rules?.length}
      onChange={event => setDraft({...draft,query:event.target.value,baseQuery:event.target.value})}/></label>
    {!!draft.rules?.length && <details><summary>Исходный regex вручную</summary><label>Исходная строка
      <input value={draft.baseQuery ?? ''} onChange={event => setDraft(withRegexRules({...draft,baseQuery:event.target.value},draft.rules ?? []))}/>
    </label></details>}
    <small className={draft.query.length > searchLimit ? 'delta-neg' : 'muted'}>{draft.query.length} / {searchLimit} символов</small>
    <div className="actions">
      <button className="primary" type="button" disabled={busy || !draft.title.trim() || !draft.query.trim()} onClick={() => {
        const next = {...draft, id:draft.id || crypto.randomUUID()};
        void perform(async () => {
          await update(library => saveRegexEntry(library, {...next,
            favorite:library.entries.find(entry => entry.id === next.id)?.favorite ?? next.favorite}));
          setDraft({...next,title:next.title.trim(),category:next.category.trim() || unfiledRegex});
          setCategory(next.category.trim() || unfiledRegex);
        }, 'Regex сохранён.');
      }}>Сохранить regex</button>
      <button type="button" disabled={busy || !draft.query} onClick={() => void perform(() => navigator.clipboard.writeText(draft.query), 'Regex скопирован.')}>Копировать</button>
      {draft.id && <button type="button" disabled={busy} onClick={() => void perform(async () => {
        await update(library => removeRegexEntry(library, draft.id));
        setDraft(blank(category || undefined));
      }, 'Regex удалён.')}>Удалить</button>}
    </div>
    </div>}</>}
    {message && <small role="status">{message}</small>}
  </>;
}

export function RegexSettings({library, update, bindings, onBindings}: {
  library: RegexLibrary; update: Update; bindings: Bindings; onBindings: (value: Bindings) => void;
}) {
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  async function change(edit: Parameters<Update>[0]) {
    setMessage('');
    setBusy(true);
    try {await update(edit);setMessage('Назначение сохранено.');}
    catch (issue) {setMessage(String(issue));}
    finally {setBusy(false);}
  }
  return <details>
    <summary>Regex в оверлее</summary>
    <p>Выбери главный regex и одиночную клавишу в библиотеке. Перед вставкой открой поле поиска в игре{isTauri() ? '. Одиночная клавиша заменяет обычное игровое действие на этой клавише.' : '.'}</p>
    <fieldset disabled={busy}>
      <label>Regex для быстрой вставки<select value={library.quickId} onChange={event => {
        const quickId = event.target.value;
        void change(current => ({...current,quickId}));
      }}>
        <option value="">Выбери regex</option>
        {library.entries.map(entry => <option key={entry.id} value={entry.id}>{entry.category} / {entry.title}</option>)}
      </select></label>
      <label>Стартовая категория меню<CategorySelect library={library} value={library.menuCategory}
        onChange={menuCategory => void change(current => ({...current,menuCategory}))}/></label>
      {regexCategoryCommands.map((command,index) => <label key={command}>Категория для хоткея {index+1}
        <CategorySelect library={library} value={library.categoriesByShortcut[command] ?? ''}
          onChange={category => void change(current => ({...current,categoriesByShortcut:{...current.categoriesByShortcut,[command]:category}}))}/>
      </label>)}
    </fieldset>
    {message && <small role="status">{message}</small>}
    <HotkeySettings regex bindings={bindings} onChange={onBindings}/>
  </details>;
}

function BulkRegexEditor({category, library, update, onClose}: {
  category: string; library: RegexLibrary; update: Update; onClose: () => void;
}) {
  const selected = category || unfiledRegex;
  const makeRow = () => ({...blank(selected),id:crypto.randomUUID()});
  const [original] = useState(() => new Map(library.entries.filter(entry => !category || entry.category === selected).map(entry => [entry.id,entry])));
  const [rows,setRows] = useState(() => [...original.values(), ...Array.from({length:original.size ? 1 : 3}, makeRow)]);
  const [removed,setRemoved] = useState<string[]>([]);
  const [pending,setPending] = useState(false);
  const [error,setError] = useState('');
  const edit = (index:number, key:'title'|'query'|'description', value:string) =>
    setRows(current => current.map((item, i) => i === index ? {...item,[key]:value} : item));

  async function save() {
    setError('');setPending(true);
    try {
      await update(current => {
        let next = current;
        for (const id of removed) next = removeRegexEntry(next,id);
        for (const row of rows) {
          const before = original.get(row.id);
          if (!before && !row.title.trim() && !row.query.trim() && !row.description?.trim()) continue;
          if (before && row.title === before.title && row.query === before.query && row.description === before.description) continue;
          const stored = next.entries.find(entry => entry.id === row.id) ?? row;
          if (before && stored === row) throw Error('Запись удалили из другого окна. Открой список заново.');
          next = saveRegexEntry(next, {...stored,title:row.title,description:row.description,query:row.query,
            ...(row.query !== before?.query ? {rules:undefined,baseQuery:undefined} : {})});
        }
        return next;
      });
      onClose();
    } catch (issue) {setError(String(issue));}
    finally {setPending(false);}
  }
  return <form className="regex-bulk" onSubmit={event => {event.preventDefault();void save();}}>
    <h3>{category || 'Все категории'}</h3>
    {rows.map((entry,index) => <fieldset disabled={pending} className="regex-bulk-row" key={entry.id}>
      <input placeholder="Название" aria-label={'Название ' + (index+1)} value={entry.title} onChange={event => edit(index,'title',event.target.value)}/>
      <input placeholder="Что делает" aria-label={'Описание ' + (index+1)} value={entry.description ?? ''} onChange={event => edit(index,'description',event.target.value)}/>
      <input placeholder="Regex" aria-label={'Regex ' + (index+1)} value={entry.query} onChange={event => edit(index,'query',event.target.value)}/>
      <button type="button" aria-label={'Убрать строку ' + (index+1)} onClick={() => {
        setRows(current => current.filter(row => row.id !== entry.id));
        if (original.has(entry.id)) setRemoved(current => [...current,entry.id]);
      }}>×</button>
    </fieldset>)}
    <div className="actions">
      <button type="button" disabled={pending} onClick={() => setRows(current => [...current,makeRow()])}>＋ Строка</button>
      <button type="submit" className="primary" disabled={pending}>Сохранить список</button>
      <button type="button" disabled={pending} onClick={onClose}>Отмена</button>
    </div>
    {error && <small role="alert">{error}</small>}
  </form>;
}

export function RegexMenu({library, update, command, onClose, onEdit}: {
  library: RegexLibrary; update: Update; command: string; onClose: () => void; onEdit: () => void;
}) {
  const [category,setCategory] = useState(() => regexCategoryForShortcut(library, command));
  const [filter,setFilter] = useState('');
  const [error,setError] = useState('');
  const [editing,setEditing] = useState(false);
  const [selecting,setSelecting] = useState(false);
  const initial = useRef(false);
  const search = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const preferred = regexCategoryForShortcut(library, command);
    if (!initial.current && preferred) {setCategory(preferred);initial.current = true;}
  }, [library, command]);
  const query = filter.trim().toLowerCase();
  const entries = library.entries.filter(entry => (!category || entry.category === category) &&
    (!query || `${entry.title} ${entry.description ?? ''} ${entry.query}`.toLowerCase().includes(query))).sort((a,b) => Number(!!b.favorite)-Number(!!a.favorite));

  async function select(entry: RegexEntry, copyOnly = false) {
    if (selecting) return;
    setSelecting(true);
    setError('');
    try {
      if (isTauri() && !copyOnly) {
        await call('paste_overlay_regex', {query:entry.query});
      } else {
        await navigator.clipboard.writeText(entry.query);
        onClose();
      }
    } catch (issue) {setError(String(issue));}
    finally {setSelecting(false);}
  }
  return <div className="price-overlay regex-overlay" role="region" aria-label="Быстрое меню regex">
    <header><h1>Regex</h1><button type="button" onClick={() => setEditing(!editing)} aria-pressed={editing}>Edit</button>
      <button type="button" onClick={onEdit}>Библиотека</button><button type="button" onClick={onClose} aria-label="Закрыть меню regex">×</button></header>
    <div className="actions regex-menu-categories">
      <button type="button" aria-pressed={!category} onClick={() => {initial.current = true;setCategory('');}}>Все</button>
      {standardRegexCategories.slice(0,3).map(name => <button key={name} type="button" aria-pressed={category === name}
        onClick={() => {initial.current = true;setCategory(name);}}>{name}</button>)}
    </div>
    <label>Категория меню regex<CategorySelect library={library} value={category} onChange={value => {
      initial.current = true;setCategory(value);
    }}/></label>
    {editing ? <BulkRegexEditor key={category} category={category} library={library} update={update} onClose={() => setEditing(false)}/> : <>
    <input ref={search} autoFocus aria-label="Найти regex" placeholder="Найти regex" value={filter}
      onChange={event => setFilter(event.target.value)}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (event.key === 'ArrowDown' && entries.length) {
          event.preventDefault();
          results.current?.querySelector<HTMLButtonElement>('[data-regex-option]')?.focus();
        }
        if (event.key === 'Enter' && entries[0]) {
          event.preventDefault();
          void select(entries[0]);
        }
      }}/>
    <div className="regex-menu-items" ref={results} onKeyDown={event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
      const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-regex-option]'));
      const index = options.findIndex(option => option === event.target);
      if (index < 0) return;
      event.preventDefault();
      const next = index + (event.key === 'ArrowDown' ? 1 : -1);
      if (next < 0) search.current?.focus();
      else options[next]?.focus();
    }}>
      {entries.map(entry => <div key={entry.id} className="regex-menu-row">
        <button type="button" data-regex-option disabled={selecting} onClick={() => void select(entry)} title={entry.query}>
          <strong>{entry.title}</strong>{entry.description && <small>{entry.description}</small>}
        </button>
        <button type="button" disabled={selecting} onClick={() => void select(entry,true)}
          aria-label={'Скопировать: ' + entry.title} title="Скопировать">⧉</button>
        <button type="button" onClick={() => void update(current => ({...current,quickId:entry.id})).catch(issue => setError(String(issue)))}
          aria-label={'Сделать главным: ' + entry.title} aria-pressed={library.quickId === entry.id} title="Сделать главным">
          {library.quickId === entry.id ? '★' : '☆'}
        </button>
      </div>)}
    </div>
    {!entries.length && <small>Здесь пока нет regex.</small>}
    <small>{isTauri() ? 'Открой поле поиска в игре и выбери строку для вставки.' : 'Выбери строку, чтобы скопировать её.'}</small></>}
    {error && <small role="alert">{error}</small>}
  </div>;
}
