export async function openPob(text:string){
 let xml=text.trim();
 if(!xml.startsWith('<')){
  const bytes=Uint8Array.from(atob(xml.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  xml=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).text();
 }
 const doc=new DOMParser().parseFromString(xml,'application/xml');
 const build=doc.querySelector('PathOfBuilding > Build');
 if(!build||doc.querySelector('parsererror'))throw Error('Нужен код экспорта или XML из PoB2');
 const title=[build.getAttribute('className'),build.getAttribute('ascendClassName')].filter(Boolean).join(' · ')||'PoB2';
 return {doc,title};
}

export type GearSet={id:string;title:string;slots:{name:string;text:string}[]};
export type PobGear={title:string;active:string;sets:GearSet[]};
export async function readPobGear(input:string):Promise<PobGear>{
 const {doc,title}=await openPob(input);
 const items=doc.querySelector('PathOfBuilding > Items');
 if(!items)throw Error('В билде нет экипировки.');
 const texts=new Map([...items.querySelectorAll(':scope > Item')].map(item=>
  [item.getAttribute('id'),item.textContent?.trim()??'']));
 const groups=[...items.querySelectorAll(':scope > ItemSet')];
 const sets=(groups.length?groups:[items]).map((group,i)=>({
  id:group.getAttribute('id')??String(i+1),
  title:group.getAttribute('title')||'Набор '+(i+1),
  slots:[...group.querySelectorAll(':scope > Slot')].flatMap(slot=>{
   const name=slot.getAttribute('name'),id=slot.getAttribute('itemId');
   const text=id&&id!=='0'?texts.get(id):undefined;
   return name&&text?[{name,text}]:[];
  }),
 })).filter(set=>set.slots.length);
 if(!sets.length)throw Error('В билде нет предметов, назначенных в слоты.');
 return {title,active:items.getAttribute('activeItemSet')??sets[0].id,sets};
}
