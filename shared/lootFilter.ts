export type FilterRule={line:number;action:string;body:string[]};
export function filterRules(source:string):FilterRule[]{
 const rules:FilterRule[]=[];
 for(const [index,raw] of source.replace(/^\uFEFF/,'').split(/\r?\n/).entries()){
  const line=raw.trim();
  const header=line.match(/^(Show|Hide|Minimal)(?:\s*(?:#.*)?)$/);
  if(header)rules.push({line:index+1,action:header[1],body:[]});
  else if(line.startsWith('Import '))rules.push({line:index+1,action:'Import',body:[line]});
  else if(line&&!line.startsWith('#'))rules.at(-1)?.body.push(line);
 }
 return rules;
}

export function previewStyle(rule:FilterRule){
 const style:{color?:string;backgroundColor?:string;borderColor?:string;fontSize?:number}={};
 for(const line of rule.body){
  const color=line.match(/^(SetTextColor|SetBackgroundColor|SetBorderColor)\s+(\d+)\s+(\d+)\s+(\d+)(?:\s+(\d+))?(?:\s*#.*)?$/);
  if(color){
   const [red,green,blue,alpha]=color.slice(2).map(Number);
   if([red,green,blue,alpha||0].some(n=>n>255))continue;
   const key=color[1]==='SetTextColor'?'color':color[1]==='SetBorderColor'?'borderColor':'backgroundColor';
   style[key]=`rgba(${red},${green},${blue},${color[5]===undefined?1:alpha/255})`;
  }
  const font=line.match(/^SetFontSize\s+(\d+)(?:\s*#.*)?$/);
  if(font&&Number(font[1])>=1&&Number(font[1])<=45)style.fontSize=Number(font[1]);
 }
 return style;
}

export function baseTypeRule(action:'Show'|'Hide',name:string){
 const base=name.trim();
 if(!base||/["\r\n]/.test(base))throw Error('Введи точное имя базы без кавычек.');
 return action+'\n    BaseType == "'+base+'"\n';
}
import type {MaterialQuote} from './materialPrices';


export function priceTiers(quotes:MaterialQuote[],minimum:number,high:number){
 if(!Number.isFinite(minimum)||!Number.isFinite(high)||minimum<=0||high<=minimum)throw Error('Верхний порог должен быть выше нижнего, оба — больше нуля.');
 const names=new Map<string,number>();
 for(const {name,price} of quotes){
  if(!name||/["\\\r\n]/.test(name)||!Number.isFinite(price)||price<minimum)continue;
  names.set(name,Math.max(names.get(name)??0,price));
 }
 const sorted=[...names].sort((a,b)=>b[1]-a[1]);
 return {high:sorted.filter(([,price])=>price>=high),medium:sorted.filter(([,price])=>price<high)};
}

export function applyPriceTiers(source:string,category:string,tiers:ReturnType<typeof priceTiers>,note:string){
 if(!/^[A-Za-z]+$/.test(category))throw Error('Неизвестная категория.');
 const start='# Exile Desk price tiers '+category;
 const end='# End Exile Desk price tiers '+category;
 const prior=new RegExp('^'+start+'\\r?\\n[\\s\\S]*?^'+end+'(?:\\r?\\n(?:\\r?\\n)?|$)','gm');
 const body=source.replace(/^\uFEFF/,'').replace(prior,'');
 const blocks=[[tiers.high,'255 212 110','40'],[tiers.medium,'153 221 255','34']] as const;
 const rules=blocks.flatMap(([items,color,size])=>{
  const result:string[]=[];
  for(let i=0;i<items.length;i+=16){
   const bases=items.slice(i,i+16).map(([name])=>'"'+name+'"').join(' ');
   result.push('Show\n    BaseType == '+bases+'\n    SetBorderColor '+color+' 255\n    SetFontSize '+size);
  }
  return result;
 });
 if(!rules.length)throw Error('Ни один материал не достиг нижнего порога.');
 return [start,'# '+note.replace(/[\r\n]/g,' '),...rules,end,'',body].join('\n');
}
