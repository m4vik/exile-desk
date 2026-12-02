import {TradeJournal} from './tradeJournal';
import React, {useEffect, useState} from 'react';
import {convertAmount, flip, rankLeagueStartCandidates, type Market, type Pair, type Point} from '../shared/market';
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
  const [values, setValues] = useState(['', '', '1', '0', '5', '', '0']);
  const [records, setRecords] = useState<string[]>([]);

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
      try {
        live = await request<string[]>('/v1/leagues', signal);
        if (live.length) await write('leagues:' + host, live);
        else throw Error('Сервер загружает архив');
      } catch (e) {
        if (!signal.aborted) {
          setMsg(String(e) + (ls.length ? ' · последняя локальная копия' : ' · сервер цен не запущен (доступна демо-сводка)'));
        }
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
  const [buy, sell, qty, cost, drop, depth, gold] = values.map(Number);
  const calc = flip(buy, sell, qty, cost, drop, values[5] === '' ? null : depth);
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
    .sort((a, b) => Number(fav.includes(league + '|' + pairKey(b))) - Number(fav.includes(league + '|' + pairKey(a))));

  const movers = (data?.league === league ? data.pairs : [])
    .filter(p => p.previousRate && p.previousRate > 0)
    .map(p => ({pair: p, change: 100 * (p.rate / p.previousRate! - 1)}))
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, 12);

  const candidates = rankLeagueStartCandidates(data?.league === league ? data.pairs : [], 6);

  function selectPair(nextPair: Pair) {
    setPair(pairKey(nextPair));
    setRev(false);
    setValues(['', '', '1', '0', '5', '', '0']);
    save('pair:' + league, pairKey(nextPair));
  }

  return (
    <>
      <div className="actions">
        <select
          aria-label="Лига"
          value={league}
          onChange={e => {
            setLeague(e.target.value);
            setPair('');
            setValues(['', '', '1', '0', '5', '', '0']);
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
        <small>{demoMode ? 'Демо-сводка (офлайн)' : 'GGG Currency Exchange'}</small>
      </div>
      {msg && <p role="status">{msg}</p>}

      <section>
        <details open={candidates.length > 0}>
          <summary>Отбор кандидатов старта лиги · ликвидность и сдвиг курса</summary>
          <p>
            Ранжирование по исходному обороту и часовому сдвигу курса. Нажми на пару, чтобы сразу открыть график и расчёт
            сделки.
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
                      {name(c.pair.base)} / {name(c.pair.quote)}
                    </td>
                    <td>{fmt(c.pair.rate)}</td>
                    <td className={(c.hourlyChangePct ?? 0) > 0 ? 'delta-pos' : (c.hourlyChangePct ?? 0) < 0 ? 'delta-neg' : ''}>
                      {c.hourlyChangePct === null ? '—' : `${c.hourlyChangePct > 0 ? '+' : ''}${fmt(c.hourlyChangePct)}%`}
                    </td>
                    <td>{fmt(c.pair.baseVolume)}</td>
                    <td>{c.reason}</td>
                    <td>
                      <button type="button" onClick={() => selectPair(c.pair)}>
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
              <button key={pairKey(mp)} className={change > 0 ? 'gain' : change < 0 ? 'loss' : ''} onClick={() => selectPair(mp)}>
                <strong>
                  {change > 0 ? '+' : ''}
                  {fmt(change)}%
                </strong>
                <span>
                  {name(mp.base)} / {name(mp.quote)}
                </span>
                <small>
                  {fmt(mp.previousRate!)} → {fmt(mp.rate)}
                </small>
              </button>
            ))}
          </div>
          {!movers.length && <p>Нет сопоставимых данных за два соседних часа.</p>}
        </details>
      </section>

      <div className="marketgrid">
        <section>
          <h2>Валютные пары</h2>
          <input placeholder="Найти валюту" value={filter} onChange={e => setFilter(e.target.value)} />
          <div className="pairlist">
            {shown.map(item => (
              <button key={pairKey(item)} className={pairKey(item) === pair ? 'chosen' : ''} onClick={() => selectPair(item)}>
                {fav.includes(league + '|' + pairKey(item)) ? '★ ' : ''}
                {name(item.base)} <small>/ {name(item.quote)}</small>
              </button>
            ))}
          </div>
        </section>

        <section>
          <small>Исполненные обмены · 24 часа</small>
          <h2>
            {base || 'Выбери пару'} {quote && ' / ' + quote}
          </h2>
          <div className="metric">{p ? fmt(p.rate) : '—'}</div>
          <small>
            {quote} за 1 {base}
          </small>
          <label>
            Конвертер · сумма в {base}
            <input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} />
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
              onClick={() => {
                setRev(!rev);
                setValues(['', '', '1', '0', '5', '', '0']);
              }}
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
          </div>
        </section>
      </div>

      <section>
        <h2>Расчёт сделки</h2>
        <div className="fields">
          {['Покупка за единицу', 'Продажа за единицу', 'Количество', 'Расходы в валюте', 'Снижение цены, %', 'Спрос по этой цене', 'Золото'].map(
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
            <p>
              Прибыль <strong>{fmt(calc.net)} {quote}</strong> · безубыточность {fmt(calc.breakEven)} · при снижении{' '}
              {fmt(calc.stress)}
              <br />
              Запас {fmt(calc.margin * 100)}% · {calc.remaining === null ? 'Спрос не указан' : 'Остаток ' + fmt(calc.remaining) + ' ' + base} · золото{' '}
              {fmt(gold)}
            </p>
            <button
              disabled={!p}
              onClick={() => {
                const next = [
                  new Date().toLocaleString() +
                    ' · ' +
                    league +
                    ' · ' +
                    base +
                    ' / ' +
                    quote +
                    ' · ' +
                    qty +
                    ' × ' +
                    buy +
                    ' → ' +
                    sell +
                    ' · итог ' +
                    fmt(calc.net) +
                    ' · золото ' +
                    gold,
                  ...records,
                ];
                setRecords(next);
                save('trades', next);
              }}
            >
              Сохранить расчёт
            </button>
          </>
        )}
      </section>

      <TradeJournal
        league={league}
        draft={
          calc &&
          league &&
          base &&
          quote &&
          Number.isSafeInteger(qty) &&
          Number.isFinite(buy * qty + cost) &&
          Number.isFinite(calc.net) &&
          Number.isFinite(gold) &&
          gold >= 0
            ? {league, base, quote, quantity: qty, buy, sell, cost, gold}
            : null
        }
      />
      {records.length > 0 && (
        <section>
          <h2>Журнал расчётов</h2>
          {records.slice(0, 30).map((r, i) => (
            <p key={i}>{r}</p>
          ))}
        </section>
      )}
    </>
  );
}
