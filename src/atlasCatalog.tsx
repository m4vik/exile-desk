import React, {useEffect, useState} from 'react';
import {buildAtlasSearch, searchLimit, type SearchCondition} from '../shared/searchQuery';
import {encodeTradeQuery, withTradePrice, type TradePriceCurrency} from '../shared/tradeQuery';
import {CurrencyIcon} from './currencyArt';
import {call, read} from './native';
import catalog from './poe2Catalog.json';
import './atlasCatalog.css';

type Mod = {text: string; regex: string; tags: string[]; tradeId?: string};
const categories = {tablets: 'Таблетки', waystones: 'Вейстоуны', relics: 'Реликвии'} as const;
type Category = keyof typeof categories;
const tabletTags: Record<string, string> = {
  'Abyss Tablet': 'abyss', 'Breach Tablet': 'breach', 'Delirium Tablet': 'delirium',
  'Expedition Tablet': 'expedition', 'Irradiated Tablet': 'irradiated',
  'Overseer Tablet': 'map_boss', 'Ritual Tablet': 'ritual', 'Temple Tablet': 'incursion',
};
const conditions = [
  {mode: 'required', label: 'Обязательный', short: 'И'},
  {mode: 'any', label: 'Один из вариантов', short: 'ИЛИ'},
  {mode: 'exclude', label: 'Исключить', short: '−'},
] as const;

export function ItemArt({name, size = 40}: {name: string; size?: number}) {
  return <CurrencyIcon id={name} size={size}/>;
}

export function AtlasCatalog({onUse, initial = 'tablets', leagueOverride}: {
  onUse?: (query: string, category?: string) => void; initial?: Category; leagueOverride?: string;
}) {
  const [category, setCategory] = useState<Category>(initial);
  const [tablet, setTablet] = useState(catalog.tabletBases[0]);
  const [tier, setTier] = useState(15);
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<Partial<Record<string, SearchCondition>>>({});
  const [tabletScope, setTabletScope] = useState(false);
  const [league, setLeague] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [priceCurrency, setPriceCurrency] = useState<TradePriceCurrency>('exalted');
  const [priceLimits, setPriceLimits] = useState<Record<TradePriceCurrency, string>>({exalted: '', divine: ''});
  useEffect(() => {void read('league', 'Standard').then(setLeague).catch(e => setMessage(String(e)));}, []);
  const mods: Mod[] = catalog[category].filter(mod => category !== 'tablets' ||
    mod.tags.includes('default') || mod.tags.includes(tabletTags[tablet]));
  const active = mods.flatMap(mod => {
    const mode = selected[mod.text];
    return mode ? [{...mod, mode}] : [];
  });
  const basePattern = category === 'waystones' ? 'tier ' + tier + '\\)' :
    category === 'tablets' && tabletScope ? '^' + tablet.toLowerCase() + '$' : undefined;
  const {query: gameQuery, tradeReady, stats} = buildAtlasSearch(active, basePattern);
  const overLimit = gameQuery.length > searchLimit;
  const visibleMods = mods.filter(mod => mod.text.toLowerCase().includes(filter.trim().toLowerCase()));
  const base = category === 'waystones' ? 'Waystone (Tier ' + tier + ')' : tablet;
  const tradeLeague = leagueOverride || league;
  const priceText = priceLimits[priceCurrency];
  const priceAmount = Number(priceText.trim().replace(',', '.'));
  const validPrice = !priceText.trim() || (/^\d+(?:[.,]\d+)?$/.test(priceText.trim()) && Number.isFinite(priceAmount) && priceAmount > 0);
  const setPriceText = (value: string) => setPriceLimits(previous => ({...previous, [priceCurrency]: value}));
  const tradeQuery = {
    status: {option: 'securable'},
    type: base,
    stats,
    ...(category === 'waystones' ? {filters: {map_filters: {filters: {map_tier: {min: tier, max: tier}}}}} : {}),
  };

  function applyPreset(pattern: RegExp, mode: SearchCondition) {
    setFilter('');
    setMessage('');
    setSelected(previous => {
      const next = {...previous};
      for (const {text} of mods) if (!next[text] && pattern.test(text)) next[text] = mode;
      return next;
    });
  }

  function toggleCondition(text: string, mode: SearchCondition) {
    setMessage('');
    setSelected(previous => ({...previous, [text]: previous[text] === mode ? undefined : mode}));
  }

  function reset() {setSelected({}); setFilter(''); setMessage('');}
  async function open(query: object, copy = false) {
    if (!validPrice) return;
    setPending(true);
    setMessage('');
    try {
      const request = withTradePrice(query, priceCurrency, priceText.trim() ? priceAmount : undefined);
      const url = await encodeTradeQuery(tradeLeague, request);
      await call('trade_link', {url, open: !copy});
      if (copy) {await navigator.clipboard.writeText(url); setMessage('Ссылка на поиск скопирована');}
    } catch (error) {setMessage(String(error));}
    finally {setPending(false);}
  }

  return <section className="catalog">
    <div className="sectionhead"><h2>{onUse ? 'Regex по категориям' : 'Gamble · атлас'}</h2><small>Данные до 1.0</small></div>
    <div className="actions">{Object.entries(categories).map(([id, label]) =>
      <button key={id} aria-pressed={category === id} onClick={() => {
        if (category !== id) {setCategory(id as Category); reset();}
      }}>{label}</button>)}</div>
    {category === 'tablets' && <div className="catalog-grid">{catalog.tabletBases.map(name =>
      <button key={name} aria-pressed={tablet === name} onClick={() => {
        if (tablet !== name) {setTablet(name); reset();}
      }}>
        <ItemArt name={name}/>{name}
      </button>)}</div>}
    {category === 'waystones' && <div className="actions" aria-label="Тир вейстоуна">
      {Array.from({length: 16}, (_, index) => index + 1).map(value =>
        <button key={value} aria-pressed={tier === value} onClick={() => setTier(value)}><ItemArt name={'Waystone (Tier ' + value + ')'} size={25}/> T{value}</button>)}
    </div>}
    {category === 'waystones' && <details>
      <summary>Торговые пресеты T{tier} · исторические</summary>
      <div className="catalog-grid">{catalog.presets.filter(preset => preset.query.type === base).map(preset =>
        <button key={preset.title} disabled={pending || !tradeLeague || !validPrice} onClick={() => void open(preset.query)}><ItemArt name={base}/>{preset.title} ↗</button>)}</div>
      {!catalog.presets.some(preset => preset.query.type === base) && <small>Для этого тира можно собрать поиск из модов ниже.</small>}
    </details>}
    <div className="actions">
      {category === 'waystones' && <>
        <button onClick={() => applyPreset(/periodically Cursed/i, 'exclude')}>Без проклятий</button>
        <button onClick={() => applyPreset(/Monsters deal .*Extra Chaos/i, 'exclude')}>Без доп. урона хаосом</button>
      </>}
      {category === 'tablets' && <>
        <button onClick={() => applyPreset(/Quantity of Waystones found in Map/i, 'required')}>Дроп вейстоунов</button>
        <button onClick={() => applyPreset(/Rarity\] of Items found in Map/i, 'required')}>Редкость предметов</button>
        <button onClick={() => applyPreset(/Rarity\] of Items found in Map|Pack Size in Map|Quantity of Waystones found in Map/i, 'any')}>Фарм · любой из трёх</button>
      </>}
      <button disabled={!active.length} onClick={reset}>Сбросить моды</button>
    </div>
    <div className="atlas-search-output">
      {active.length > 0 && <div className="atlas-condition-list" aria-label="Условия запроса">
        {conditions.map(({mode, label}) => {
          const group = active.filter(mod => mod.mode === mode);
          if (!group.length) return null;
          return <div key={mode} className="atlas-condition-group">
            <small>{label}</small>
            {group.map(mod => <button key={mod.text} data-mode={mode} onClick={() => toggleCondition(mod.text, mode)}
              aria-label={'Убрать условие: ' + mod.text}>{mod.text} <span aria-hidden="true">×</span></button>)}
          </div>;
        })}
      </div>}
      {category === 'tablets' && <label className="atlas-base-scope">
        <input type="checkbox" checked={tabletScope} onChange={event => setTabletScope(event.target.checked)}/> Только {tablet} в игровом поиске
      </label>}
      <label>Regex для английского клиента<input readOnly value={gameQuery} placeholder="Выбери моды ниже"/></label>
      {category !== 'relics' && <div className="atlas-trade-budget">
        <label>Цена на Trade до<input inputMode="decimal" value={priceText} placeholder="Без лимита"
          aria-invalid={!validPrice} onChange={event => setPriceText(event.target.value)}/></label>
        <div className="segmented" aria-label="Валюта цены на Trade">
          {(['exalted', 'divine'] as const).map(currency => <button key={currency} type="button" className="seg"
            aria-pressed={currency === priceCurrency} onClick={() => setPriceCurrency(currency)}>
            <ItemArt name={currency} size={19}/>{currency === 'exalted' ? 'Exalted' : 'Divine'}
          </button>)}
        </div>
        <div className="actions" aria-label="Быстрые лимиты цены">
          {(priceCurrency === 'exalted' ? [5, 10, 25, 100] : [1, 2, 5, 10]).map(amount =>
            <button type="button" key={amount} aria-pressed={priceAmount === amount} onClick={() => setPriceText(priceAmount === amount ? '' : String(amount))}>{amount}</button>)}
        </div>
        {!validPrice && <small role="status" className="delta-neg">Укажи положительную цену или оставь поле пустым.</small>}
      </div>}
      <div className="actions">
        <small className={overLimit ? 'atlas-limit-over' : ''}>{gameQuery.length} / {searchLimit} символов</small>
        <button disabled={!gameQuery || overLimit}
          onClick={() => void navigator.clipboard.writeText(gameQuery).then(() => setMessage('Скопировано')).catch(e => setMessage(String(e)))}>Копировать</button>
        {onUse && <button disabled={!gameQuery || overLimit} onClick={() => {onUse(gameQuery, category === 'waystones' ? 'Карты' : categories[category]); setMessage('Строка перенесена в поисковые пресеты.');}}>В пресеты</button>}
        {category !== 'relics' && <>
          <button className="primary" disabled={!tradeReady || pending || !tradeLeague || !validPrice} onClick={() => void open(tradeQuery)}>Trade ↗</button>
          <button disabled={!tradeReady || pending || !tradeLeague || !validPrice} onClick={() => void open(tradeQuery, true)}>Копировать ссылку Trade</button>
        </>}
      </div>
      {overLimit && <small className="atlas-limit-over" role="status">Убери {gameQuery.length - searchLimit} симв., чтобы вставить запрос в игру.</small>}
      {category !== 'relics' && !tradeReady && <small>Для некоторых выбранных модов есть regex, но нет точного совпадения в каталоге Trade.</small>}
      {message && <small role="status">{message}</small>}
    </div>
    <input aria-label="Поиск модов" placeholder="Найти мод · английский текст" value={filter} onChange={event => setFilter(event.target.value)}/>
    <div className="atlas-mod-key" aria-hidden="true"><span>Мод</span>{conditions.map(({mode, short}) => <small key={mode}>{short}</small>)}</div>
    <div className="catalog-mods atlas-mod-list">{visibleMods.map(mod =>
      <div key={mod.text}>
        <span>{mod.text}</span>
        {conditions.map(({mode, label, short}) => <button key={mode} data-mode={mode}
          title={label} aria-label={label + ': ' + mod.text} aria-pressed={selected[mod.text] === mode}
          onClick={() => toggleCondition(mod.text, mode)}>{short}</button>)}
      </div>)}</div>
    {!visibleMods.length && <small>Совпадений нет.</small>}
  </section>;
}
