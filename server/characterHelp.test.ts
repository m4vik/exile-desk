import test from 'node:test';
import assert from 'node:assert/strict';
import {actOfZone, experience, poolTarget, resistTarget, routeStarter, vendorChecks, vendorStatus, verdict} from '../shared/characterHelp.ts';
import {applyCampaignStarter, campaignStarters} from '../shared/campaignStarters.ts';

test('resist targets rise by act and cap before maps', () => {
  assert.equal(actOfZone('G1_town'), 'act1');
  assert.equal(actOfZone(''), 'custom');
  assert.ok(resistTarget('act1').elemental < resistTarget('act3').elemental);
  assert.equal(resistTarget('interlude').elemental, 75);
});

test('life target interpolates between level points', () => {
  assert.equal(poolTarget(1), 60);
  assert.equal(poolTarget(15), 380);
  assert.equal(poolTarget(100), 3800);
});

test('verdict separates met, near and far targets, including zero targets', () => {
  assert.equal(verdict(35, 35), 'good');
  assert.equal(verdict(28, 35), 'close');
  assert.equal(verdict(5, 35), 'low');
  assert.equal(verdict(-5, 0), 'close');
  assert.equal(verdict(-30, 0), 'low');
  assert.equal(verdict(undefined, 10), 'unknown');
});

test('experience has no penalty inside the safe range', () => {
  assert.equal(experience(16, 13).percent, 100);
  const over = experience(20, 10);
  assert.ok(over.percent < 100 && over.delta === 10);
});

test('monk route gets quarterstaff checks; ticked checks move on to the next', () => {
  const steps = applyCampaignStarter([{zone: 'Clearfell Encampment', hint: ''}, {zone: 'Clearfell', hint: ''}],
    campaignStarters.find(s => s.id === 'glacial-cascade-monk')).steps;
  const starter = routeStarter(steps);
  assert.equal(starter?.id, 'glacial-cascade-monk');
  assert.equal(starter?.defence, 'evasion');
  const checks = vendorChecks(starter?.id);
  const first = vendorStatus(checks, 4, 'act1', []);
  assert.equal(first.now?.id, 'staff-4');
  const later = vendorStatus(checks, 12, 'act1', ['staff-4', 'boots']);
  assert.equal(later.now?.id, 'staff-11');
  // Act 2 checks wait for act 2 even when the level is already there.
  assert.equal(vendorStatus(checks, 16, 'act1', ['staff-4', 'boots', 'staff-11']).now, undefined);
});

test('bow starter follows the GuyThatDies base ladder', () => {
  const titles = vendorChecks('ice-shot').map(c => c.title).join(' | ');
  for (const base of ['Shortbow', 'Warden Bow', 'Recurve Bow', 'Cultist Bow']) assert.match(titles, new RegExp(base));
});
