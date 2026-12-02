import assert from 'node:assert/strict';
import test from 'node:test';
import {addSale,positionResult,type TradePosition} from '../shared/tradeJournal.ts';

test('Фактические продажи списывают себестоимость только проданной части позиции',()=>{
 const position:TradePosition={id:'test',at:1,league:'Standard',base:'Chaos',quote:'Divine',quantity:10,buy:2,sell:4,cost:5,gold:100,sales:[]};
 const first=addSale(position,{quantity:4,price:3,cost:1,at:2});
 assert.deepEqual(positionResult(first),{remaining:6,realized:1,target:15});
 assert.equal(position.sales.length,0);
 assert.throws(()=>addSale(first,{quantity:7,price:3,cost:0,at:3}));
 const final=addSale(first,{quantity:6,price:4,cost:0,at:3});
 assert.deepEqual(positionResult(final),{remaining:0,realized:10,target:15});
});

test('Межвалютная позиция фиксирует себестоимость и списывает её пропорционально продажам',()=>{
 const position:TradePosition={
  id:'cross',at:1,league:'Standard',base:'Chaos',quote:'Divine Orb',quantity:10,buy:200,sell:4,cost:500,gold:100,sales:[],
  exchange:{buyCurrency:'Exalted Orb',salePerBuy:0.01,exaltedPerDivine:100,source:'ggg',hour:3600},
 };
 const partial=addSale(position,{quantity:4,price:4,cost:1,at:2});
 assert.deepEqual(positionResult(partial),{remaining:6,realized:5,target:15});
 assert.equal(partial.exchange,position.exchange);
});
