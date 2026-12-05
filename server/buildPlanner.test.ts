import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {iceNovaBuildFilename} from '../shared/iceNovaLeveling.ts';

test('downloaded planner exposes upcoming shared-tree picks without advancing ascendancy',()=>{
  type Node = {id:string;level_interval:[number,number];additional_text:string};
  const file=JSON.parse(readFileSync(new URL('../public/'+iceNovaBuildFilename,import.meta.url),'utf8'));
  const nodes:Node[]=file.passives;
  const common=nodes.filter(n=>!n.id.startsWith('Ascendancy'));
  assert.equal(common.length,80);
  common.forEach((node,i)=>{
    assert.equal(Number(node.additional_text.match(/№(\d+)/)?.[1]),i+1);
    assert.ok(node.level_interval[0]>=(common[i-1]?.level_interval[0]??1));
    assert.equal(node.level_interval[1],100);
  });
  for(const [level,count] of [[1,8],[5,11],[8,16],[15,26],[60,80]]){
    assert.equal(common.filter(n=>n.level_interval[0]<=level).length,count);
  }
  assert.equal(nodes.filter(n=>n.id.startsWith('Ascendancy')).length,8);
});
