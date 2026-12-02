import React, {useEffect, useMemo, useState} from 'react';
import {
  convertAmount,
  divineQuote,
  flip,
  flipConversion,
  rankLeagueStartCandidates,
  type FlipCurrency,
  type Market,
  type Pair,
  type Point,
} from '../shared/market';
import type {TradeExchange, TradePlan, TradePosition} from '../shared/tradeJournal';
import {CurrencyIcon, currencyName as name, currencyShortName} from './currencyArt';
import {DEMO_LEAGUES, getDemoMarket, getDemoSparkline} from './demoMarket';
import {GoldIcon} from './gameIcons';
import {isTauri, read, write} from './native';
import {TradeJournal} from './tradeJournal';

const fmt = (n: number, digits = 4) => n.toLocaleString('ru', {maximumFractionDigits: digits});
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

function PairIcons({base, quote, size = 24}: {base: string; quote: string; size?: number}) {
  return (
    <span className="pair-icon-stack">
      <CurrencyIcon id={base} size={size} />
      <CurrencyIcon id={quote} size={Math.max(16, Math.round(size * 0.78))} className="pair-icon-sub" />
    </span>
  );
}

function PairName({base, quote, compact = false}: Pick<Pair, 'base' | 'quote'> & {compact?: boolean}) {
  return (
    <span className="currency-pair">
      <CurrencyIcon id={base} size={compact ? 22 : 24} />
      <span>{compact ? currencyShortName(base) : name(base)}</span>
      <span className="currency-separator" aria-hidden="true">/</span>
      <CurrencyIcon id={quote} size={compact ? 20 : 22} />
      <span>{compact ? currencyShortName(quote) : name(quote)}</span>
    </span>
  );
}

function MiniSparkline({values, positive}: {values: number[]; positive: boolean}) {
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * 72;
      const y = 22 - ((v - lo) / span) * 18;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const stroke = positive ? '#9ee395' : '#f0a48a';
  return (
    <svg className="mini-spark" width="72" height="26" viewBox="0 0 72 26" aria-hidden="true">
      <polyline fill="none" stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" points={pts} />
    </svg>
  );
}

function TrendBadge({pct}: {pct: number | null}) {
  if (pct === null || !Number.isFinite(pct)) return <span className="trend-flat">0%</span>;
  const up = pct > 0.01;
  const down = pct < -0.01;
  return (
    <span className={`mono trend-val ${up ? 'delta-pos' : down ? 'delta-neg' : ''}`}>
      {up ? '▲ +' : down ? '▼ ' : ''}
      {fmt(pct, 1)}%
    </span>
  );
}

const marketViews = [
  {id: 'overview', name: 'Курсы и график', icon: 'divine'},
  {id: 'flip', name: 'Флип-верстак', icon: 'exalted'},
  {id: 'signals', name: 'Сканер и карта', icon: 'chaos'},
  {id: 'journal', name: 'Журнал сделок', icon: 'artificers'},
] as const;

const flipModes: readonly {id: string; label: string; currency: readonly [FlipCurrency, FlipCurrency]}[] = [
  {id: 'ee', label: 'Exalted → Exalted', currency: ['Exalted Orb', 'Exalted Orb']},
  {id: 'dd', label: 'Divine → Divine', currency: ['Divine Orb', 'Divine Orb']},
  {id: 'ed', label: 'Exalted → Divine', currency: ['Exalted Orb', 'Divine Orb']},
  {id: 'de', label: 'Divine → Exalted', currency: ['Divine Orb', 'Exalted Orb']},
];

const emptyTrade = ['', '', '10', '0', '5', '', '5000'];

function Chart({points, baseName, quoteName}: {points: Point[]; baseName: string; quoteName: string}) {
  const [hovered, setHovered] = useState<number | null>(null);
  if (!points.length) return <p>За выбранный период обменов нет.</p>;

  const lo = Math.min(...points.map(p => p.rate));
  const hi = Math.max(...points.map(p => p.rate));
  const avg = points.reduce((sum, pt) => sum + pt.rate, 0) / points.length;
  const end = points.at(-1)!.hour;
  const start = end - 23 * 3600;
  const x = (h: number) => 14 + ((h - start) / 82800) * 512;
  const y = (v: number) => 112 - ((v - lo) / (hi - lo || 1)) * 90;
  const maxVol = Math.max(...points.map(p => p.baseVolume), 1);

  const linePoints = points.map(pt => `${x(pt.hour).toFixed(1)},${y(pt.rate).toFixed(1)}`).join(' ');
  const areaPath =
    points.length > 1
      ? `M ${x(points[0].hour).toFixed(1)},118 L ${points
          .map(pt => `${x(pt.hour).toFixed(1)},${y(pt.rate).toFixed(1)}`)
          .join(' L ')} L ${x(points.at(-1)!.hour).toFixed(1)},118 Z`
      : '';

  const activePoint = hovered !== null ? points[hovered] : points.at(-1)!;

  return (
    <div className="market-chart-box">
      <div className="chart-readout">
        <span>
          {new Date(activePoint.hour * 1000).toLocaleTimeString('ru', {hour: '2-digit', minute: '2-digit'})}
          {' · '}
          <strong className="mono">{fmt(activePoint.rate)}</strong> {quoteName} за 1 {baseName}
        </span>
        <span className="mono muted">
          Объём часа: {fmt(activePoint.baseVolume, 0)} {currencyShortName(baseName)}
        </span>
      </div>

      <svg
        viewBox="0 0 540 160"
        role="img"
        aria-label="Почасовой курс и проторгованный объём"
        onMouseLeave={() => setHovered(null)}
      >
        <defs>
          <linearGradient id="exileChartGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#b6e7ae" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#b6e7ae" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[22, 67, 112].map(v => (
          <line key={v} x1="0" x2="540" y1={v} y2={v} stroke="#28312d" strokeDasharray="3 4" />
        ))}
        <line x1="14" x2="526" y1={y(avg)} y2={y(avg)} stroke="#4b6352" strokeDasharray="5 4" strokeWidth="1" />
        {areaPath && <path d={areaPath} fill="url(#exileChartGrad)" />}
        {points.length > 1 && (
          <polyline
            fill="none"
            stroke="#b6e7ae"
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={linePoints}
          />
        )}
        {points.map((pt, i) => {
          const cx = x(pt.hour);
          const cy = y(pt.rate);
          const volH = Math.max(2, (pt.baseVolume / maxVol) * 28);
          const isHot = hovered === i || (hovered === null && i === points.length - 1);
          return (
            <g key={pt.hour} onMouseEnter={() => setHovered(i)} style={{cursor: 'crosshair'}}>
              <rect x={cx - 10} y="10" width="20" height="145" fill="transparent" />
              <rect
                x={cx - 4.5}
                y={156 - volH}
                width="9"
                rx="2"
                height={volH}
                fill={isHot ? '#85be80' : '#3a5444'}
              />
              <circle
                cx={cx}
                cy={cy}
                r={isHot ? 4.5 : 2.3}
                fill={isHot ? '#e0ffd9' : '#b6e7ae'}
                stroke={isHot ? '#141817' : 'none'}
                strokeWidth="1.5"
              />
            </g>
          );
        })}
      </svg>

      <div className="chart-axis-meta">
        <span>Мин 24ч: <strong className="mono">{fmt(lo)}</strong></span>
        <span>Средн.: <strong className="mono">{fmt(avg)}</strong></span>
        <span>Макс 24ч: <strong className="mono">{fmt(hi)}</strong></span>
      </div>
    </div>
  );
}

export function MarketPage({host, token}: {host: string; token: string}) {
  const [leagues, setLeagues] = useState<string[]>([]);
  const [league, setLeague] = useState('');
  const [pair, setPair] = useState('');
  const [filter, setFilter] = useState('');
  const [shelfTab, setShelfTab] = useState<'all' | 'fav' | 'exalted' | 'divine'>('all');
  const [amount, setAmount] = useState('10');
  const [data, setData] = useState<Market>();
  const [msg, setMsg] = useState('');
  const [retry, setRetry] = useState(0);
  const [rev, setRev] = useState(false);
  const [fav, setFav] = useState<string[]>([]);
  const [demoMode, setDemoMode] = useState(false);
  const [values, setValues] = useState(emptyTrade);
  const [activeSpread, setActiveSpread] = useState<number | null>(5);
  const [flipMode, setFlipMode] = useState('pair');
  const [exaltedRate, setExaltedRate] = useState('');
  const [rateReference, setRateReference] = useState<{source: 'ggg' | 'demo'; hour: number}>();
  const [records, setRecords] = useState<string[]>([]);
  const [journalToast, setJournalToast] = useState('');
  const [view, setView] = useState<(typeof marketViews)[number]['id']>('overview');
  const [dragging, setDragging] = useState(false);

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
          setMsg('Демо-сводка · локальный рыночный сервер 127.0.0.1:4178 не запущен');
        }
        return;
      }
      const ls = await read<string[]>('leagues:' + host, []);
      let live = ls;
      const local = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(host);
      // In browser preview mode, probe quickly once and seamlessly fall back to demo snapshot instead of blocking 9s
      const attempts = isTauri() && local && !ls.length ? 6 : 1;
      const timeoutMs = isTauri() ? 5000 : 1200;
      let reachable = false;

      for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
          const current = await request<string[]>('/v1/leagues', AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]));
          if (signal.aborted) return;
          if (current.length) {
            live = current;
            reachable = true;
            await write('leagues:' + host, live);
            setMsg('');
            break;
          }
          setMsg('Рынок загружает историю GGG…');
        } catch (e) {
          if (signal.aborted) return;
          if (!isTauri() && !ls.length) {
            setDemoMode(true);
            return;
          }
          const status =
            attempt < attempts
              ? 'Проверяю подключение к локальному рынку…'
              : String(e) + (ls.length ? ' · последняя локальная копия' : ' · доступна демо-сводка');
          setMsg(status);
        }
        if (attempt < attempts) await retryDelay(signal);
        if (signal.aborted) return;
      }

      if (!reachable && !live.length && !isTauri()) {
        setDemoMode(true);
        return;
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
  const baseId = selected[rev ? 1 : 0] ?? '';
  const quoteId = selected[rev ? 0 : 1] ?? '';
  const base = name(baseId);
  const quote = name(quoteId);

  const sample = data?.points.at(-1);
  const p =
    data?.league === league && sample?.base === baseId && sample?.quote === quoteId
      ? sample
      : undefined;

  const referenceQuote = data?.league === league ? divineQuote(data.pairs) : null;
  const mode = flipModes.find(item => item.id === flipMode);
  const buyCurrency = mode?.currency[0] ?? quote;
  const sellCurrency = mode?.currency[1] ?? quote;
  const crossCurrency = buyCurrency !== sellCurrency;

  // Auto-populate Exalted/Divine rate when user selects cross-currency mode and rate is blank
  useEffect(() => {
    if (crossCurrency && !exaltedRate && referenceQuote) {
      setExaltedRate(String(referenceQuote.rate));
      setRateReference({source: demoMode ? 'demo' : 'ggg', hour: referenceQuote.hour});
    }
  }, [crossCurrency, exaltedRate, referenceQuote, demoMode]);

  // Auto-apply live market rate with spread preset when opening Flip tab with empty buy/sell
  function applySpreadPreset(spreadPct: number, targetRate?: number) {
    const rate = targetRate ?? p?.rate;
    setActiveSpread(spreadPct);
    if (!rate || !Number.isFinite(rate) || rate <= 0) return;
    const factor = spreadPct / 100;
    const buyVal = Number((rate * (1 - factor)).toFixed(rate >= 10 ? 2 : 4));
    const sellVal = Number((rate * (1 + factor)).toFixed(rate >= 10 ? 2 : 4));
    setValues(prev => [String(buyVal), String(sellVal), prev[2] || '10', prev[3] || '0', prev[4] || '5', prev[5], prev[6] || '5000']);
  }

  useEffect(() => {
    if (view === 'flip' && p?.rate && !values[0] && !values[1] && flipMode === 'pair') {
      applySpreadPreset(activeSpread ?? 5, p.rate);
    }
  }, [view, p?.rate, flipMode]);

  const exaltedPerDivine = Number(exaltedRate.trim().replace(',', '.'));
  const salePerBuy = mode ? flipConversion(...mode.currency, exaltedPerDivine) : 1;
  const [buy, sell, qty, cost, drop, depth, gold] = values.map(Number);
  const calc =
    base && salePerBuy !== null
      ? flip(buy, sell, qty, cost, drop, values[5] === '' ? null : depth, salePerBuy)
      : null;
  const perGold = calc && gold > 0 ? (calc.net / gold) * 10_000 : NaN;
  const profitPerGold = Number.isFinite(perGold) ? perGold : null;
  const totalCapital = Number.isFinite(buy * qty + cost) ? buy * qty + cost : 0;
  const roiPct = calc && totalCapital > 0 && salePerBuy !== null ? (calc.net / (totalCapital * salePerBuy)) * 100 : null;

  const exchange: TradeExchange | undefined =
    crossCurrency && salePerBuy !== null
      ? {buyCurrency, salePerBuy, exaltedPerDivine, source: rateReference?.source ?? 'manual', hour: rateReference?.hour}
      : undefined;
  const draft: TradePlan | null =
    calc &&
    league &&
    Number.isSafeInteger(qty) &&
    Number.isFinite(buy * qty + cost) &&
    Number.isFinite(gold) &&
    gold >= 0
      ? {league, base, quote: sellCurrency, quantity: qty, buy, sell, cost, gold, exchange}
      : null;

  const equivalent = p ? convertAmount(amount, p.rate) : null;
  const favId = league + '|' + pair;

  function save<T>(key: string, v: T) {
    void write(key, v).catch(e => setMsg(String(e)));
  }

  const pairChangePct = useMemo(() => {
    if (!p?.previousRate || p.previousRate <= 0) return null;
    return 100 * (p.rate / p.previousRate - 1);
  }, [p]);

  const periodVolume = useMemo(
    () => (p && data?.points ? data.points.reduce((a, pt) => a + pt.baseVolume, 0) : 0),
    [p, data?.points],
  );

  const shown = useMemo(() => {
    return (data?.pairs ?? [])
      .filter(item => {
        if (shelfTab === 'fav' && !fav.includes(league + '|' + pairKey(item))) return false;
        if (shelfTab === 'exalted' && name(item.quote) !== 'Exalted Orb') return false;
        if (shelfTab === 'divine' && name(item.quote) !== 'Divine Orb') return false;
        if (filter.trim()) {
          return [name(item.base), name(item.quote)].join(' ').toLowerCase().includes(filter.toLowerCase());
        }
        return true;
      })
      .sort((a, b) => {
        const priority = (entry: Pair) =>
          Number(pairKey(entry) === pair) * 2 + Number(fav.includes(league + '|' + pairKey(entry)));
        return priority(b) - priority(a);
      });
  }, [data?.pairs, shelfTab, fav, league, filter, pair]);

  const movers = useMemo(
    () =>
      (data?.league === league ? data.pairs : [])
        .filter(item => item.previousRate && item.previousRate > 0)
        .map(item => ({pair: item, change: 100 * (item.rate / item.previousRate! - 1)}))
        .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
        .slice(0, 12),
    [data, league],
  );

  const candidates = useMemo(
    () => rankLeagueStartCandidates(data?.league === league ? data.pairs : [], 8),
    [data, league],
  );

  function selectPair(nextPair: Pair, prefillFlip = false) {
    setPair(pairKey(nextPair));
    setRev(false);
    setFlipMode('pair');
    if (prefillFlip) {
      const spread = (activeSpread ?? 5) / 100;
      const bVal = Number((nextPair.rate * (1 - spread)).toFixed(nextPair.rate >= 10 ? 2 : 4));
      const sVal = Number((nextPair.rate * (1 + spread)).toFixed(nextPair.rate >= 10 ? 2 : 4));
      setValues([String(bVal), String(sVal), '10', '0', '5', '', '5000']);
    } else {
      setValues(emptyTrade);
    }
    save('pair:' + league, pairKey(nextPair));
  }

  function reversePair() {
    setRev(r => !r);
    setValues(emptyTrade);
  }

  function openPair(nextPair: Pair, targetView: 'overview' | 'flip' = 'overview') {
    selectPair(nextPair, targetView === 'flip');
    setView(targetView);
  }

  async function recordDealToJournal() {
    if (!draft || !calc) return;
    const existing = await read<TradePosition[]>('trade-positions', []);
    const nextPositions: TradePosition[] = [{...draft, id: crypto.randomUUID(), at: Date.now(), sales: []}, ...existing];
    await write('trade-positions', nextPositions);

    const summaryLine = [
      new Date().toLocaleString('ru'),
      league,
      base,
      `${qty} × ${buy} ${buyCurrency} → ${sell} ${sellCurrency}`,
      exchange && `курс ${exchange.exaltedPerDivine} Ex/Div`,
      `прибыль ${fmt(calc.net, 2)} ${sellCurrency}`,
      `золото ${fmt(gold, 0)}`,
    ]
      .filter(Boolean)
      .join(' · ');
    const nextRecs = [summaryLine, ...records];
    setRecords(nextRecs);
    await write('trades', nextRecs);
    setJournalToast('Сделка записана в журнал позиций');
    window.setTimeout(() => setJournalToast(''), 3500);
  }

  const pairDragType = 'application/x-exiledesk-pair';

  return (
    <div className="market-shell">
      {/* Top Toolbar */}
      <div className="market-top-row">
        <nav className="market-views" aria-label="Режимы рынка">
          {marketViews.map(item => (
            <button
              key={item.id}
              type="button"
              aria-pressed={view === item.id}
              onClick={() => setView(item.id)}
            >
              <CurrencyIcon id={item.icon} size={20} />
              <span>{item.name}</span>
            </button>
          ))}
        </nav>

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
          <button
            type="button"
            onClick={() => {
              setDemoMode(false);
              setRetry(r => r + 1);
            }}
          >
            {demoMode ? 'Повторить live' : 'Обновить'}
          </button>
          {!demoMode && (
            <button
              type="button"
              onClick={() => {
                setDemoMode(true);
                setPair('');
              }}
            >
              Демо-сводка
            </button>
          )}
        </div>
      </div>

      {msg && (
        <p role="status" className="market-status-note">
          {msg}
        </p>
      )}

      {/* VIEW 1: OVERVIEW (Visual Pair Shelf + Interactive Chart + Quick Converter) */}
      {view === 'overview' && (
        <div className="market-overview-grid">
          <section className="market-shelf-panel">
            <div className="sectionhead">
              <h2>Валютные пары</h2>
              <small className="mono">{shown.length}</small>
            </div>

            <div className="segmented" role="tablist" aria-label="Фильтр пар">
              {(
                [
                  ['all', 'Все'],
                  ['exalted', 'За Exalted'],
                  ['divine', 'За Divine'],
                  ['fav', `★ (${fav.length})`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`seg ${shelfTab === id ? 'on' : ''}`}
                  onClick={() => setShelfTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            <input
              aria-label="Найти валютную пару"
              placeholder="Быстрый фильтр валюты…"
              value={filter}
              onChange={e => setFilter(e.target.value)}
            />

            <div className="pair-cards-list">
              {!shown.length && <p className="muted">Пары не найдены</p>}
              {shown.map(item => {
                const key = pairKey(item);
                const selectedRow = key === pair;
                const change =
                  item.previousRate && item.previousRate > 0
                    ? 100 * (item.rate / item.previousRate - 1)
                    : null;
                const spark = demoMode ? getDemoSparkline(item.base, item.quote) : null;
                const isFav = fav.includes(league + '|' + key);

                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={selectedRow}
                    draggable
                    onDragStart={e => {
                      e.dataTransfer.setData(pairDragType, key);
                      setDragging(true);
                    }}
                    onDragEnd={() => setDragging(false)}
                    className={`pair-card ${selectedRow ? 'on' : ''}`}
                    onClick={() => selectPair(item)}
                  >
                    <PairIcons base={item.base} quote={item.quote} size={30} />
                    <span className="pair-card-info">
                      <strong>
                        {currencyShortName(item.base)} / {currencyShortName(item.quote)}
                        {isFav && <span className="fav-star" aria-label="В избранном"> ★</span>}
                      </strong>
                      <small className="mono">
                        1 → {fmt(item.rate, item.rate >= 10 ? 2 : 3)} {currencyShortName(item.quote)}
                      </small>
                    </span>
                    <span className="pair-card-right">
                      {spark && <MiniSparkline values={spark} positive={(change ?? 0) >= 0} />}
                      <TrendBadge pct={change} />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="market-detail-panel">
            <div className="exchange-hero-head">
              <div className="exchange-pair-title">
                {pair ? (
                  <>
                    <PairIcons base={baseId} quote={quoteId} size={38} />
                    <div>
                      <small>{demoMode ? 'Демо-сводка · 24 часа' : 'GGG Currency Exchange · 24 часа'}</small>
                      <h2>
                        {base} <span className="muted">→</span> {quote}
                      </h2>
                    </div>
                  </>
                ) : (
                  <h2>Выбери пару слева</h2>
                )}
              </div>

              <div className="actions" style={{margin: 0}}>
                <button type="button" disabled={!pair} onClick={reversePair}>
                  ⇄ Направление
                </button>
                <button
                  type="button"
                  disabled={!pair}
                  onClick={() => {
                    const v = fav.includes(favId) ? fav.filter(x => x !== favId) : [...fav, favId];
                    setFav(v);
                    save('watch', v);
                  }}
                >
                  {fav.includes(favId) ? '★ В избранном' : '☆ В избранное'}
                </button>
                <button
                  type="button"
                  disabled={!pair}
                  className="primary"
                  onClick={() => {
                    if (p?.rate) applySpreadPreset(activeSpread ?? 5, p.rate);
                    setView('flip');
                  }}
                >
                  В флип-верстак →
                </button>
              </div>
            </div>

            {/* 4 KPI Strip */}
            <div className="kpi-strip-4">
              <div className="kpi-tile">
                <small>Текущий курс</small>
                <strong className="mono accent-val">{p ? fmt(p.rate) : '—'}</strong>
                <small>{quote ? `${currencyShortName(quote)} / 1 ${currencyShortName(base)}` : ''}</small>
              </div>
              <div className="kpi-tile">
                <small>Сдвиг за час</small>
                <strong><TrendBadge pct={pairChangePct} /></strong>
                <small>{p?.previousRate ? `было ${fmt(p.previousRate)}` : '—'}</small>
              </div>
              <div className="kpi-tile">
                <small>Оборот 24ч</small>
                <strong className="mono">{p ? fmt(periodVolume, 0) : '—'}</strong>
                <small>{base ? currencyShortName(base) : ''}</small>
              </div>
              <div className="kpi-tile">
                <small>Ликвидность часа</small>
                <strong className="mono">{p ? fmt(p.baseVolume, 0) : '—'}</strong>
                <small>{p ? new Date(p.hour * 1000).toLocaleTimeString('ru', {hour: '2-digit', minute: '2-digit'}) : '—'}</small>
              </div>
            </div>

            <Chart points={p ? data?.points ?? [] : []} baseName={base} quoteName={quote} />

            {/* Visual Quick Converter (clickable amount chips, minimal typing) */}
            <div className="converter-card">
              <div className="converter-chips">
                <small>Быстрый расчёт:</small>
                {['1', '5', '10', '25', '100'].map(preset => (
                  <button
                    key={preset}
                    type="button"
                    className={`seg ${amount === preset ? 'on' : ''}`}
                    disabled={!p}
                    onClick={() => setAmount(preset)}
                  >
                    ×{preset}
                  </button>
                ))}
              </div>
              <div className="converter-flow">
                <div className="converter-side">
                  <CurrencyIcon id={baseId} size={28} />
                  <input
                    aria-label={pair ? `Сумма в ${base}` : 'Сумма'}
                    disabled={!p}
                    inputMode="decimal"
                    value={amount}
                    onChange={e => setAmount(e.target.value)}
                  />
                  <span>{currencyShortName(base)}</span>
                </div>
                <span className="converter-eq" aria-hidden="true">=</span>
                <output className="converter-side converter-out" aria-live="polite">
                  <CurrencyIcon id={quoteId} size={28} />
                  <strong className="mono">{equivalent === null ? '—' : fmt(equivalent, 2)}</strong>
                  <span>{currencyShortName(quote)}</span>
                </output>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* VIEW 2: VISUAL FLIP WORKBENCH */}
      {view === 'flip' && (
        <div className="flip-workbench-grid">
          {/* Compact visual pair picker on the left */}
          <section className="flip-picker-col">
            <h2>Выбор пары</h2>
            <div
              className={'flip-slot' + (dragging ? ' ready' : '')}
              onDragOver={e => {
                if (e.dataTransfer.types.includes(pairDragType)) e.preventDefault();
              }}
              onDrop={e => {
                e.preventDefault();
                setDragging(false);
                const target = data?.pairs.find(item => pairKey(item) === e.dataTransfer.getData(pairDragType));
                if (target) selectPair(target, true);
              }}
            >
              {pair ? (
                <PairName base={baseId} quote={quoteId} compact />
              ) : (
                <strong>Перетащи или выбери пару</strong>
              )}
              {p && <small className="mono">{fmt(p.rate)}</small>}
            </div>

            <div className="pair-cards-list compact">
              {(data?.pairs ?? []).map(item => {
                const key = pairKey(item);
                const activeCard = key === pair;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={activeCard}
                    draggable
                    onDragStart={e => {
                      e.dataTransfer.setData(pairDragType, key);
                      setDragging(true);
                    }}
                    onDragEnd={() => setDragging(false)}
                    className={`pair-card compact ${activeCard ? 'on' : ''}`}
                    onClick={() => selectPair(item, true)}
                  >
                    <PairIcons base={item.base} quote={item.quote} size={26} />
                    <span className="pair-card-info">
                      <strong>{currencyShortName(item.base)} / {currencyShortName(item.quote)}</strong>
                      <small className="mono">{fmt(item.rate, 3)}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Main Visual Flip Calculator */}
          <section className="flip-calc-col">
            <div className="sectionhead">
              <div>
                <h2>Флип-верстак</h2>
                <small>Кликай пресеты спреда и объёма — ручной ввод только для точной корректировки</small>
              </div>
              <button type="button" disabled={!pair} onClick={reversePair}>
                ⇄ Направление
              </button>
            </div>

            {/* Visual Deal Flow Diagram */}
            {pair && (
              <div className="deal-flow-banner">
                <div className="deal-node">
                  <CurrencyIcon id={buyCurrency} size={32} />
                  <div>
                    <small>Закупка (Bid)</small>
                    <strong className="mono">{buy > 0 ? fmt(buy) : '—'} {currencyShortName(buyCurrency)}</strong>
                  </div>
                </div>
                <div className="deal-arrow">
                  <CurrencyIcon id={baseId} size={26} />
                  <span className="mono">×{qty > 0 ? fmt(qty, 0) : '0'} {currencyShortName(base)}</span>
                </div>
                <div className="deal-node">
                  <CurrencyIcon id={sellCurrency} size={32} />
                  <div>
                    <small>Продажа (Ask)</small>
                    <strong className="mono">{sell > 0 ? fmt(sell) : '—'} {currencyShortName(sellCurrency)}</strong>
                  </div>
                </div>
              </div>
            )}

            {/* Quick Visual Presets: Spread, Quantity, Gold, Stress */}
            <div className="flip-preset-panel">
              <div className="flip-preset-row">
                <span className="flip-preset-label">Спред от рынка</span>
                <div className="segmented" style={{margin: 0}}>
                  {[3, 5, 8, 12].map(sp => (
                    <button
                      key={sp}
                      type="button"
                      disabled={!p?.rate}
                      className={`seg ${activeSpread === sp ? 'on' : ''}`}
                      onClick={() => applySpreadPreset(sp)}
                    >
                      ±{sp}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="flip-preset-row">
                <span className="flip-preset-label">Количество</span>
                <div className="segmented" style={{margin: 0}}>
                  {['1', '5', '10', '25', '50', '100'].map(q => (
                    <button
                      key={q}
                      type="button"
                      className={`seg ${values[2] === q ? 'on' : ''}`}
                      onClick={() => setValues(prev => prev.map((v, idx) => (idx === 2 ? q : v)))}
                    >
                      ×{q}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flip-preset-row">
                <span className="flip-preset-label">
                  <GoldIcon size={15} /> Золото
                </span>
                <div className="segmented" style={{margin: 0}}>
                  {[
                    ['0', '0'],
                    ['5000', '5k'],
                    ['15000', '15k'],
                    ['50000', '50k'],
                    ['100000', '100k'],
                  ].map(([rawG, lbl]) => (
                    <button
                      key={rawG}
                      type="button"
                      className={`seg ${values[6] === rawG ? 'on' : ''}`}
                      onClick={() => setValues(prev => prev.map((v, idx) => (idx === 6 ? rawG : v)))}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flip-preset-row">
                <span className="flip-preset-label">Стресс падения</span>
                <div className="segmented" style={{margin: 0}}>
                  {['0', '5', '10', '15'].map(dr => (
                    <button
                      key={dr}
                      type="button"
                      className={`seg ${values[4] === dr ? 'on' : ''}`}
                      onClick={() => setValues(prev => prev.map((v, idx) => (idx === 4 ? dr : v)))}
                    >
                      −{dr}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Currency Mode Selector with Game Icons */}
            <fieldset className="deal-modes">
              <legend>Валюта сделки (покупка → продажа)</legend>
              <button
                type="button"
                aria-pressed={flipMode === 'pair'}
                onClick={() => {
                  if (flipMode !== 'pair') {
                    setFlipMode('pair');
                    setValues(emptyTrade);
                  }
                }}
              >
                По паре
              </button>
              {flipModes.map(item => (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  aria-label={item.label}
                  aria-pressed={flipMode === item.id}
                  onClick={() => {
                    if (flipMode !== item.id) {
                      setFlipMode(item.id);
                      setValues(emptyTrade);
                    }
                  }}
                >
                  <CurrencyIcon id={item.currency[0]} size={20} /> → <CurrencyIcon id={item.currency[1]} size={20} />
                </button>
              ))}
            </fieldset>

            {crossCurrency && (
              <div className="cross-rate-bar">
                <label style={{margin: 0, flex: 1}}>
                  Курс: Exalted за 1 Divine
                  <input
                    inputMode="decimal"
                    value={exaltedRate}
                    onChange={event => {
                      setExaltedRate(event.target.value);
                      setRateReference(undefined);
                    }}
                  />
                </label>
                {referenceQuote && (
                  <button
                    type="button"
                    onClick={() => {
                      setExaltedRate(String(referenceQuote.rate));
                      setRateReference({source: demoMode ? 'demo' : 'ggg', hour: referenceQuote.hour});
                    }}
                  >
                    Взять курс ({fmt(referenceQuote.rate, 1)})
                  </button>
                )}
              </div>
            )}

            {/* Fine-tune compact numeric inputs */}
            <div className="fields flip-compact-fields">
              {[
                {idx: 0, label: `Покупка (${currencyShortName(buyCurrency)})`},
                {idx: 1, label: `Продажа (${currencyShortName(sellCurrency)})`},
                {idx: 2, label: 'Количество'},
                {idx: 6, label: 'Золото'},
              ].map(field => (
                <label key={field.idx}>
                  {field.label}
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={values[field.idx]}
                    onChange={e => {
                      setActiveSpread(null);
                      setValues(values.map((v, j) => (j === field.idx ? e.target.value : v)));
                    }}
                  />
                </label>
              ))}
            </div>

            <details className="flip-advanced-details">
              <summary>Дополнительные параметры (доп. расходы, глубина стакана)</summary>
              <div className="fields">
                <label>
                  Доп. расходы ({currencyShortName(buyCurrency)})
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={values[3]}
                    onChange={e => setValues(values.map((v, j) => (j === 3 ? e.target.value : v)))}
                  />
                </label>
                <label>
                  Спрос по цене продажи
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="Неизвестно"
                    value={values[5]}
                    onChange={e => setValues(values.map((v, j) => (j === 5 ? e.target.value : v)))}
                  />
                </label>
              </div>
            </details>

            {/* Visual Profit & Risk Dashboard */}
            {calc && (
              <div className="flip-result-dashboard">
                <div className="market-results">
                  <div className={calc.net >= 0 ? 'res-good' : 'res-bad'}>
                    <small>Чистая прибыль</small>
                    <strong className="mono">
                      {calc.net >= 0 ? '+' : ''}
                      {fmt(calc.net, 2)} {currencyShortName(sellCurrency)}
                    </strong>
                    {roiPct !== null && (
                      <small className="mono">ROI {roiPct >= 0 ? '+' : ''}{fmt(roiPct, 1)}% · маржа {fmt(calc.margin * 100, 1)}%</small>
                    )}
                  </div>
                  <div>
                    <small>Безубыточность / шт.</small>
                    <strong className="mono">{fmt(calc.breakEven, 3)} {currencyShortName(sellCurrency)}</strong>
                    <small>Мин. цена продажи</small>
                  </div>
                  <div className={calc.stress >= 0 ? 'res-good' : 'res-bad'}>
                    <small>Стресс (−{drop}%)</small>
                    <strong className="mono">
                      {calc.stress >= 0 ? '+' : ''}
                      {fmt(calc.stress, 2)} {currencyShortName(sellCurrency)}
                    </strong>
                    <small>{calc.stress >= 0 ? 'Остаётся в плюсе' : 'Уйдёт в минус'}</small>
                  </div>
                  <div>
                    <small>За 10 000 золота</small>
                    <strong className="mono">
                      {profitPerGold !== null ? `${fmt(profitPerGold, 2)} ${currencyShortName(sellCurrency)}` : '—'}
                    </strong>
                    <small>Потрачено {fmt(gold, 0)} золота</small>
                  </div>
                </div>

                {/* Visual Margin Gauge */}
                <div className="margin-gauge-bar">
                  <div className="margin-gauge-labels">
                    <span>Закупка: {fmt(calc.breakEven, 2)}</span>
                    <span>Маржа: {fmt(calc.margin * 100, 1)}%</span>
                    <span>Цель: {fmt(sell, 2)}</span>
                  </div>
                  <div className="exile-progress-track">
                    <div
                      className={`exile-progress-fill ${calc.net < 0 ? 'danger' : ''}`}
                      style={{width: `${Math.max(4, Math.min(100, Math.abs(calc.margin) * 400))}%`}}
                    />
                  </div>
                </div>

                <div className="actions">
                  <button
                    type="button"
                    className="primary"
                    disabled={!draft}
                    onClick={() => void recordDealToJournal()}
                  >
                    Записать сделку в журнал
                  </button>
                  <button type="button" onClick={() => setView('journal')}>
                    Открыть журнал позиций
                  </button>
                  {journalToast && <small role="status" className="delta-pos">{journalToast}</small>}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* VIEW 3: SIGNALS & HEATMAP (Visual Cards, Always Visible) */}
      {view === 'signals' && (
        <>
          <section className="market-signals">
            <div className="sectionhead">
              <div>
                <h2>Кандидаты для флипа · ликвидность и движение</h2>
                <small>Отбор по обороту и часовому сдвигу курса · 1 клик переносит пару прямо в флип-верстак</small>
              </div>
            </div>

            {candidates.length > 0 ? (
              <div className="opportunity-grid">
                {candidates.map(c => (
                  <article key={pairKey(c.pair)} className="opportunity-card">
                    <div className="opp-head">
                      <PairIcons base={c.pair.base} quote={c.pair.quote} size={32} />
                      <div>
                        <strong>{currencyShortName(c.pair.base)} / {currencyShortName(c.pair.quote)}</strong>
                        <small className="mono">{fmt(c.pair.rate)} {currencyShortName(c.pair.quote)}</small>
                      </div>
                      <TrendBadge pct={c.hourlyChangePct} />
                    </div>

                    <div className="opp-meter">
                      <div className="opp-meter-meta">
                        <span>Ликвидность</span>
                        <span className="mono">{fmt(c.pair.baseVolume, 0)} / ч</span>
                      </div>
                      <div className="exile-progress-track">
                        <div className="exile-progress-fill" style={{width: `${Math.round(c.volumeScore * 100)}%`}} />
                      </div>
                    </div>

                    <small className="muted">{c.reason}</small>

                    <div className="actions" style={{margin: '8px 0 0'}}>
                      <button type="button" className="primary" onClick={() => openPair(c.pair, 'flip')}>
                        Флип →
                      </button>
                      <button type="button" onClick={() => openPair(c.pair, 'overview')}>
                        График
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p>Нет загруженных данных пар. Нажми «Демо-сводка» или запусти локальный рыночный сервер.</p>
            )}
          </section>

          <section>
            <div className="sectionhead">
              <h2>Тепловая карта · изменение за час</h2>
              <small>Топ пар по изменению среднего курса между соседними часами</small>
            </div>
            <div className="heatmap">
              {movers.map(({pair: mp, change}) => (
                <button
                  key={pairKey(mp)}
                  type="button"
                  className={change > 0 ? 'gain' : change < 0 ? 'loss' : ''}
                  onClick={() => openPair(mp, 'flip')}
                >
                  <div className="heatmap-head">
                    <PairIcons base={mp.base} quote={mp.quote} size={24} />
                    <strong>
                      {change > 0 ? '▲ +' : '▼ '}
                      {fmt(change, 1)}%
                    </strong>
                  </div>
                  <span>{currencyShortName(mp.base)} / {currencyShortName(mp.quote)}</span>
                  <small className="mono">
                    {fmt(mp.previousRate!, 2)} → {fmt(mp.rate, 2)}
                  </small>
                </button>
              ))}
            </div>
            {!movers.length && <p>Нет сопоставимых данных за два соседних часа.</p>}
          </section>
        </>
      )}

      {/* VIEW 4: TRADE JOURNAL */}
      {view === 'journal' && (
        <>
          <TradeJournal league={league} draft={draft} />
          {records.length > 0 && (
            <section>
              <h2>История расчётов</h2>
              {records.slice(0, 30).map((r, i) => (
                <p key={i} className="journal-record-row">{r}</p>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
