import {TradeJournal} from './tradeJournal';
import React, {useEffect, useState} from 'react';
import {convertAmount, divineQuote, flip, flipConversion, rankLeagueStartCandidates, type FlipCurrency, type Market, type Pair, type Point} from '../shared/market';
import type {TradeExchange, TradePlan} from '../shared/tradeJournal';
import {DEMO_LEAGUES, getDemoMarket} from './demoMarket';
import {read, write} from './native';

const fmt = (n: number) => n.toLocaleString('ru', {maximumFractionDigits: 4});
const known: Record<string, string> = {
  CurrencyModValues: 'Divine Orb',
  CurrencyRerollRare: 'Chaos Orb',
  CurrencyAddModToRare: 'Exalted Orb',
  CurrencyUpgradeToUnique: 'Orb of Chance',
  CurrencyRerollUnique: 'Vaal Orb',
  GreaterJewellersOrb: "Greater Jeweller's Orb",
  PerfectJewellersOrb: "Perfect Jeweller's Orb",
  OmenOfWhittling: 'Omen of Whittling',
};

function name(id: string) {
  const tail = id.split('/').pop() ?? id;
  return known[tail] ?? tail.replace(/([a-z])([A-Z])/g, '$1 $2');
}

const pairKey = (p: Pick<Pair, 'base' | 'quote'>) => p.base + '|' + p.quote;

async function retryDelay(signal: AbortSignal) {
  if (signal.aborted) return;
  await new Promise<void>(resolve => {
    const finish = () => {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = window.setTimeout(finish, 1500);
    signal.addEventListener('abort', finish, {once: true});
  });
}

const currencyIcons: Record<string, string> = {
  CurrencyModValues: 'divine',
  CurrencyRerollRare: 'chaos',
  CurrencyAddModToRare: 'exalted',
  CurrencyUpgradeToRare: 'alch',
};

function CurrencyIcon({id}: {id: string}) {
  const icon = currencyIcons[id.split('/').at(-1) ?? ''];
  return icon
    ? <img className="currency-icon" src={`/icons/${icon}.png`} alt="" />
    : <span className="currency-icon currency-placeholder" aria-hidden="true">◇</span>;
}

function PairName({base, quote}: Pick<Pair, 'base' | 'quote'>) {
  return <span className="currency-pair">
    <CurrencyIcon id={base} /> <span>{name(base)}</span>
    <span className="currency-separator" aria-hidden="true">/</span>
    <CurrencyIcon id={quote} /> <span>{name(quote)}</span>
  </span>;
}

const marketViews = [
  {id: 'overview', name: 'Пары', icon: 'divine'},
  {id: 'signals', name: 'Движение', icon: 'chaos'},
  {id: 'flip', name: 'Флип', icon: 'exalted'},
  {id: 'journal', name: 'Журнал', icon: 'artificers'},
] as const;

const flipModes: readonly {id: string; label: string; currency: readonly [FlipCurrency, FlipCurrency]}[] = [
  {id: 'ee', label: 'Exalted → Exalted', currency: ['Exalted Orb', 'Exalted Orb']},
  {id: 'dd', label: 'Divine → Divine', currency: ['Divine Orb', 'Divine Orb']},
  {id: 'ed', label: 'Exalted → Divine', currency: ['Exalted Orb', 'Divine Orb']},
  {id: 'de', label: 'Divine → Exalted', currency: ['Divine Orb', 'Exalted Orb']},
];
const emptyTrade = ['', '', '1', '0', '5', '', '0'];

function Chart({points}: {points: Point[]}) {
  if (!points.length) return <p>За выбранный период обменов нет.</p>;
  const lo = Math.min(...points.map(p => p.rate));
  const hi = Math.max(...points.map(p => p.rate));
  const end = points.at(-1)!.hour;
  const start = end - 23 * 3600;
  const x = (h: number) => 12 + ((h - start) / 82800) * 476;
  const y = (v: number) => 90 - ((v - lo) / (hi - lo || 1)) * 75;
  const maxVol = Math.max(...points.map(p => p.baseVolume), 1);
  return (
    <>
      <svg viewBox="0 0 500 135" role="img" aria-label="Почасовой курс и проторгованный объём">
        {[20, 55, 90].map(v => (
          <line key={v} x1="0" x2="500" y1={v} y2={v} stroke="#303640" />
        ))}
        {points.map((p, i) => (
          <g key={p.hour}>
            <title>
              {new Date(p.hour * 1000).toLocaleString()} · {fmt(p.rate)} · объём {fmt(p.baseVolume)}
            </title>
            {i > 0 && p.hour - points[i - 1].hour === 3600 && (
              <line stroke="#b6e7ae" strokeWidth="2" x1={x(points[i - 1].hour)} y1={y(points[i - 1].rate)} x2={x(p.hour)} y2={y(p.rate)} />
            )}
            <circle cx={x(p.hour)} cy={y(p.rate)} r="2.5" fill="#b6e7ae" />
            <rect x={x(p.hour) - 4} y={131 - (p.baseVolume / maxVol) * 25} width="8" height={(p.baseVolume / maxVol) * 25} fill="#597b65" />
          </g>
        ))}
      </svg>
      <small>
        Курс {fmt(lo)} — {fmt(hi)} · столбцы: объём базовой валюты
      </small>
    </>
  );
}

export function MarketPage({host, token}: {host: string; token: string}) {
  const [leagues, setLeagues] = useState<string[]>([]);
  const [league, setLeague] = useState('');
  const [pair, setPair] = useState('');
  const [filter, setFilter] = useState('');
  const [amount, setAmount] = useState('1');
  const [data, setData] = useState<Market>();
  const [msg, setMsg] = useState('');
  const [retry, setRetry] = useState(0);
  const [rev, setRev] = useState(false);
  const [fav, setFav] = useState<string[]>([]);
  const [demoMode, setDemoMode] = useState(false);
  const [values, setValues] = useState(emptyTrade);
  const [flipMode, setFlipMode] = useState('pair');
  const [exaltedRate, setExaltedRate] = useState('');
  const [rateReference, setRateReference] = useState<{source: 'ggg' | 'demo'; hour: number}>();
  const [records, setRecords] = useState<string[]>([]);
  const [view, setView] = useState<(typeof marketViews)[number]['id']>('overview');

  useEffect(() => {
    setExaltedRate('');
    setRateReference(undefined);
  }, [league, host, demoMode]);

  const request = async <T,>(path: string, signal: AbortSignal): Promise<T> => {
    const res = await fetch(host + path, {headers: token ? {Authorization: 'Bearer ' + token} : {}, signal});
    if (!res.ok) throw Error('HTTP ' + res.status);
    return res.json();
  };

  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    (async () => {
      if (demoMode) {
        if (!signal.aborted) {
          setLeagues(DEMO_LEAGUES);
          setLeague(prev => (DEMO_LEAGUES.includes(prev) ? prev : DEMO_LEAGUES[0]));
          setRecords(await read('trades', []));
          setFav(await read('watch', []));
          setMsg('Демо-режим: показана тестовая сводка, так как локальный рыночный сервер не подключён.');
        }
        return;
      }
      const ls = await read<string[]>('leagues:' + host, []);
      let live = ls;
      const local = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(host);
      const attempts = local && !ls.length ? 6 : 1;
      for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
          const current = await request<string[]>('/v1/leagues', AbortSignal.any([signal, AbortSignal.timeout(5000)]));
          if (signal.aborted) return;
          if (current.length) {
            live = current;
            await write('leagues:' + host, live);
            break;
          }
          setMsg('Рынок загружает историю GGG. На первом запуске это может занять время.');
        } catch (e) {
          if (signal.aborted) return;
          const status = attempt < attempts ? 'Проверяю подключение к локальному рынку…' :
            String(e) + (ls.length ? ' · последняя локальная копия' : ' · доступна демо-сводка');
          setMsg(status);
        }
        if (attempt < attempts) await retryDelay(signal);
        if (signal.aborted) return;
      }
      const previous = await read('league', '');
      if (!signal.aborted) {
        setLeagues(live);
        setLeague(live.includes(previous) ? previous : live[0] ?? '');
        setRecords(await read('trades', []));
        setFav(await read('watch', []));
      }
    })().catch(e => !signal.aborted && setMsg(String(e)));
    return () => controller.abort();
  }, [host, token, retry, demoMode]);

  useEffect(() => {
    if (!league) return;
    const controller = new AbortController();
    const {signal} = controller;
    setData(undefined);
    const key = 'market:' + host + ':' + league + ':' + pair + ':' + rev;
    (async () => {
      const pieces = pair.split('|');
      const baseQ = pieces.length === 2 ? pieces[rev ? 1 : 0] : undefined;
      const quoteQ = pieces.length === 2 ? pieces[rev ? 0 : 1] : undefined;

      if (demoMode) {
        const result = getDemoMarket(league, baseQ, quoteQ);
        if (signal.aborted) return;
        setData(result);
        if (!pair && result.pairs.length) {
          setPair(pairKey(result.pairs[0]));
        }
        return;
      }

      const query = new URLSearchParams({league});
      if (baseQ && quoteQ) {
        query.set('base', baseQ);
        query.set('quote', quoteQ);
      }
      let result: Market;
      try {
        result = await request<Market>('/v1/market?' + query, signal);
        if (signal.aborted) return;
        await write(key, result);
        setMsg('');
      } catch (e) {
        if (signal.aborted) return;
        const cache = await read<Market | null>(key, null);
        setMsg(String(e) + (cache ? ' · сохранённый снимок' : ' · нет соединения'));
        if (!cache) return;
        result = cache;
      }
      if (signal.aborted) return;
      setData(result);
      if (!pair && result.pairs.length) {
        const saved = await read('pair:' + league, '');
        if (signal.aborted) return;
        const initial =
          result.pairs.find(p => pairKey(p) === saved) ??
          result.pairs.find(p => [p.base, p.quote].every(v => ['Divine Orb', 'Exalted Orb'].includes(name(v)))) ??
          result.pairs[0];
        setPair(pairKey(initial));
      }
    })().catch(e => !signal.aborted && setMsg(String(e)));
    return () => controller.abort();
  }, [league, pair, host, token, rev, retry, demoMode]);

  const selected = pair.split('|');
  const base = name(selected[rev ? 1 : 0] ?? '');
  const quote = name(selected[rev ? 0 : 1] ?? '');
  const mode = flipModes.find(item => item.id === flipMode);
  const buyCurrency = mode?.currency[0] ?? quote;
  const sellCurrency = mode?.currency[1] ?? quote;
  const crossCurrency = buyCurrency !== sellCurrency;
  const exaltedPerDivine = Number(exaltedRate.trim().replace(',', '.'));
  const salePerBuy = mode ? flipConversion(...mode.currency, exaltedPerDivine) : 1;
  const referenceQuote = data?.league === league ? divineQuote(data.pairs) : null;
  const [buy, sell, qty, cost, drop, depth, gold] = values.map(Number);
  const calc = base && salePerBuy !== null ? flip(buy, sell, qty, cost, drop, values[5] === '' ? null : depth, salePerBuy) : null;
  const perGold = calc && gold > 0 ? calc.net / gold * 10_000 : NaN;
  const profitPerGold = Number.isFinite(perGold) ? perGold : null;
  const exchange: TradeExchange | undefined = crossCurrency && salePerBuy !== null
    ? {buyCurrency, salePerBuy, exaltedPerDivine, source: rateReference?.source ?? 'manual', hour: rateReference?.hour}
    : undefined;
  const draft: TradePlan | null = calc && league && Number.isSafeInteger(qty) && Number.isFinite(buy * qty + cost)
    && Number.isFinite(gold) && gold >= 0
    ? {league, base, quote: sellCurrency, quantity: qty, buy, sell, cost, gold, exchange}
    : null;
  const sample = data?.points.at(-1);
  const p =
    data?.league === league && sample?.base === selected[rev ? 1 : 0] && sample?.quote === selected[rev ? 0 : 1]
      ? sample
      : undefined;
  const equivalent = p ? convertAmount(amount, p.rate) : null;
  const favId = league + '|' + pair;

  function save<T>(key: string, v: T) {
    void write(key, v).catch(e => setMsg(String(e)));
  }

  const shown = (data?.pairs ?? [])
    .filter(p => [name(p.base), name(p.quote)].join(' ').toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => {
      const priority = (entry: Pair) =>
        Number(pairKey(entry) === pair) * 2 + Number(fav.includes(league + '|' + pairKey(entry)));
      return priority(b) - priority(a);
    });

  const movers = (data?.league === league ? data.pairs : [])
    .filter(p => p.previousRate && p.previousRate > 0)
    .map(p => ({pair: p, change: 100 * (p.rate / p.previousRate! - 1)}))
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, 12);

  const candidates = rankLeagueStartCandidates(data?.league === league ? data.pairs : [], 6);

  function selectPair(nextPair: Pair) {
    setPair(pairKey(nextPair));
    setRev(false);
    setValues(emptyTrade);
    save('pair:' + league, pairKey(nextPair));
  }

  function reversePair() {
    setRev(!rev);
    setValues(emptyTrade);
  }

  function openPair(nextPair: Pair) {
    selectPair(nextPair);
    setView('overview');
  }

  return (
    <>
      <div className="market-toolbar">
        <select
          aria-label="Лига"
          value={league}
          onChange={e => {
            setLeague(e.target.value);
            setPair('');
            setValues(emptyTrade);
            save('league', e.target.value);
          }}
        >
          {leagues.map(l => (
            <option key={l}>{l}</option>
          ))}
        </select>
        <button onClick={() => setRetry(retry + 1)}>Обновить</button>
        <button
          type="button"
          className={demoMode ? 'primary' : ''}
          onClick={() => {
            setDemoMode(d => !d);
            setPair('');
          }}
        >
          {demoMode ? 'Вернуться к live-серверу' : 'Загрузить демо-сводку'}
        </button>
        <small>{demoMode ? 'Демо-сводка' : 'GGG Currency Exchange · исполненные обмены'}</small>
      </div>
      <nav className="market-views" aria-label="Режимы рынка">
        {marketViews.map(item => <button key={item.id} aria-pressed={view === item.id} onClick={() => setView(item.id)}>
          <img src={`/icons/${item.icon}.png`} alt="" />{item.name}
        </button>)}
      </nav>
      {msg && <p role="status">{msg}</p>}

      {view === 'signals' && <><section className="market-signals">
        <details open={candidates.length > 0}>
          <summary>Отбор кандидатов старта лиги · ликвидность и сдвиг курса</summary>
          <p>
            Ранжирование по обороту и часовому сдвигу курса. Выбери пару, чтобы открыть график.
          </p>
          {candidates.length > 0 ? (
            <table className="item-differences">
              <thead>
                <tr>
                  <th>Пара</th>
                  <th>Курс</th>
                  <th>Изм. за час</th>
                  <th>Оборот (база)</th>
                  <th>Сигнал</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {candidates.map(c => (
                  <tr key={pairKey(c.pair)}>
                    <td>
                      <PairName {...c.pair} />
                    </td>
                    <td>{fmt(c.pair.rate)}</td>
                    <td className={(c.hourlyChangePct ?? 0) > 0 ? 'delta-pos' : (c.hourlyChangePct ?? 0) < 0 ? 'delta-neg' : ''}>
                      {c.hourlyChangePct === null ? '—' : `${c.hourlyChangePct > 0 ? '+' : ''}${fmt(c.hourlyChangePct)}%`}
                    </td>
                    <td>{fmt(c.pair.baseVolume)}</td>
                    <td>{c.reason}</td>
                    <td>
                      <button type="button" onClick={() => openPair(c.pair)}>
                        Открыть
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>Нет загруженных данных пар. Запусти рыночный сервер или нажми «Загрузить демо-сводку».</p>
          )}
        </details>
      </section>

      <section>
        <details>
          <summary>Тепловая карта · изменение за час</summary>
          <p>До 12 пар с наибольшим изменением среднего курса между двумя соседними часами.</p>
          <div className="heatmap">
            {movers.map(({pair: mp, change}) => (
              <button key={pairKey(mp)} className={change > 0 ? 'gain' : change < 0 ? 'loss' : ''} onClick={() => openPair(mp)}>
                <strong>
                  {change > 0 ? '+' : ''}
                  {fmt(change)}%
                </strong>
                <span>
                  <PairName {...mp} />
                </span>
                <small>
                  {fmt(mp.previousRate!)} → {fmt(mp.rate)}
                </small>
              </button>
            ))}
          </div>
          {!movers.length && <p>Нет сопоставимых данных за два соседних часа.</p>}
        </details>
      </section></>}

      {view === 'overview' && <div className="marketgrid">
        <section>
          <h2>Валютные пары</h2>
          <input placeholder="Найти валюту" value={filter} onChange={e => setFilter(e.target.value)} />
          <div className="pairlist">
            {shown.map(item => (
              <button key={pairKey(item)} className={pairKey(item) === pair ? 'chosen' : ''} onClick={() => selectPair(item)}>
                <PairName {...item} />
                {fav.includes(league + '|' + pairKey(item)) && <span aria-label="В избранном">★</span>}
              </button>
            ))}
          </div>
        </section>

        <section>
          <small>Исполненные обмены · 24 часа</small>
          <h2>
            {pair ? <PairName base={selected[rev ? 1 : 0]} quote={selected[rev ? 0 : 1]} /> : 'Выбери пару'}
          </h2>
          <div className="metric">{p ? fmt(p.rate) : '—'}</div>
          {pair && <small>{quote} за 1 {base}</small>}
          <label>
            {pair ? `Конвертер · сумма в ${base}` : 'Конвертер валют'}
            <input disabled={!p} inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} />
          </label>
          <output aria-live="polite">{equivalent === null ? '—' : '≈ ' + fmt(equivalent) + ' ' + quote}</output>
          <Chart points={p ? data?.points ?? [] : []} />
          {p && (
            <p>
              Последний час торгов: {new Date(p.hour * 1000).toLocaleString('ru')}
              <br />
              Оборот за период: {fmt(data!.points.reduce((a, pt) => a + pt.baseVolume, 0))} {base}
            </p>
          )}
          <div className="actions">
            <button
              disabled={!pair}
              onClick={reversePair}
            >
              ⇄ Направление
            </button>
            <button
              disabled={!pair}
              onClick={() => {
                const v = fav.includes(favId) ? fav.filter(x => x !== favId) : [...fav, favId];
                setFav(v);
                save('watch', v);
              }}
            >
              {fav.includes(favId) ? '★ В избранном' : '☆ В избранное'}
            </button>
            <button disabled={!pair} className="primary" onClick={() => setView('flip')}>Рассчитать флип</button>
          </div>
        </section>
      </div>}

      {view === 'flip' && <section>
        <h2>Расчёт сделки</h2>
        <div className="market-toolbar">
          <select aria-label="Валютная пара для флипа" value={pair} onChange={e => {
            const target = data?.pairs.find(item => pairKey(item) === e.target.value);
            if (target) selectPair(target);
          }}>
            {!pair && <option value="">Выбери валютную пару</option>}
            {pair && !data?.pairs.some(item => pairKey(item) === pair) &&
              <option value={pair}>{name(selected[0])} / {name(selected[1])}</option>}
            {data?.pairs.map(item => <option key={pairKey(item)} value={pairKey(item)}>
              {name(item.base)} / {name(item.quote)}
            </option>)}
          </select>
          <button disabled={!pair} onClick={reversePair}>⇄ Направление</button>
          {pair && <PairName base={selected[rev ? 1 : 0]} quote={selected[rev ? 0 : 1]} />}
        </div>
        <div className="fields">
          <label>Валюта покупки → продажи
            <select value={flipMode} onChange={event => {
              setFlipMode(event.target.value);
              setValues(emptyTrade);
            }}>
              <option value="pair">Валюта выбранной пары</option>
              {flipModes.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          {crossCurrency && <label>Курс · Exalted Orb за 1 Divine Orb
            <input inputMode="decimal" value={exaltedRate} onChange={event => {
              setExaltedRate(event.target.value);
              setRateReference(undefined);
            }} />
          </label>}
        </div>
        {crossCurrency && <div className="market-toolbar">
          {referenceQuote && <button onClick={() => {
            setExaltedRate(String(referenceQuote.rate));
            setRateReference({source: demoMode ? 'demo' : 'ggg', hour: referenceQuote.hour});
          }}>Взять курс из {demoMode ? 'демо-сводки' : 'сводки GGG'}</button>}
          {rateReference && <small>{rateReference.source === 'demo' ? 'Демо-сводка' : 'GGG'} · час {new Date(rateReference.hour * 1000).toLocaleString('ru')}</small>}
          {salePerBuy === null && <small>Для расчёта нужен положительный курс Exalted/Divine.</small>}
        </div>}
        <p>{base ? `Цены заявки за 1 ${base} вводятся вручную.` : 'Выбери валютную пару.'} Золото учитывается отдельно.</p>
        <div className="fields">
          {[
            buyCurrency ? `Покупка за единицу, ${buyCurrency}` : 'Покупка за единицу',
            sellCurrency ? `Продажа за единицу, ${sellCurrency}` : 'Продажа за единицу',
            'Количество',
            buyCurrency ? `Расходы, ${buyCurrency}` : 'Расходы в валюте покупки',
            'Снижение цены, %', 'Спрос по этой цене', 'Золото',
          ].map(
            (label, i) => (
              <label key={label}>
                {label}
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={values[i]}
                  placeholder={i === 5 ? 'Неизвестно' : '0'}
                  onChange={e => setValues(values.map((v, j) => (j === i ? e.target.value : v)))}
                />
              </label>
            ),
          )}
        </div>
        {calc && (
          <>
            <div className="market-results">
              <div><small>Плановая прибыль</small><strong>{fmt(calc.net)} {sellCurrency}</strong></div>
              <div><small>Безубыточность за единицу</small><strong>{fmt(calc.breakEven)} {sellCurrency}</strong></div>
              <div><small>При снижении цены</small><strong>{fmt(calc.stress)} {sellCurrency}</strong></div>
              {profitPerGold !== null && <div>
                <small>Прибыль на 10 000 золота</small><strong>{fmt(profitPerGold)} {sellCurrency}</strong>
              </div>}
            </div>
            <p>
              Запас {fmt(calc.margin * 100)}% · {calc.remaining === null ? 'Спрос не указан' : 'Остаток ' + fmt(calc.remaining) + ' ' + base} · золото{' '}
              {fmt(gold)}
            </p>
            <button
              disabled={!league}
              onClick={() => {
                const next = [[
                  new Date().toLocaleString(), league, base,
                  `${qty} × ${buy} ${buyCurrency} → ${sell} ${sellCurrency}`,
                  exchange && `курс ${exchange.exaltedPerDivine} Exalted за Divine`,
                  `итог ${fmt(calc.net)} ${sellCurrency}`, `золото ${gold}`,
                ].filter(Boolean).join(' · '), ...records];
                setRecords(next);
                save('trades', next);
              }}
            >
              Сохранить расчёт
            </button>
            <button type="button" onClick={() => setView('journal')}>К позициям и продажам</button>
          </>
        )}
      </section>}

      {view === 'journal' && <><TradeJournal
        league={league}
        draft={draft}
      />
      {records.length > 0 && (
        <section>
          <h2>Журнал расчётов</h2>
          {records.slice(0, 30).map((r, i) => (
            <p key={i}>{r}</p>
          ))}
        </section>
      )}</>}
    </>
  );
}
