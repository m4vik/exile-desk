import test from 'node:test';
import assert from 'node:assert/strict';
import {dropPlans,nextDrops,pickKey} from '../shared/dropPriority.ts';
test('random support drop: tier gates and two distinct destinations for Overabundance',()=>{
 const rows=dropPlans.act2.Support;
 assert.equal(nextDrops(rows,1,[])[0][2],'Orb of Storms');
 const next=nextDrops(rows,1,[pickKey(rows[0])]);
 assert.equal(next[0][2],'Frost Bomb');assert.ok(next.every(p=>p[0]<=1));
 assert.equal(nextDrops(rows,2,[pickKey(rows[0])])[0][1],'Spell Echo');
});
