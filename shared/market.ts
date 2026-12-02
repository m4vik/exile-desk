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

export function flip(buy:number,sell:number,quantity:number,cost:number,drop:number,depth:number|null) {
  if (![buy,sell,quantity,cost,drop].every(Number.isFinite) || Math.min(buy,sell,quantity)<=0 || cost<0 || drop<0 || drop>100 || (depth!==null && (!Number.isFinite(depth)||depth<0))) return null;
  const breakEven=buy+cost/quantity;
  return {net:(sell-buy)*quantity-cost,breakEven,margin:(sell-breakEven)/sell,stress:(sell*(1-drop/100)-buy)*quantity-cost,remaining:depth===null?null:Math.max(0,quantity-depth)};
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
