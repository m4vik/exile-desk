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

const styleCommands = ['SetTextColor', 'SetBackgroundColor', 'SetBorderColor', 'SetFontSize', 'PlayAlertSound'] as const;
export type StyleCommand = typeof styleCommands[number];
const validRange = (value: string, min: number, max: number) =>
 /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max;

function validateStyle(command: string, args: string[]): string | null {
 if (command === 'SetFontSize' && (args.length !== 1 || !validRange(args[0], 1, 45)))
  return 'Размер текста должен быть от 1 до 45.';
 if (command.endsWith('Color') && ((args.length !== 3 && args.length !== 4) || args.some(n => !validRange(n, 0, 255))))
  return 'Нужны три компонента RGB и необязательная прозрачность от 0 до 255.';
 if (command === 'PlayAlertSound' && (args.length < 1 || args.length > 2 ||
    (args[0] !== 'None' && !validRange(args[0], 1, 16)) ||
    (args[1] !== undefined && !validRange(args[1], 0, 300))))
  return 'Укажи звук от 1 до 16 или None, громкость от 0 до 300.';
 return null;
}

export function checkFilter(source: string) {
 const errors: {line: number; message: string}[] = [];
 let inBlock = false;
 let hasRule = false;
 for (const [index, raw] of source.replace(/^\uFEFF/, '').split(/\r?\n/).entries()) {
  const tokens = raw.match(/"[^"]*"|[^\s"#]+|#.*|"/g) ?? [];
  const comment = tokens.findIndex(token => token.startsWith('#'));
  const [command, ...args] = comment < 0 ? tokens : tokens.slice(0, comment);
  if (!command) continue;
  const add = (message: string) => errors.push({line: index + 1, message});
  if (command === 'Show' || command === 'Hide' || command === 'Minimal') {
   hasRule = inBlock = true;
   if (args.length) add('Заголовок блока должен стоять на отдельной строке.');
   continue;
  }
  if (command === 'Import') {
   hasRule = true;
   inBlock = false;
   if (!/^"[^"]+"$/.test(args[0] ?? '') || args.length > 2 || (args[1] && args[1] !== 'Optional'))
    add('Укажи путь Import в кавычках и при необходимости Optional.');
   else if (/^"Exile Desk \(managed\)\.filter"$/i.test(args[0]))
    add('Фильтр не может импортировать самого себя.');
   continue;
  }
  if (!inBlock) add('Команда должна быть внутри блока Show, Hide или Minimal.');
  else if (args.includes('"')) add('Закрой кавычки в условии или действии.');
  else if (styleCommands.some(style => style === command)) {
   const error = validateStyle(command, args);
   if (error) add(error);
  }
 }
 if (!hasRule && !errors.length) errors.push({line: 1, message: 'Добавь хотя бы один блок или Import.'});
 return errors;
}

export function editFilterStyle(source: string, blockLine: number, command: StyleCommand, args: string[]) {
 const rules = filterRules(source);
 const ruleIndex = rules.findIndex(rule => rule.line === blockLine);
 const rule = rules[ruleIndex];
 if (!rule || rule.action === 'Import') throw Error('Выбери блок показа или скрытия.');
 const error = validateStyle(command, args);
 if (error) throw Error(error);
 const lines = source.split(/\r?\n/);
 const end = rules[ruleIndex + 1]?.line;
 const bodyEnd = end === undefined ? lines.length : end - 1;
 const commandPattern = new RegExp('^\\s*' + command + '(?:\\s|$)');
 const body = lines.slice(blockLine, bodyEnd).filter(line => !commandPattern.test(line));
 return [
  ...lines.slice(0, blockLine), '    ' + command + ' ' + args.join(' '),
  ...body, ...lines.slice(bodyEnd),
 ].join(source.includes('\r\n') ? '\r\n' : '\n');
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
