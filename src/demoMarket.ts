import type {Market, Pair, Point} from '../shared/market';

const nowHour = Math.floor(Date.now() / 3600000) * 3600 - 3600;

function makeSeries(
  base: string,
  quote: string,
  baseRate: number,
  volBase: number,
  drift: number,
  phase: number,
  lastHourDelta: number,
): Point[] {
  const points: Point[] = [];
  for (let i = 23; i >= 0; i--) {
    const hour = nowHour - i * 3600;
    const wave = Math.sin((23 - i) * 0.45 + phase) * 0.03 + ((23 - i) / 23) * drift;
    const spike = i === 0 ? lastHourDelta : 0;
    const rate = Number((baseRate * (1 + wave + spike)).toFixed(4));
    const baseVolume = Math.round(volBase * (0.7 + Math.abs(Math.cos(i * 0.6 + phase)) * 0.6));
    const quoteVolume = Math.round(baseVolume * rate);
    points.push({
      base,
      quote,
      rate,
      previousRate: points.at(-1)?.rate ?? null,
      baseVolume,
      quoteVolume,
      hour,
      received: Date.now(),
    });
  }
  return points;
}

const DEMO_SERIES: Record<string, Point[]> = {
  'CurrencyModValues|CurrencyAddModToRare': makeSeries('CurrencyModValues', 'CurrencyAddModToRare', 118.5, 4200, 0.065, 0.4, 0.048),
  'CurrencyRerollRare|CurrencyAddModToRare': makeSeries('CurrencyRerollRare', 'CurrencyAddModToRare', 4.35, 19500, 0.042, 1.3, 0.024),
  'CurrencyRerollUnique|CurrencyAddModToRare': makeSeries('CurrencyRerollUnique', 'CurrencyAddModToRare', 2.8, 14800, -0.055, 2.1, -0.041),
  'CurrencyUpgradeToUnique|CurrencyAddModToRare': makeSeries('CurrencyUpgradeToUnique', 'CurrencyAddModToRare', 18.2, 3100, 0.095, 0.9, 0.062),
  'CurrencyModValues|CurrencyRerollRare': makeSeries('CurrencyModValues', 'CurrencyRerollRare', 27.2, 2600, 0.025, 2.7, 0.015),
  'GreaterJewellersOrb|CurrencyAddModToRare': makeSeries('GreaterJewellersOrb', 'CurrencyAddModToRare', 14.6, 5400, -0.038, 1.8, -0.032),
  'PerfectJewellersOrb|CurrencyModValues': makeSeries('PerfectJewellersOrb', 'CurrencyModValues', 3.45, 780, 0.082, 0.2, 0.074),
  'OmenOfWhittling|CurrencyModValues': makeSeries('OmenOfWhittling', 'CurrencyModValues', 4.8, 420, 0.11, 3.0, 0.088),
};

export const DEMO_LEAGUES = ['Forbidden Rites (Демо)', 'Standard (Демо)'];

export function getDemoMarket(league: string, base?: string, quote?: string): Market {
  const pairs: Pair[] = Object.values(DEMO_SERIES).map(series => {
    const last = series.at(-1)!;
    const prev = series.at(-2);
    return {
      base: last.base,
      quote: last.quote,
      rate: last.rate,
      previousRate: prev?.rate ?? null,
      baseVolume: last.baseVolume,
      quoteVolume: last.quoteVolume,
      hour: last.hour,
    };
  });

  let points: Point[] = [];
  if (base && quote) {
    const direct = DEMO_SERIES[`${base}|${quote}`];
    if (direct) {
      points = direct;
    } else {
      const reversed = DEMO_SERIES[`${quote}|${base}`];
      if (reversed) {
        points = reversed.map(pt => ({
          ...pt,
          base,
          quote,
          rate: Number((1 / pt.rate).toFixed(6)),
          previousRate: pt.previousRate ? Number((1 / pt.previousRate).toFixed(6)) : null,
          baseVolume: pt.quoteVolume,
          quoteVolume: pt.baseVolume,
        }));
      }
    }
  } else {
    points = DEMO_SERIES['CurrencyModValues|CurrencyAddModToRare'];
  }

  return {
    league,
    source: 'Демо-сводка (локальный сервер 127.0.0.1:4178 не запущен)',
    pairs,
    points,
    latest: nowHour,
  };
}
