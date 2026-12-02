export type Pair = {previousRate?:number|null;base:string;quote:string;rate:number;baseVolume:number;quoteVolume:number;hour:number};
export type Point = Pair & {received:number};
export type Market = {league:string;source:string;pairs:Pair[];points:Point[];latest:number};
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
