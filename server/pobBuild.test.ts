import assert from 'node:assert/strict';
import test from 'node:test';
import {distributeBuildHints, estimateSwapImpact, parsePobBuildXml} from '../shared/pobBuild.ts';

const SAMPLE_POB_XML = `<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding>
  <Build level="68" className="Ranger" ascendClassName="Deadeye" mainSocketGroup="1" activeWeaponSet="1">
    <PlayerStat stat="FullDPS" value="24000" />
    <PlayerStat stat="Life" value="1850" />
    <PlayerStat stat="EnergyShield" value="320" />
    <PlayerStat stat="FireResist" value="65" />
    <PlayerStat stat="ColdResist" value="72" />
    <PlayerStat stat="LightningResist" value="58" />
  </Build>
  <Tree activeSpec="1">
    <Spec title="Lightning Arrow Leveling" nodes="101,102,103,104,105" />
  </Tree>
  <Skills activeSkillSet="1">
    <SkillSet id="1">
      <Skill enabled="true" slot="Weapon 1" label="Main Clear">
        <Gem nameSpec="Lightning Arrow" level="2" enabled="true" />
        <Gem nameSpec="Martial Tempo" level="3" enabled="true" skillId="SupportMartialTempo" />
        <Gem nameSpec="Primal Armament" level="7" enabled="true" skillId="SupportPrimalArmament" />
      </Skill>
      <Skill enabled="true" slot="Body Armour" label="Bossing">
        <Gem nameSpec="Lightning Rod" level="4" enabled="true" />
        <Gem nameSpec="Cast on Shock" level="10" enabled="true" />
        <Gem nameSpec="Herald of Thunder" level="13" enabled="true" />
      </Skill>
      <Skill enabled="false" slot="Helmet">
        <Gem nameSpec="Disabled Gem" level="1" enabled="true" />
      </Skill>
    </SkillSet>
  </Skills>
</PathOfBuilding>`;

test('parsePobBuildXml извлекает класс, восхождение, дерево, активные камни и статы', () => {
  const profile = parsePobBuildXml(SAMPLE_POB_XML);
  assert.equal(profile.title, 'Ranger · Deadeye');
  assert.equal(profile.level, 68);
  assert.equal(profile.passiveNodeCount, 5);
  assert.equal(profile.treeTitle, 'Lightning Arrow Leveling');
  assert.equal(profile.stats.FullDPS, 24000);
  assert.equal(profile.stats.Life, 1850);
  const gemNames = profile.gems.map(g => g.name);
  assert.deepEqual(gemNames, [
    'Lightning Arrow',
    'Martial Tempo',
    'Primal Armament',
    'Lightning Rod',
    'Cast on Shock',
    'Herald of Thunder',
  ]);
  assert.ok(!gemNames.includes('Disabled Gem'));
});

test('distributeBuildHints распределяет камни PoB2 по актам и не дублирует при повторном вызове', () => {
  const profile = parsePobBuildXml(SAMPLE_POB_XML);
  const steps = [
    {name: 'Лагерь Клирфелл', zone: 'Clearfell Encampment', hint: 'Стартовый визит.'},
    {name: 'Караван', zone: 'The Ardura Caravan', hint: 'Второй акт.'},
    {name: 'Зиккурат', zone: 'Ziggurat Encampment', hint: 'Третий акт.'},
    {name: 'Кингсмарч', zone: 'Kingsmarch', hint: 'Четвёртый акт.'},
  ];
  const first = distributeBuildHints(steps, profile);
  assert.match(first.steps[0].hint, /Lightning Arrow/);
  assert.match(first.steps[0].hint, /Martial Tempo/);
  assert.match(first.steps[1].hint, /Primal Armament/);
  assert.match(first.steps[2].hint, /Cast on Shock/);
  assert.match(first.steps[3].hint, /Herald of Thunder/);

  // Applying a second time must not duplicate [PoB2] hints
  const second = distributeBuildHints(first.steps, profile);
  assert.deepEqual(second.steps, first.steps);
});

test('estimateSwapImpact считает прямой вклад статов и линейный DPS оружия', () => {
  const baseline = `Rarity: Rare
Old Bow
Dualstring Bow
--------
Physical Damage: 40-80
Attacks per Second: 1.25
--------
+45 to maximum Life
+20% to Fire Resistance`;

  const candidate = `Rarity: Rare
New Bow
Dualstring Bow
--------
Physical Damage: 60-120
Attacks per Second: 1.25
--------
+95 to maximum Life
+35% to Fire Resistance`;

  const impact = estimateSwapImpact(baseline, candidate, {FullDPS: 20000, Life: 1500, FireResist: 50});
  assert.equal(impact.weaponDpsRatio, 50);
  const weaponDps = impact.metrics.find(m => m.id === 'weapon_dps');
  assert.equal(weaponDps?.before, 75);
  assert.equal(weaponDps?.after, 112.5);
  const estBuild = impact.metrics.find(m => m.id === 'est_build_dps');
  assert.equal(estBuild?.kind, 'estimate');
  assert.equal(estBuild?.after, 30000);
  const life = impact.metrics.find(m => m.id === 'life');
  assert.equal(life?.delta, 50);
  assert.equal(life?.after, 1550);
  const fire = impact.metrics.find(m => m.id === 'fire');
  assert.equal(fire?.delta, 15);
});
