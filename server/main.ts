import Fastify from 'fastify';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {timingSafeEqual} from 'node:crypto';
import {Archive,type Digest} from './store.ts';
const root=process.env.DATA_DIR??'market-data'; mkdirSync(root,{recursive:true});
const store=new Archive(join(root,'market.sqlite'));const api=Fastify({logger:true});
const host=process.env.HOST??'127.0.0.1',token=process.env.MARKET_TOKEN;
if(!['127.0.0.1','localhost','::1'].includes(host)&&!token)throw Error('MARKET_TOKEN обязателен для сетевого сервера');
api.addHook('onRequest',async(req,reply)=>{
  const origin=req.headers.origin;
  if(origin && ['http://tauri.localhost','https://tauri.localhost','tauri://localhost','http://localhost:1420','http://127.0.0.1:1420','http://localhost:3000','http://127.0.0.1:3000'].includes(origin)){
    reply.header('Access-Control-Allow-Origin',origin).header('Vary','Origin').header('Access-Control-Allow-Headers','Authorization').header('Access-Control-Allow-Methods','GET,OPTIONS');
  }
  if(req.method==='OPTIONS')return reply.code(204).send();
  if(token){const actual=Buffer.from(req.headers.authorization??''),expected=Buffer.from('Bearer '+token);
    if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return reply.code(401).send({error:'Требуется ключ сервера'});}
});
api.options('/*',async()=>{});
const blockedUntil=new Map<string,number>();
async function upstream(url:string,etag?:string){
  const site=new URL(url).origin;
  if((blockedUntil.get(site)??0)>Date.now())throw Error('Источник временно ограничил запросы');
  const res=await fetch(url,{headers:{'User-Agent':process.env.MARKET_AGENT??'ExileDesk/0.1 personal market cache',...(etag?{'If-None-Match':etag}:{})},signal:AbortSignal.timeout(20000)});
  if(res.status===429){const retry=res.headers.get('retry-after')??'300';const end=/^\d+$/.test(retry)?Date.now()+Number(retry)*1000:Date.parse(retry);blockedUntil.set(site,Number.isFinite(end)?end:Date.now()+300000);}
  if(res.status!==304&&!res.ok)throw Error('Источник: HTTP '+res.status);return res;
}
let syncing=false;
async function sync(){
  if(syncing)return;syncing=true;
  try{
    const latest=(Math.floor(Date.now()/3600000)-1)*3600;
    for(let h=latest;h>latest-86400;h-=3600){
      if(store.db.prepare('SELECT 1 FROM hours WHERE hour=?').get(h))continue;
      const res=await upstream('https://web.poecdn.com/api/currency-exchange/poe2/'+h);
      store.ingest(h,await res.json() as Digest,Math.floor(Date.now()/1000));
    }
  }catch(e){api.log.warn(String(e))}finally{syncing=false}
}
api.get('/v1/leagues',async()=>store.leagues());
api.get<{Querystring:{league:string;base?:string;quote?:string}}>('/v1/market',async(req,reply)=>{
  if(typeof req.query.league!=='string')return reply.code(400).send({error:'Укажи лигу'});
  return store.market(req.query.league,req.query.base,req.query.quote);
});
const flights=new Map<string,Promise<unknown>>();
async function overview(url:string){
  const old=store.db.prepare('SELECT * FROM cache WHERE url=?').get(url);
  if(old && Date.now()-Number(old.fetched)<3600000)return {source:'poe.ninja',received:old.fetched,data:JSON.parse(String(old.json))};
  try{
    const res=await upstream(url,old?.etag as string);const data=res.status===304&&old?JSON.parse(String(old.json)):await res.json();
    const received=Date.now();store.db.prepare('INSERT OR REPLACE INTO cache VALUES(?,?,?,?)').run(url,res.headers.get('etag')??String(old?.etag??''),JSON.stringify(data),received);
    return {source:'poe.ninja',received,data};
  }catch(e){if(old)return {source:'poe.ninja',received:old.fetched,stale:true,data:JSON.parse(String(old.json))};throw e}
}
const exchangeCategories=new Set(['Currency','Essences','Ritual','Runes','SoulCores','Delirium']);
const itemCategories=new Set(['UniqueWeapons','UniqueArmours','UniqueAccessories','UniqueJewels','UniqueFlasks','UniqueCharms','UniqueTablets']);
api.get<{Querystring:{league:string;type:string}}>('/v1/overview',async(req,reply)=>{
  const {league,type}=req.query;
  if(!store.leagues().includes(league)||(!exchangeCategories.has(type)&&!itemCategories.has(type)))return reply.code(400).send({error:'Неизвестная лига или категория'});
  const category=exchangeCategories.has(type)?'exchange/current':'stash/current/item';
  const url='https://poe.ninja/poe2/api/economy/'+category+'/overview?'+new URLSearchParams({league,type});
  if(!flights.has(url))flights.set(url,overview(url).finally(()=>flights.delete(url)));
  try{return await flights.get(url)}catch(e){return reply.code(503).send({error:String(e)})}
});
await api.listen({host,port:Number(process.env.PORT??4178)});void sync();setInterval(()=>void sync(),300000).unref();
