export type Side='prefix'|'suffix';
export type Modifier={name:string;side:Side;group:string;protected?:boolean};
export type Entry=Modifier & {weight:number;minLevel?:number};
export type CraftItem={name:string;rarity:'magic'|'rare';limit:number;rareLimit?:number;level?:number;mods:Modifier[]};
export type Operation='exalt'|'augment'|'annul'|'regal'|'chaos';
export type Outcome={mod:Modifier;removed?:Modifier;weight:number;item:CraftItem};

function removeModifier(item:CraftItem,side?:Side):Outcome[]{
 return item.mods.flatMap((mod,index)=>{
  if(mod.protected||(side&&mod.side!==side))return [];
  return [{mod,weight:1,item:{...item,mods:item.mods.filter((_,n)=>n!==index)}}];
 });
}

function addModifier(item:CraftItem,pool:Entry[],side?:Side):Outcome[]{
 const used=new Set(item.mods.map(mod=>mod.group));
 const counts={prefix:0,suffix:0};
 for(const mod of item.mods)counts[mod.side]++;
 return pool.flatMap(({weight,minLevel,...mod})=>{
  if((side&&mod.side!==side)||counts[mod.side]>=item.limit||used.has(mod.group)||!Number.isFinite(weight)||weight<=0||
    (minLevel!==undefined&&(item.level===undefined||item.level<minLevel)))return [];
  return [{mod,weight,item:{...item,mods:[...item.mods,mod]}}];
 });
}

export function craftOutcomes(item:CraftItem,operation:Operation,pool:Entry[],side?:Side):Outcome[]{
 switch(operation){
  case 'annul': return removeModifier(item,side);
  case 'regal':
   return item.rarity==='magic'?addModifier({...item,rarity:'rare',limit:item.rareLimit??3},pool,side):[];
  case 'chaos': {
   if(item.rarity!=='rare')return [];
   const removals=removeModifier(item,side);
   const branches=removals.map(removal=>({removed:removal.mod,outcomes:addModifier(removal.item,pool)}));
   const weights=branches.map(branch=>branch.outcomes.reduce((sum,outcome)=>sum+outcome.weight,0));
   if(weights.some(weight=>weight<=0||!Number.isFinite(weight)))return [];
   return branches.flatMap((branch,index)=>branch.outcomes.map(outcome=>({
    ...outcome,removed:branch.removed,weight:(outcome.weight/weights[index])/removals.length,
   })));
  }
  case 'exalt': return item.rarity==='rare'?addModifier(item,pool,side):[];
  case 'augment': return item.rarity==='magic'?addModifier(item,pool,side):[];
 }
}

export function rollCraft(options:Outcome[],fraction:number){
 const total=options.reduce((sum,entry)=>sum+entry.weight,0);
 if(!Number.isFinite(total)||total<=0||!Number.isFinite(fraction)||fraction<0||fraction>=1)return undefined;
 let roll=total*fraction;
 for(const entry of options){
  roll-=entry.weight;
  if(roll<0)return entry;
 }
 return options.at(-1);
}

export function readAffixes(text:string,weighted:false):Modifier[];
export function readAffixes(text:string,weighted:true):Entry[];
export function readAffixes(text:string,weighted:boolean){
 return text.split(/\r?\n/).flatMap<Modifier|Entry>((line,index)=>{
  if(!line.trim())return [];
  const [side,group,name,last,...extra]=line.split('|').map(s=>s.trim());
  if((side!=='prefix'&&side!=='suffix')||!group||!name||extra.length||
    (weighted?(!last||!Number.isFinite(Number(last))||Number(last)<=0):(last!==undefined&&last!=='lock'))){
   throw Error('Проверь формат строки '+(index+1)+'.');
  }
  const mod:Modifier={side,group,name};
  return weighted?[{...mod,weight:Number(last)}]:[{...mod,protected:last==='lock'}];
 });
}
