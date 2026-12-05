import {splitStepHint} from './pobBuild.ts';
import {zoneMatches} from './campaignZoneMatch.ts';
import {iceNovaGuideUrl} from './iceNovaLeveling.ts';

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
    id: 'ice-nova-stormweaver',
    title: 'Ice Nova Stormweaver',
    author: 'Lexyu',
    url: iceNovaGuideUrl,
    checkpoints: [
      {before: 'Clearfell Encampment', tip: 'Возьми Spark на берегу. Первый Uncut Skill ур. 1 от Renly — в Frost Bomb.'},
      {after: 'Clearfell Encampment', before: 'Clearfell', tip: 'Найди камень для Contagion в Mysterious Campsite. Первый Uncut Skill ур. 3 оставь для Essence Drain.'},
      {after: 'The Grelwood', before: 'The Red Vale', tip: 'Controlled Destruction → Spark, позже Volcano. Unleash и Magnified Area I → Contagion. Для Volcano придержи следующий Uncut Skill ур. 3–4.'},
      {after: 'Freythorn', before: 'Hunting Grounds', tip: 'После King in the Mists используй +30 Spirit и поставь Arctic Armour.'},
      {after: 'The Manor Ramparts', before: 'Ogham Manor', tip: 'Если уже ур. 14, забери Uncut Skill ур. 5 за Executioner: Ember Fusillade вместо Volcano, Controlled Destruction перенеси. Иначе оставь Volcano на Geonor.'},
      {before: 'Vastiri Outskirts', tip: 'В акте 2 возьми Ember Fusillade и Orb of Storms. Прибереги камни для Snap и Ice Nova, пока чисти через Contagion + Essence Drain.'},
      {after: 'Vastiri Outskirts', before: 'The Ardura Caravan', tip: 'Когда готовы Nova и Snap: Unleash из Contagion → Orb of Storms (+ Overabundance I), Magnified Area I → Snap. Второй Overabundance I ставь в Frost Bomb вместе со Spell Echo.'},
      {before: "Traitor's Passage", tip: 'Balbala даёт Djinn Barya. После Sekhemas бери Refracted Infusion. Первый Lesser Jeweller’s Orb — в Ice Nova.'},
      {before: 'Dreadnought', tip: 'На Jamanra: Orb of Storms → Frost Bomb → Ember Fusillade с Multishot II. С ур. 22 добавь Mana Tempest на бурст.'},
      {before: 'Chimeral Wetlands', tip: 'Забери Ultimatum у Xyclucian. С ур. 31 и после Trial of Chaos бери Frost Wall. До испытания оставь Ember Fusillade, затем перенеси Considered Casting в Wall.'},
      {after: 'The Azak Bog', before: 'Ziggurat Encampment', tip: 'После Ignagduk при 60 Spirit: Arctic Armour → Blasphemy + Elemental Weakness. Когда возьмёшь Secrets of the Orb, Frost Bomb: Spell Echo → Spell Cascade.'},
      {before: 'Kingsmarch', tip: 'В акте 4 заполни открытые сокеты. Cooldown Recovery II → Frost Bomb, Efficiency II → Mana Tempest. Первый Greater Jeweller’s Orb — в Ice Nova.'},
      {after: 'Kriar Village', before: 'Glacial Tarn', tip: 'После Lythara и Gemcrust Skull при 100 Spirit добавь Siphon Elements + Clarity I к Blasphemy.'},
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
