import React,{useState} from 'react';
import {dropPlans,nextDrops,pickKey} from '../shared/dropPriority';
import {Gem} from './gemChip';

const targets:Record<string,string[][]>={
 act1:[['Contagion','Unleash','Magnified Area I'],['Volcano','Controlled Destruction','Concentrated Area']],
 act2:[['Ice Nova','Ice Bite I','Rising Tempest','Freeze'],['Snap','Magnified Area I','Rising Tempest'],['Ember Fusillade','Multishot II','Considered Casting','Controlled Destruction'],['Orb of Storms','Unleash','Overabundance I'],['Frost Bomb','Spell Echo','Overabundance I']],
 act3:[['Frost Wall','Spell Cascade','Considered Casting','Rising Tempest'],['Frost Bomb','Overabundance I','Spell Cascade','Cooldown Recovery I']],
 act4:[['Ice Nova','Ice Bite II','Rising Tempest','Freeze','Magnified Area II'],['Frost Wall','Spell Cascade','Considered Casting','Rising Tempest','Deliberation']],
 interlude:[['Siphon Elements','Clarity I','Harmonic Remnants II'],['Blasphemy','Elemental Weakness']]
};
const swaps:Record<string,[string,string]>={
 act1:['Controlled Destruction: Spark → Volcano → Ember Fusillade (level 14+, Skill Gem 5).','Use a staff with +spell levels and added spell damage. Fire levels help until Frost Wall.'],
 act2:['When Ice Nova + Snap are ready: move Magnified Area I from Contagion to Snap. Move Unleash to Orb of Storms.','Keep the spell staff. Optional set II: Changeling Talisman for Pounce.'],
 act3:['After Trial of Chaos, with Storm’s Recollection, level 31 and 57 INT: move Considered Casting from Ember Fusillade to Frost Wall.','Look for a Gelid Staff with +cold or all spell levels. Item level 36+ for +3–4 cold levels.'],
 act4:['Greater Jeweller’s Orb: open Ice Nova’s fourth slot first, then Frost Wall’s.','Prioritise spell levels on Gelid Staff, then extra damage, spell damage and cast speed.'],
 interlude:['At 100 Spirit: add Siphon Elements with Clarity I.','Before maps, check spell levels on your staff; keep the old one until the replacement is better.']
};
export function RandomGemPlan({act,build}:{act:string;build:string}){
 const plan=dropPlans[act];
 const key='exile:drop-plan:'+JSON.stringify([build,act]);
 const [done,setDone]=useState<string[]>(()=>{try{const v=JSON.parse(localStorage.getItem(key)??'[]');return Array.isArray(v)?v:[]}catch{return []}});
 const [tiers,setTiers]=useState({Skill:0,Support:0});
 function save(v:string[]){setDone(v);try{localStorage.setItem(key,JSON.stringify(v))}catch{}}
 if(!plan)return null;
 return <div className="drop-plan"><header><b>Random drop priorities</b>{done.length>0&&<button onClick={()=>save([])}>Reset</button>}</header><small className="drop-help">Match your uncut gem level. Already have a pick? Mark it ✓.</small>
 {(['Skill','Support'] as const).map(kind=>{
 const rows=nextDrops(plan[kind],tiers[kind],done);
 const row=(p:typeof rows[number],i:number)=><div className="drop-row" key={pickKey(p)}><span className="drop-rank">{i+1}</span><div><div className="drop-chain"><Gem name={p[1]}/>{p[2]&&<> → <Gem name={p[2]}/></>}</div><small>{p[0]?'Gem level '+p[0]+'+':'Level upgrade'}{p[3]?' · '+p[3]:''}</small></div><button title="Already owned — show next" aria-label={'Already own: '+p[1]+(p[2]?' for '+p[2]: '')} onClick={()=>save([...done,pickKey(p)])}>✓</button></div>;
 return <div key={kind} className="drop-column"><label><img width="20" height="20" src={'/icons/uncut-'+kind+'.png'} alt=""/><strong>Uncut {kind}</strong><select aria-label={'Level of Uncut '+kind} value={tiers[kind]} onChange={e=>setTiers({...tiers,[kind]:Number(e.target.value)})}><option value={0}>All levels</option>{Array.from({length:kind==='Skill'?20:5},(_,i)=><option key={i} value={i+1}>Lv. {i+1}</option>)}</select></label>
 {rows.length?rows.map(row):<small>Save this gem. No remaining picks at this level.</small>}
 </div>})}<div className="drop-targets"><b>Target links</b>{targets[act].map(([skill,...supports])=><div key={skill} className="gem-link"><Gem name={skill}/>{supports.map(s=><Gem key={s} name={s}/>)}</div>)}</div><aside className="gear-strip"><div><b>Skill swap</b>{swaps[act][0]}</div><div><b>Weapon check</b>{swaps[act][1]}</div></aside></div>
}
