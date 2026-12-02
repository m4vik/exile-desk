import {splitStepHint} from './pobBuild.ts';
import {zoneMatches} from './campaignZoneMatch.ts';

type Checkpoint = {after?: string; before: string; tip: string};

type Starter = {
  id: string;
  title: string;
  author: string;
  url: string;
  checkpoints: Checkpoint[];
};

export const campaignStarters: Starter[] = [
  {
    id: 'ice-shot',
    title: 'Ice Shot Deadeye',
    author: 'Fubgun',
    url: 'https://mobalytics.gg/poe-2/builds/ice-shot-deadeye-leveling-guide',
    checkpoints: [
      {after: 'Clearfell Encampment', before: 'Clearfell', tip: 'Начни с Lightning Arrow и Lightning Rod. У торговца ищи ботинки со скоростью и добавленный урон к атакам.'},
      {after: 'The Grelwood', before: 'The Red Vale', tip: 'Зайди к Areagne за камнем поддержки перед Rust King.'},
      {after: 'Clearfell Encampment', before: 'Ogham Village', tip: 'С 11-го уровня проверь Warden Bow. Редкую валюту придержи до Recurve Bow с 16-го уровня.'},
      {after: 'The Ardura Caravan', before: "Traitor's Passage", tip: 'Если уже 16-й уровень, проверь Recurve Bow у торговца. При сравнении луков смотри общий урон в секунду.'},
      {after: 'Ziggurat Encampment', before: 'Jungle Ruins', tip: 'С 31-го уровня переходи на Ice Shot. До этого продолжай с Lightning Arrow и Lightning Rod.'},
    ],
  },
  {
    id: 'grenades',
    title: 'Grenade Mercenary',
    author: 'GuyThatDies',
    url: 'https://mobalytics.gg/poe-2/profile/guythatdies/builds/0-4-mercenary-grenades-leaguestarter',
    checkpoints: [
      {after: 'Clearfell Encampment', before: 'Clearfell', tip: 'Первый камень от Ренли потрать на Explosive Grenade. За следующим камнем для Frost Bomb зайди в Clearfell.'},
      {after: 'The Grelwood', before: 'The Red Vale', tip: 'Возьми у Areagne камень поддержки и сделай Multishot I для Explosive Grenade.'},
      {after: 'Clearfell Encampment', before: 'Ogham Village', tip: 'Проверь ботинки со скоростью. Regal, Alchemy, Exalted и руны сохрани до Varnished Crossbow.'},
      {after: 'The Manor Ramparts', before: 'Ogham Manor', tip: 'Цель перед Геонором — 14-й уровень для Gas Grenade. Если не хватает опыта, добери его до боя.'},
      {after: 'The Ardura Caravan', before: "Traitor's Passage", tip: 'С 16-го уровня ищи Varnished Crossbow. Проверь добавленный урон к атакам на кольцах и перчатках.'},
    ],
  },
  {
    id: 'witch-minions',
    title: 'Witch Minions',
    author: 'GuyThatDies',
    url: 'https://mobalytics.gg/poe-2/builds/witch-minions-leveling',
    checkpoints: [
      {after: 'Clearfell Encampment', before: 'Clearfell', tip: 'Возьми Contagion из камня от Ренли и подбери камень для Flame Wall в Clearfell. У торговца проверь скипетр с уровнем приспешников и ботинки со скоростью.'},
      {after: 'Clearfell', before: 'The Grelwood', tip: 'Зайди в Mud Burrow за камнями на Skeletal Sniper и Multishot I.'},
      {after: 'Hunting Grounds', before: 'Freythorn', tip: 'Зайди во Freythorn ради Spirit и Raging Spirits. После перехода можно убрать Essence Drain.'},
      {after: 'The Azak Bog', before: 'Ziggurat Encampment', tip: 'Забери дополнительный Spirit за Ignagduk. После сдачи награды проверь, какие резервации теперь помещаются.'},
    ],
  },
];

const starterMarker = ' · [Стартер 0.5.5] ';
export function splitCampaignHint(hint: string) {
  const {route, build} = splitStepHint(hint);
  const [instruction, starter = ''] = route.split(/(?:^| )· \[Стартер 0\.5\.5\] /, 2);
  return {instruction: instruction.trim(), starter: starter.trim(), build};
}

export function applyCampaignStarter<T extends {zone: string; hint: string}>(
  steps: T[],
  starter?: Starter,
) {
  const tips = new Map<number, string>();
  const missing: string[] = [];
  for (const checkpoint of starter?.checkpoints ?? []) {
    const index = steps.findIndex((step, index) =>
      zoneMatches(step.zone, checkpoint.before) &&
      (!checkpoint.after || zoneMatches(steps[index - 1]?.zone ?? '', checkpoint.after)),
    );
    if (index === -1) missing.push(checkpoint.before);
    else tips.set(index, checkpoint.tip);
  }
  const updated = steps.map((step, index) => {
    const {instruction, starter: oldTip, build} = splitCampaignHint(step.hint);
    if (!oldTip && !tips.has(index)) return step;
    const tip = tips.get(index);
    const buildSuffix = build ? ' · [PoB2] ' + build : '';
    return {...step, hint: instruction + (tip ? starterMarker + tip : '') + buildSuffix};
  });
  return {steps: updated, placed: tips.size, missing};
}
