export type Pair = {previousRate?:number|null;base:string;quote:string;rate:number;baseVolume:number;quoteVolume:number;hour:number};
export type Point = Pair & {received:number};
export type Market = {league:string;source:string;pairs:Pair[];points:Point[];latest:number};

export type FlipCandidate = {
  pair: Pair;
  hourlyChangePct: number | null;
  volumeScore: number;
  spreadOpportunity: number;
  reason: string;
};

export function convertAmount(input:string,rate:number){
  if(!/^\d+(?:[.,]\d+)?$/.test(input.trim())||!Number.isFinite(rate)||rate<=0)return null;
  const result=Number(input.trim().replace(',','.'))*rate;
  return Number.isFinite(result)?result:null;
}

export function flip(buy:number,sell:number,quantity:number,cost:number,drop:number,depth:number|null,salePerBuy=1) {
  if (![buy,sell,quantity,cost,drop,salePerBuy].every(Number.isFinite) || Math.min(buy,sell,quantity,salePerBuy)<=0 || cost<0 || drop<0 || drop>100 || (depth!==null && (!Number.isFinite(depth)||depth<0))) return null;
  const purchase=buy*salePerBuy;
  const expenses=cost*salePerBuy;
  const breakEven=purchase+expenses/quantity;
  const net=(sell-purchase)*quantity-expenses;
  const stress=(sell*(1-drop/100)-purchase)*quantity-expenses;
  const margin=(sell-breakEven)/sell;
  if (![net,breakEven,stress,margin].every(Number.isFinite)) return null;
  return {net,breakEven,margin,stress,remaining:depth===null?null:Math.max(0,quantity-depth)};
}

export type FlipCurrency = 'Exalted Orb' | 'Divine Orb';

export function flipConversion(buy: FlipCurrency, sell: FlipCurrency, exaltedPerDivine: number) {
  if (buy === sell) return 1;
  if (!Number.isFinite(exaltedPerDivine) || exaltedPerDivine <= 0) return null;
  const rate = buy === 'Divine Orb' ? exaltedPerDivine : 1 / exaltedPerDivine;
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

export function divineQuote(pairs: readonly Pair[]) {
  const isDivine = (id: string) => id.split('/').at(-1) === 'CurrencyModValues';
  const isExalted = (id: string) => id.split('/').at(-1) === 'CurrencyAddModToRare';
  let latest: {hour: number; rate: number} | null = null;
  for (const pair of pairs) {
    if (!Number.isFinite(pair.rate) || pair.rate <= 0 || (latest && pair.hour <= latest.hour)) continue;
    if (isDivine(pair.base) && isExalted(pair.quote)) latest = {hour: pair.hour, rate: pair.rate};
    else if (isExalted(pair.base) && isDivine(pair.quote) && Number.isFinite(1 / pair.rate)) {
      latest = {hour: pair.hour, rate: 1 / pair.rate};
    }
  }
  return latest;
}

/**
 * Ranks league-start flip candidates transparently from raw GGG hourly snapshots.
 * Combines liquidity (base & quote volume) with hourly price movement so players
 * see high-turnover pairs where spreads typically widen early in a league.
 */
export function rankLeagueStartCandidates(pairs: Pair[], limit = 8): FlipCandidate[] {
  const valid = pairs.filter(
    p => Number.isFinite(p.rate) && p.rate > 0 && Number.isFinite(p.baseVolume) && p.baseVolume > 0,
  );
  if (!valid.length) return [];

  const maxLogVol = Math.max(...valid.map(p => Math.log10(p.baseVolume + p.quoteVolume + 1)), 1);

  return valid
    .map(pair => {
      const hourlyChangePct =
        pair.previousRate && pair.previousRate > 0
          ? 100 * (pair.rate / pair.previousRate - 1)
          : null;
      const volumeScore = Math.log10(pair.baseVolume + pair.quoteVolume + 1) / maxLogVol;
      const volatility = hourlyChangePct === null ? 0 : Math.min(Math.abs(hourlyChangePct), 35) / 35;
      // Prioritize high-liquidity pairs with noticeable movement (not illiquid spikes)
      const spreadOpportunity = Number((volumeScore * 0.65 + volatility * 0.35).toFixed(4));
      const reason =
        hourlyChangePct !== null && Math.abs(hourlyChangePct) >= 3
          ? 'Высокий оборот + сдвиг курса за час'
          : 'Стабильная ликвидность для частых заявок';
      return {pair, hourlyChangePct, volumeScore, spreadOpportunity, reason};
    })
    .sort((a, b) => b.spreadOpportunity - a.spreadOpportunity)
    .slice(0, limit);
}
