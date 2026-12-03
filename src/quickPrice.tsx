import {CurrencyIcon} from './currencyArt';
import {useEffect, useState} from 'react';
import {parseItemPreview} from '../shared/itemPreview';
import {itemTradeFilters, itemTradeUrl, tradeHome} from '../shared/tradeQuery';
import {Appraisal} from './appraisal';
import {call, isTauri, read} from './native';

export function QuickPrice({host, token, shortcut, onClose, onItems}: {
  host: string; token: string; shortcut?: string; onClose: () => void; onItems: (raw: string) => void;
}) {
  const [raw, setRaw] = useState('');
  const [pending, setPending] = useState(isTauri);
  const [message, setMessage] = useState('');
  const item = parseItemPreview(raw);
  const trade = itemTradeFilters(raw);

  useEffect(() => {
    if (!isTauri()) return;
    let active = true;
    void call<string>('read_item_clipboard').then(
      text => { if (active && parseItemPreview(text)) setRaw(text); },
      error => { if (active) setMessage(String(error)); },
    ).finally(() => { if (active) setPending(false); });
    return () => { active = false; };
  }, []);

  function perform(task: () => Promise<unknown>) {
    setMessage('');
    void task().catch(error => setMessage(String(error)));
  }

  return <div className="price-overlay" role="region" aria-label="Быстрая проверка предмета">
    <header>
      <h1>Проверка предмета</h1>
      <button onClick={onClose} aria-label="Закрыть проверку">×</button>
    </header>
    {pending ? <p role="status">Читаю скопированный предмет…</p> : item ? <>
      <div className="price-item">
        <small>{[item.rarity, item.itemClass, item.itemLevel && `Уровень ${item.itemLevel}`, ...item.flags].filter(Boolean).join(' · ')}</small>
        <h2><CurrencyIcon id={item.name} fallbackId={item.base} size={46} /> {item.name}</h2>
        {item.base && <p>{item.base}</p>}
      </div>
      <div className="actions price-actions">
        <button className="primary" onClick={() => perform(async () => {
          const league = await read('league', 'Standard');
          const url = trade?.base && (!trade.unique || trade.name)
            ? await itemTradeUrl(league, {base: trade.base, name: trade.name, rare: trade.rare}) : tradeHome(league);
          await call('trade_link', {url, open: true});
        })}>{trade?.base && (!trade.unique || trade.name) ? 'Найти в Trade' : 'Открыть Trade'}</button>
        <button onClick={() => perform(async () => {
          await navigator.clipboard.writeText([item.name, item.base, ...item.stats.map(stat =>
            `${stat.label}: ${stat.after}${stat.percent ? '%' : ''}`,
          )].filter(Boolean).join('\n'));
          setMessage('Название, база и распознанные свойства скопированы.');
        })}>Копировать свойства</button>
        <button onClick={() => onItems(item.raw)}>Все детали</button>
      </div>
      {item.rarity === 'Уникальный' ? <Appraisal key={item.raw} raw={item.raw} host={host} token={token} compact />
        : <p>Оценка по сводке доступна для уникальных предметов. Проверь объявления этой базы в Trade.</p>}
      {item.stats.length > 0 && <dl className="price-stats">{item.stats.slice(0, 7).map(stat =>
        <div key={stat.key}><dt>{stat.label}</dt><dd>{stat.after}{stat.percent ? '%' : ''}</dd></div>,
      )}</dl>}
      <details>
        <summary>Исходный текст предмета</summary>
        <pre>{item.raw}</pre>
      </details>
    </> : <>
      <p>Скопируй предмет в PoE 2 через <kbd>Ctrl+C</kbd>{shortcut && <> и нажми <kbd>{shortcut}</kbd></>}. Можно также вставить текст сюда.</p>
      <label>Текст предмета<textarea rows={5} value={raw} maxLength={32768} onChange={event => setRaw(event.target.value)} /></label>
      {raw.trim() && <p role="status">Нужен скопированный текст предмета с полем «Rarity» или «Редкость».</p>}
    </>}
    {message && <p role="status">{message}</p>}
  </div>;
}

