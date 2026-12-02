import {compareItems} from './itemComparison';

export type PobGem = {
  name: string;
  level: number;
  requiredAct: number;
  enabled: boolean;
  isSupport: boolean;
};

export type PobSkillGroup = {
  slot: string;
  label: string;
  enabled: boolean;
  gems: PobGem[];
};

export type PobBuildProfile = {
  className: string;
  ascendancy: string;
  title: string;
  level: number;
  mainSocketGroup: number;
  activeWeaponSet: number;
  passiveNodeCount: number;
  treeTitle: string;
  skillGroups: PobSkillGroup[];
  gems: PobGem[];
  stats: Record<string, number>;
};

export type RouteStepLike = {
  name: string;
  zone: string;
  hint: string;
};

export type SwapImpactMetric = {
  id: string;
  label: string;
  before: number;
  after: number;
  delta: number;
  unit: string;
  kind: 'exact' | 'estimate';
};

export type SwapImpactResult = {
  metrics: SwapImpactMetric[];
  weaponDpsRatio: number | null;
  summary: string;
};

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\b${name}="([^"]*)"`));
  return m ? m[1] : null;
}

export function gemActForLevel(level: number, gemName: string): number {
  const lower = gemName.toLowerCase();
  if (lower.includes('cast on') || lower.includes('blasphemy') || lower.includes('blink')) return 3;
  if (level <= 4) return 1;
  if (level <= 8) return 2;
  if (level <= 12) return 3;
  if (level <= 15) return 4;
  return 5; // Interludes / Endgame
}

export function parsePobBuildXml(xml: string): PobBuildProfile {
  const trimmed = xml.trim();
  const buildTagMatch = trimmed.match(/<Build\b[^>]*>/);
  if (!trimmed.includes('<PathOfBuilding') || !buildTagMatch) {
    throw Error('Нужен корректный XML или код экспорта из Path of Building 2.');
  }
  const buildTag = buildTagMatch[0];
  const className = attr(buildTag, 'className') ?? 'Exile';
  const ascendancy = attr(buildTag, 'ascendClassName') ?? '';
  const level = Math.max(1, Number(attr(buildTag, 'level') ?? 1) || 1);
  const mainSocketGroup = Math.max(1, Number(attr(buildTag, 'mainSocketGroup') ?? 1) || 1);
  const activeWeaponSet = Math.max(1, Number(attr(buildTag, 'activeWeaponSet') ?? 1) || 1);
  const title = [className, ascendancy && ascendancy !== 'None' ? ascendancy : ''].filter(Boolean).join(' · ') || 'PoB2';

  const stats: Record<string, number> = {};
  const statRegex = /<(PlayerStat|MinionStat)\b[^>]*>/g;
  let statMatch: RegExpExecArray | null;
  while ((statMatch = statRegex.exec(trimmed)) !== null) {
    const tag = statMatch[0];
    const statName = attr(tag, 'stat');
    const rawVal = attr(tag, 'value');
    if (statName && rawVal !== null && rawVal.trim() !== '' && Number.isFinite(Number(rawVal))) {
      const key = statMatch[1] === 'MinionStat' ? `minion:${statName}` : statName;
      stats[key] = Number(rawVal);
    }
  }

  let passiveNodeCount = 0;
  let treeTitle = 'Основное дерево';
  const specMatch = trimmed.match(/<Spec\b[^>]*>/);
  if (specMatch) {
    const nodesAttr = attr(specMatch[0], 'nodes') ?? '';
    const nodes = nodesAttr.split(',').map(s => s.trim()).filter(Boolean);
    passiveNodeCount = nodes.length;
    treeTitle = attr(specMatch[0], 'title') || treeTitle;
  }

  const skillsBlockMatch = trimmed.match(/<Skills\b[^>]*>([\s\S]*?)<\/Skills>/);
  let activeSkillsChunk = skillsBlockMatch ? skillsBlockMatch[1] : '';
  if (skillsBlockMatch) {
    const activeSkillSet = attr(skillsBlockMatch[0], 'activeSkillSet');
    const setMatches = [...activeSkillsChunk.matchAll(/<SkillSet\b[^>]*>([\s\S]*?)<\/SkillSet>/g)];
    if (setMatches.length > 0) {
      const chosen = setMatches.find(m => attr(m[0], 'id') === activeSkillSet) ?? setMatches[0];
      activeSkillsChunk = chosen[1];
    }
  }

  const skillGroups: PobSkillGroup[] = [];
  const skillRegex = /<Skill\b[^>]*>([\s\S]*?)<\/Skill>/g;
  let skillMatch: RegExpExecArray | null;
  while ((skillMatch = skillRegex.exec(activeSkillsChunk)) !== null) {
    const skillTag = skillMatch[0];
    const enabled = attr(skillTag, 'enabled') !== 'false';
    const slot = attr(skillTag, 'slot') ?? 'Умение';
    const label = attr(skillTag, 'label') ?? '';
    const inner = skillMatch[1];
    const gems: PobGem[] = [];
    const gemRegex = /<Gem\b[^>]*\/?>/g;
    let gemMatch: RegExpExecArray | null;
    while ((gemMatch = gemRegex.exec(inner)) !== null) {
      const gTag = gemMatch[0];
      const name = attr(gTag, 'nameSpec')?.trim();
      if (!name) continue;
      const gEnabled = attr(gTag, 'enabled') !== 'false';
      const gLevel = Math.max(1, Number(attr(gTag, 'level') ?? 1) || 1);
      const isSupport =
        attr(gTag, 'skillId')?.toLowerCase().includes('support') ||
        name.toLowerCase().includes('support') ||
        gems.length > 0;
      gems.push({
        name,
        level: gLevel,
        requiredAct: gemActForLevel(gLevel, name),
        enabled: enabled && gEnabled,
        isSupport,
      });
    }
    if (gems.length > 0) {
      skillGroups.push({
        slot,
        label: label || gems[0].name,
        enabled,
        gems,
      });
    }
  }

  const uniqueGems = new Map<string, PobGem>();
  for (const group of skillGroups) {
    if (!group.enabled) continue;
    for (const gem of group.gems) {
      if (!gem.enabled) continue;
      const existing = uniqueGems.get(gem.name);
      if (!existing || gem.requiredAct < existing.requiredAct) {
        uniqueGems.set(gem.name, gem);
      }
    }
  }

  return {
    className,
    ascendancy: ascendancy === 'None' ? '' : ascendancy,
    title,
    level,
    mainSocketGroup,
    activeWeaponSet,
    passiveNodeCount,
    treeTitle,
    skillGroups,
    gems: [...uniqueGems.values()],
    stats,
  };
}

const TOWN_ACT_PATTERNS: Array<{act: number; match: (step: RouteStepLike) => boolean}> = [
  {act: 1, match: s => /clearfell encampment|лагерь клирфелл|выйти в clearfell/i.test(`${s.zone} ${s.name}`)},
  {act: 2, match: s => /ardura caravan|vastiri|караван/i.test(`${s.zone} ${s.name}`)},
  {act: 3, match: s => /ziggurat encampment|sandswept|зиккурат/i.test(`${s.zone} ${s.name}`)},
  {act: 4, match: s => /kingsmarch|кингсмарч/i.test(`${s.zone} ${s.name}`)},
  {act: 5, match: s => /the glade|the refuge|khari bazaar|ориат|атлас/i.test(`${s.zone} ${s.name}`)},
];

const HINT_MARKER = ' · [PoB2] ';

export function stripPobHints(steps: RouteStepLike[]): RouteStepLike[] {
  return steps.map(s => ({
    ...s,
    hint: s.hint.split(HINT_MARKER)[0].split(' · Камни билда:')[0].trim(),
  }));
}

export function distributeBuildHints<T extends RouteStepLike>(steps: T[], profile: PobBuildProfile): {
  steps: T[];
  assignedByAct: Record<number, string[]>;
} {
  if (!steps.length) return {steps: [], assignedByAct: {}};
  const cleaned = steps.map(s => ({
    ...s,
    hint: s.hint.split(HINT_MARKER)[0].split(' · Камни билда:')[0].trim(),
  }));

  const byAct: Record<number, string[]> = {1: [], 2: [], 3: [], 4: [], 5: []};
  for (const gem of profile.gems) {
    const bucket = Math.min(5, Math.max(1, gem.requiredAct));
    byAct[bucket].push(gem.name);
  }

  const assignedIndices = new Map<number, number>();
  for (const {act, match} of TOWN_ACT_PATTERNS) {
    const idx = cleaned.findIndex(match);
    if (idx >= 0) assignedIndices.set(act, idx);
  }

  // Fallback for short drills: put all gems on step 0 or step 1 if no town zones match
  const assignedByAct: Record<number, string[]> = {};
  if (assignedIndices.size === 0) {
    const fallbackIdx = Math.min(1, cleaned.length - 1);
    const allNames = profile.gems.map(g => g.name);
    if (allNames.length > 0) {
      cleaned[fallbackIdx].hint = `${cleaned[fallbackIdx].hint}${HINT_MARKER}Камни (${profile.title}): ${allNames.join(', ')}`;
      assignedByAct[1] = allNames;
    }
    return {steps: cleaned, assignedByAct};
  }

  // Merge acts whose town checkpoint isn't present in this route into the closest available earlier checkpoint
  const availableActs = [...assignedIndices.keys()].sort((a, b) => a - b);
  for (let act = 1; act <= 5; act++) {
    const list = byAct[act];
    if (!list.length) continue;
    let targetAct = availableActs.find(a => a === act);
    if (targetAct === undefined) {
      targetAct = [...availableActs].reverse().find(a => a < act) ?? availableActs[0];
    }
    assignedByAct[targetAct] = [...(assignedByAct[targetAct] ?? []), ...list];
  }

  const gearReminderByAct: Record<number, string> = {
    1: 'Проверь базу оружия и сапоги на скорость бега.',
    2: 'Добирай сопротивление молнии перед Jamanra и фласки.',
    3: 'Обнови базу оружия и проверь Spirit-камни.',
    4: 'Сверь капы стихийных сопротивлений перед боссами островов.',
    5: 'Финальный добор сопротивлений и 4-5 линков перед Атласом.',
  };

  for (const [actStr, gemList] of Object.entries(assignedByAct)) {
    const act = Number(actStr);
    const idx = assignedIndices.get(act);
    if (idx === undefined || !gemList.length) continue;
    const reminder = gearReminderByAct[act] ? ` · ${gearReminderByAct[act]}` : '';
    cleaned[idx].hint = `${cleaned[idx].hint}${HINT_MARKER}Акт ${act <= 4 ? act : 'Интерлюдии'} — камни: ${gemList.join(', ')}${reminder}`;
  }

  return {steps: cleaned, assignedByAct};
}

function parseWeaponDps(raw: string): number | null {
  const apsMatch = raw.match(/(?:Attacks per Second|Атак в секунду):\s*(\d+(?:[.,]\d+)?)/i);
  if (!apsMatch) return null;
  const aps = Number(apsMatch[1].replace(',', '.'));
  if (!Number.isFinite(aps) || aps <= 0) return null;

  let avgHit = 0;
  const dmgLines = [
    /(?:Physical Damage|Физический урон):\s*(\d+)-(\d+)/i,
    /(?:Elemental Damage|Урон от стихий):\s*([^\r\n]+)/i,
    /(?:Chaos Damage|Урон хаосом):\s*(\d+)-(\d+)/i,
  ];

  const phys = raw.match(dmgLines[0]);
  if (phys) avgHit += (Number(phys[1]) + Number(phys[2])) / 2;

  const elem = raw.match(dmgLines[1]);
  if (elem) {
    for (const pair of elem[1].matchAll(/(\d+)-(\d+)/g)) {
      avgHit += (Number(pair[1]) + Number(pair[2])) / 2;
    }
  }

  const chaos = raw.match(dmgLines[2]);
  if (chaos) avgHit += (Number(chaos[1]) + Number(chaos[2])) / 2;

  if (avgHit <= 0) return null;
  return Number((avgHit * aps).toFixed(1));
}

export function estimateSwapImpact(
  baselineItem: string,
  candidateItem: string,
  profileStats?: Record<string, number>,
): SwapImpactResult {
  const diffs = compareItems(baselineItem, candidateItem);
  const metrics: SwapImpactMetric[] = [];

  const sumDelta = (predicate: (label: string, percent: boolean) => boolean) =>
    diffs.reduce((acc, row) => {
      if (!predicate(row.label, row.percent)) return acc;
      return acc + ((row.after ?? 0) - (row.before ?? 0));
    }, 0);

  const flatLifeDelta = sumDelta((l, pct) => !pct && /maximum life|максимуму здоровья/i.test(l));
  const flatEsDelta = sumDelta((l, pct) => !pct && /energy shield|энергетический щит|энергетического щита/i.test(l));
  const armourDelta = sumDelta((l, pct) => !pct && /armour|броня|броне/i.test(l));
  const evasionDelta = sumDelta((l, pct) => !pct && /evasion|уклонение|уклонению/i.test(l));
  const allResDelta = sumDelta((l, pct) => pct && /to all elemental resistances|ко всем сопротивлениям стихиям/i.test(l));
  const fireResDelta = sumDelta((l, pct) => pct && /fire resistance|сопротивлению огню/i.test(l)) + allResDelta;
  const coldResDelta = sumDelta((l, pct) => pct && /cold resistance|сопротивлению холоду/i.test(l)) + allResDelta;
  const lightResDelta = sumDelta((l, pct) => pct && /lightning resistance|сопротивлению молнии/i.test(l)) + allResDelta;
  const chaosResDelta = sumDelta((l, pct) => pct && /chaos resistance|сопротивлению хаосу/i.test(l));

  const pushMetric = (
    id: string,
    label: string,
    baseStatKey: string | null,
    delta: number,
    unit: string,
    kind: 'exact' | 'estimate',
  ) => {
    if (delta === 0) return;
    const baseVal = baseStatKey && profileStats && Number.isFinite(profileStats[baseStatKey])
      ? profileStats[baseStatKey]
      : 0;
    metrics.push({
      id,
      label,
      before: baseVal,
      after: baseVal + delta,
      delta,
      unit,
      kind,
    });
  };

  pushMetric('life', 'Здоровье (прямой вклад)', 'Life', flatLifeDelta, '', 'exact');
  pushMetric('es', 'Энергетический щит (прямой вклад)', 'EnergyShield', flatEsDelta, '', 'exact');
  pushMetric('armour', 'Броня (прямой вклад)', 'Armour', armourDelta, '', 'exact');
  pushMetric('evasion', 'Уклонение (прямой вклад)', 'Evasion', evasionDelta, '', 'exact');
  pushMetric('fire', 'Сопротивление огню', 'FireResist', fireResDelta, '%', 'exact');
  pushMetric('cold', 'Сопротивление холоду', 'ColdResist', coldResDelta, '%', 'exact');
  pushMetric('light', 'Сопротивление молнии', 'LightningResist', lightResDelta, '%', 'exact');
  pushMetric('chaos', 'Сопротивление хаосу', 'ChaosResist', chaosResDelta, '%', 'exact');

  const baseWeaponDps = parseWeaponDps(baselineItem);
  const candWeaponDps = parseWeaponDps(candidateItem);
  let weaponDpsRatio: number | null = null;
  if (baseWeaponDps && candWeaponDps) {
    weaponDpsRatio = Number((((candWeaponDps - baseWeaponDps) / baseWeaponDps) * 100).toFixed(1));
    metrics.unshift({
      id: 'weapon_dps',
      label: 'Базовый DPS оружия',
      before: baseWeaponDps,
      after: candWeaponDps,
      delta: Number((candWeaponDps - baseWeaponDps).toFixed(1)),
      unit: 'DPS',
      kind: 'exact',
    });
    const fullDps = profileStats?.FullDPS ?? profileStats?.CombinedDPS ?? profileStats?.TotalDPS;
    if (fullDps && Number.isFinite(fullDps) && fullDps > 0) {
      const projected = Math.round(fullDps * (candWeaponDps / baseWeaponDps));
      metrics.splice(1, 0, {
        id: 'est_build_dps',
        label: 'Оценка DPS билда (линейно по оружию)',
        before: Math.round(fullDps),
        after: projected,
        delta: projected - Math.round(fullDps),
        unit: 'DPS',
        kind: 'estimate',
      });
    }
  }

  const positiveCount = metrics.filter(m => m.delta > 0).length;
  const negativeCount = metrics.filter(m => m.delta < 0).length;
  const summary =
    metrics.length === 0
      ? 'Прямых изменений по базовым защитным показателям, сопротивлениям или DPS оружия не найдено.'
      : `Улучшений: ${positiveCount}, снижений: ${negativeCount}. Линейные оценки помечены отдельно от точных значений из экспорта PoB2.`;

  return {metrics, weaponDpsRatio, summary};
}
