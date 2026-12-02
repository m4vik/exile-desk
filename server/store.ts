import { DatabaseSync } from 'node:sqlite';
import type {Market,Pair,Point} from '../shared/market.ts';
export type Digest={next_change_id:number;markets:{league:string;market_pair:string[];volume_traded:Record<string,number>}[]};
export class Archive {
  db:DatabaseSync;
  constructor(path:string){
    this.db=new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS hours(hour INTEGER PRIMARY KEY,received INTEGER,next INTEGER);
      CREATE TABLE IF NOT EXISTS pairs(league TEXT,base TEXT,quote TEXT,hour INTEGER,a REAL,b REAL,PRIMARY KEY(league,base,quote,hour));
      CREATE INDEX IF NOT EXISTS by_hour ON pairs(league,hour);
      CREATE TABLE IF NOT EXISTS cache(url TEXT PRIMARY KEY,etag TEXT,json TEXT,fetched INTEGER);`);
  }
  ingest(hour:number,data:Digest,received:number){
    if(!Number.isSafeInteger(data.next_change_id)||data.next_change_id<hour||!Array.isArray(data.markets))throw Error('Некорректный ответ GGG');
    if(data.next_change_id===hour)return false;
    const insert=this.db.prepare('INSERT OR REPLACE INTO pairs VALUES(?,?,?,?,?,?)');
    this.db.exec('BEGIN');
    try {
      for(const row of data.markets){
        const [base,quote]=row.market_pair;
        const a=row.volume_traded[base], b=row.volume_traded[quote];
        if(typeof base!=='string'||typeof quote!=='string'||typeof row.league!=='string'||![a,b].every(Number.isFinite))throw Error('Некорректный рынок GGG');
        if(a>0 && b>0)insert.run(row.league,base,quote,hour,a,b);
      }
      this.db.prepare('INSERT OR REPLACE INTO hours VALUES(?,?,?)').run(hour,received,data.next_change_id);
      this.db.exec('COMMIT');return true;
    } catch(e){this.db.exec('ROLLBACK');throw e}
  }
  leagues(){return this.db.prepare('SELECT DISTINCT league FROM pairs ORDER BY league').all().map(r=>String(r.league))}
  market(league:string,base?:string,quote?:string):Market {
    const latest=Number(this.db.prepare('SELECT MAX(hour) AS h FROM hours').get()?.h??0);
    const pairs=this.db.prepare('SELECT p.base,p.quote,p.hour,p.a AS baseVolume,p.b AS quoteVolume,p.b/p.a AS rate,old.b/old.a AS previousRate FROM pairs p LEFT JOIN pairs old ON old.league=p.league AND old.base=p.base AND old.quote=p.quote AND old.hour=p.hour-3600 WHERE p.league=? AND p.hour=? ORDER BY p.base,p.quote').all(league,latest) as unknown as Pair[];
    const points=base && quote?this.db.prepare(`SELECT base,quote,hour,a AS baseVolume,b AS quoteVolume,b/a AS rate,received FROM pairs JOIN hours USING(hour)
      WHERE league=? AND ((base=? AND quote=?) OR (base=? AND quote=?)) AND hour>? ORDER BY hour`).all(league,base,quote,quote,base,latest-86400) as unknown as Point[]:[];
    return {league,source:'GGG Currency Exchange',pairs,latest,points:points.map(p=>p.base===base?p:{...p,base:base!,quote:quote!,rate:1/p.rate,baseVolume:p.quoteVolume,quoteVolume:p.baseVolume})};
  }
}
