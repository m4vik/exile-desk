export type DropPick = readonly [tier:number, gem:string, target?:string, note?:string];
export type DropPlan = {Skill:DropPick[];Support:DropPick[]};
export const dropPlans:Record<string,DropPlan>={
 act1:{Skill:[[1,'Frost Bomb',undefined,'If not taken from Renly'],[1,'Contagion',undefined,'If missed in Clearfell'],[3,'Essence Drain'],[3,'Volcano'],[5,'Ember Fusillade',undefined,'Save until level 14']],
 Support:[[1,'Controlled Destruction','Spark','Move to Volcano later'],[1,'Unleash','Contagion'],[1,'Magnified Area I','Contagion'],[1,'Concentrated Area','Volcano','While using Volcano']]},
 act2:{Skill:[[5,'Ember Fusillade',undefined,'From level 14'],[5,'Snap',undefined,'Switch together with Ice Nova'],[1,'Ice Nova',undefined,'Use level 1 if available'],[3,'Orb of Storms'],[7,'Mana Tempest',undefined,'From level 22']],
 Support:[[1,'Overabundance I','Orb of Storms'],[2,'Spell Echo','Frost Bomb'],[1,'Overabundance I','Frost Bomb','Second copy; pair with Spell Echo'],[1,'Ice Bite I','Ice Nova'],[2,'Multishot II','Ember Fusillade'],[2,'Rising Tempest','Ice Nova'],[2,'Considered Casting','Ember Fusillade'],[2,'Rising Tempest','Snap','Second copy']]},
 act3:{Skill:[[9,'Frost Wall',undefined,'After second ascendancy · level 31 · 57 INT'],[7,'Elemental Weakness','Blasphemy','After Ignagduk · 60 Spirit']],
 Support:[[1,'Spell Cascade','Frost Wall'],[1,'Spell Cascade','Frost Bomb','Second copy; after Secrets of the Orb'],[3,'Ice Bite II','Ice Nova'],[3,'Magnified Area II','Snap'],[3,'Cooldown Recovery I','Frost Bomb','Third socket']]},
 act4:{Skill:[[2,'Ice Nova',undefined,'Only if higher than the skill level and INT allows'],[10,'Frost Wall',undefined,'Only if higher than the skill level and INT allows']],
 Support:[[4,'Cooldown Recovery II','Frost Bomb'],[4,'Efficiency II','Mana Tempest'],[3,'Magnified Area II','Ice Nova','Fourth socket'],[3,'Deliberation','Frost Wall','Fourth socket']]},
 interlude:{Skill:[[2,'Ice Nova',undefined,'Only if higher than the skill level and INT allows'],[10,'Frost Wall',undefined,'Only if higher than the skill level and INT allows']],
 Support:[[1,'Clarity I','Siphon Elements','At 100 Spirit'],[3,'Harmonic Remnants II','Siphon Elements','After Clarity I']]}
};
export const pickKey=(p:DropPick)=>JSON.stringify(p.slice(0,3));
export function nextDrops(rows:DropPick[],tier:number,done:string[]){
 return rows.filter(p=>(!tier||p[0]<=tier)&&!done.includes(pickKey(p)));
}
