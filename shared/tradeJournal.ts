export type TradePlan={league:string;base:string;quote:string;quantity:number;buy:number;sell:number;cost:number;gold:number};
export type TradeSale={quantity:number;price:number;cost:number;at:number};
export type TradePosition=TradePlan & {id:string;at:number;sales:TradeSale[]};

export function positionResult(position:TradePosition){
 const sold=position.sales.reduce((sum,sale)=>sum+sale.quantity,0);
 const proceeds=position.sales.reduce((sum,sale)=>sum+sale.quantity*sale.price-sale.cost,0);
 const unitCost=position.buy+position.cost/position.quantity;
 return {
  remaining:position.quantity-sold,
  realized:proceeds-sold*unitCost,
  target:position.quantity*(position.sell-position.buy)-position.cost,
 };
}

export function addSale(position:TradePosition,sale:TradeSale):TradePosition {
 const {quantity,price,cost}=sale;
 if(!Number.isSafeInteger(quantity)||quantity<=0||quantity>positionResult(position).remaining) {
  throw Error('Количество должно быть целым и не превышать остаток.');
 }
 if(!Number.isFinite(price)||price<=0||!Number.isFinite(cost)||cost<0||!Number.isFinite(price*quantity)) {
  throw Error('Укажи положительную цену и расходы от нуля.');
 }
 const updated={...position,sales:[...position.sales,sale]};
 if(!Number.isFinite(positionResult(updated).realized))throw Error('Сумма продаж слишком велика.');
 return updated;
}
