export type Side = 'prefix' | 'suffix';
export type Rarity = 'normal' | 'magic' | 'rare';
export type Modifier = {
  name: string;
  side: Side;
  group: string;
  protected?: boolean;
  minLevel?: number;
};
export type Entry = Modifier & {
  weight: number;
  minLevel?: number;
  weightUnknown?: boolean;
};
export type CraftItem = {
  name: string;
  rarity: Rarity;
  limit: number;
  rareLimit?: number;
  level?: number;
  corrupted?: boolean;
  implicit?: string;
  extraSocket?: boolean;
  mods: Modifier[];
};
export type Operation =
  | 'transmute'
  | 'alchemy'
  | 'exalt'
  | 'augment'
  | 'annul'
  | 'regal'
  | 'chaos'
  | 'omen_whittling'
  | 'omen_sinistral_exalt'
  | 'omen_dextral_exalt'
  | 'omen_sinistral_annul'
  | 'omen_dextral_annul'
  | 'essence'
  | 'vaal';

export type Outcome = {
  mod: Modifier;
  removed?: Modifier;
  note?: string;
  weight: number;
  item: CraftItem;
};

export type CraftGoalAnalysis = {
  probability: number;
  expectedAttempts: number | null;
  attemptsFor50: number | null;
  attemptsFor90: number | null;
  expectedCost: number | null;
  matchingOutcomes: number;
  totalOutcomes: number;
  hasUnknownWeights: boolean;
};

function removeModifier(item: CraftItem, side?: Side): Outcome[] {
  if (item.corrupted) return [];
  return item.mods.flatMap((mod, index) => {
    if (mod.protected || (side && mod.side !== side)) return [];
    return [{mod, weight: 1, item: {...item, mods: item.mods.filter((_, n) => n !== index)}}];
  });
}

function addModifier(item: CraftItem, pool: Entry[], side?: Side, targetGroup?: string): Outcome[] {
  if (item.corrupted) return [];
  const used = new Set(item.mods.map(mod => mod.group));
  const counts = {prefix: 0, suffix: 0};
  for (const mod of item.mods) counts[mod.side]++;
  return pool.flatMap(({weight, minLevel, weightUnknown: _wu, ...mod}) => {
    if (
      (side && mod.side !== side) ||
      (targetGroup && mod.group !== targetGroup) ||
      counts[mod.side] >= item.limit ||
      used.has(mod.group) ||
      !Number.isFinite(weight) ||
      weight <= 0 ||
      (minLevel !== undefined && (item.level === undefined || item.level < minLevel))
    ) {
      return [];
    }
    const attached: Modifier = minLevel !== undefined ? {...mod, minLevel} : mod;
    return [{mod: attached, weight, item: {...item, mods: [...item.mods, attached]}}];
  });
}

function lowestLevelRemovals(item: CraftItem, pool: Entry[]): Outcome[] {
  if (item.corrupted) return [];
  const poolMinByName = new Map<string, number>();
  for (const entry of pool) {
    if (entry.minLevel !== undefined) {
      const existing = poolMinByName.get(entry.name);
      if (existing === undefined || entry.minLevel < existing) {
        poolMinByName.set(entry.name, entry.minLevel);
      }
    }
  }
  const removable = item.mods
    .map((mod, index) => ({
      mod,
      index,
      reqLevel: mod.minLevel ?? poolMinByName.get(mod.name) ?? 1,
    }))
    .filter(row => !row.mod.protected);

  if (!removable.length) return [];
  const minLvl = Math.min(...removable.map(r => r.reqLevel));
  return removable
    .filter(r => r.reqLevel === minLvl)
    .map(({mod, index}) => ({
      mod,
      weight: 1,
      item: {...item, mods: item.mods.filter((_, n) => n !== index)},
    }));
}

export function craftOutcomes(
  item: CraftItem,
  operation: Operation,
  pool: Entry[],
  side?: Side,
  essenceGroup?: string,
): Outcome[] {
  if (item.corrupted) return [];

  switch (operation) {
    case 'transmute':
      if (item.rarity !== 'normal') return [];
      return addModifier({...item, rarity: 'magic', limit: 1}, pool, side);

    case 'alchemy': {
      if (item.rarity !== 'normal') return [];
      const rareLimit = item.rareLimit ?? 3;
      const rareBase: CraftItem = {...item, rarity: 'rare', limit: rareLimit, mods: []};
      // Model Alchemy's primary guaranteed first-mod pool distribution + flag 4-mod rare roll
      const firstOutcomes = addModifier(rareBase, pool, side);
      return firstOutcomes.map(outcome => {
        // Deterministically fill up to 4 total mods (2p/2s if available) for preview simulation
        let cur = outcome.item;
        const extras: Modifier[] = [];
        for (let step = 0; step < 3; step++) {
          const nextPool = addModifier(cur, pool);
          if (!nextPool.length) break;
          // Pick deterministic representative from remaining pool
          const chosen = nextPool[(step * 7) % nextPool.length];
          cur = chosen.item;
          extras.push(chosen.mod);
        }
        return {
          ...outcome,
          item: cur,
          note: extras.length ? `+ ещё ${extras.length} случ. модов` : undefined,
        };
      });
    }

    case 'annul':
      return removeModifier(item, side);

    case 'omen_sinistral_annul':
      return removeModifier(item, 'prefix');

    case 'omen_dextral_annul':
      return removeModifier(item, 'suffix');

    case 'regal':
      return item.rarity === 'magic'
        ? addModifier({...item, rarity: 'rare', limit: item.rareLimit ?? 3}, pool, side)
        : [];

    case 'essence': {
      if (!essenceGroup) return [];
      if (item.rarity === 'normal') {
        return addModifier({...item, rarity: 'magic', limit: 1}, pool, side, essenceGroup);
      }
      if (item.rarity === 'magic') {
        return addModifier({...item, rarity: 'rare', limit: item.rareLimit ?? 3}, pool, side, essenceGroup);
      }
      return addModifier(item, pool, side, essenceGroup);
    }

    case 'chaos': {
      if (item.rarity !== 'rare') return [];
      const removals = removeModifier(item, side);
      const branches = removals.map(removal => ({
        removed: removal.mod,
        outcomes: addModifier(removal.item, pool),
      }));
      const weights = branches.map(branch => branch.outcomes.reduce((sum, outcome) => sum + outcome.weight, 0));
      if (weights.some(weight => weight <= 0 || !Number.isFinite(weight))) return [];
      return branches.flatMap((branch, index) =>
        branch.outcomes.map(outcome => ({
          ...outcome,
          removed: branch.removed,
          weight: outcome.weight / weights[index] / removals.length,
        })),
      );
    }

    case 'omen_whittling': {
      if (item.rarity !== 'rare') return [];
      const removals = lowestLevelRemovals(item, pool);
      const branches = removals.map(removal => ({
        removed: removal.mod,
        outcomes: addModifier(removal.item, pool),
      }));
      const weights = branches.map(branch => branch.outcomes.reduce((sum, outcome) => sum + outcome.weight, 0));
      if (!removals.length || weights.some(weight => weight <= 0 || !Number.isFinite(weight))) return [];
      return branches.flatMap((branch, index) =>
        branch.outcomes.map(outcome => ({
          ...outcome,
          removed: branch.removed,
          note: 'Whittling: удалён мод с мин. уровнем',
          weight: outcome.weight / weights[index] / removals.length,
        })),
      );
    }

    case 'exalt':
      return item.rarity === 'rare' ? addModifier(item, pool, side) : [];

    case 'omen_sinistral_exalt':
      return item.rarity === 'rare' ? addModifier(item, pool, 'prefix') : [];

    case 'omen_dextral_exalt':
      return item.rarity === 'rare' ? addModifier(item, pool, 'suffix') : [];

    case 'augment':
      return item.rarity === 'magic' ? addModifier(item, pool, side) : [];

    case 'vaal': {
      // PoE 2 Vaal Orb model: 4 equal-weight (25% each) high-level corruption outcomes
      const corruptedBase: CraftItem = {...item, corrupted: true};
      const results: Outcome[] = [
        {
          mod: {name: 'Без изменений (Осквернён)', side: 'prefix', group: 'vaal_nothing'},
          weight: 25,
          item: corruptedBase,
          note: 'Модификаторы сохранены, предмет заблокирован',
        },
        {
          mod: {name: 'Осквернённый имплицит (Vaal Enchant)', side: 'prefix', group: 'vaal_enchant'},
          weight: 25,
          item: {...corruptedBase, implicit: 'Corrupted Enchantment'},
          note: 'Добавлен особый Vaal-имплицит',
        },
        {
          mod: {name: 'Дополнительное гнездо / качество', side: 'suffix', group: 'vaal_socket'},
          weight: 25,
          item: {...corruptedBase, extraSocket: true},
          note: 'Добавлено гнездо сверх лимита (для брони/оружия)',
        },
      ];
      // 4th branch: reroll 1-2 mods if rare & pool available, else brick/divine shift
      const chaosPool = item.rarity === 'rare' ? removeModifier(item) : [];
      if (chaosPool.length > 0 && pool.length > 0) {
        const afterRemove = chaosPool[0].item;
        const added = addModifier(afterRemove, pool);
        const rerolledItem = added[0] ? {...added[0].item, corrupted: true} : corruptedBase;
        results.push({
          mod: {name: 'Переролл модификаторов (Осквернение)', side: 'suffix', group: 'vaal_reroll'},
          removed: chaosPool[0].mod,
          weight: 25,
          item: rerolledItem,
          note: 'Случайная замена 1–3 модов',
        });
      } else {
        results.push({
          mod: {name: 'Изменение роллов (Divine ±22%)', side: 'suffix', group: 'vaal_rolls'},
          weight: 25,
          item: corruptedBase,
          note: 'Диапазон значений сдвинут за пределы нормы',
        });
      }
      return results;
    }
  }
}

export function rollCraft(options: Outcome[], fraction: number) {
  const total = options.reduce((sum, entry) => sum + entry.weight, 0);
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(fraction) || fraction < 0 || fraction >= 1) {
    return undefined;
  }
  let roll = total * fraction;
  for (const entry of options) {
    roll -= entry.weight;
    if (roll < 0) return entry;
  }
  return options.at(-1);
}

export function analyzeCraftGoal(
  outcomes: Outcome[],
  targetGroups: string[],
  costPerAttempt?: number,
  pool?: Entry[],
): CraftGoalAnalysis {
  const targetSet = new Set(targetGroups.map(g => g.trim()).filter(Boolean));
  const totalWeight = outcomes.reduce((s, o) => s + o.weight, 0);
  const matching = outcomes.filter(o => targetSet.has(o.mod.group));
  const hitWeight = matching.reduce((s, o) => s + o.weight, 0);
  const probability = totalWeight > 0 && Number.isFinite(totalWeight) ? hitWeight / totalWeight : 0;
  const hasUnknownWeights = Boolean(pool?.some(entry => entry.weightUnknown));

  if (probability <= 0) {
    return {
      probability: 0,
      expectedAttempts: null,
      attemptsFor50: null,
      attemptsFor90: null,
      expectedCost: null,
      matchingOutcomes: 0,
      totalOutcomes: outcomes.length,
      hasUnknownWeights,
    };
  }

  const expectedAttempts = 1 / probability;
  const attemptsFor50 = probability >= 1 ? 1 : Math.ceil(Math.log(0.5) / Math.log(1 - probability));
  const attemptsFor90 = probability >= 1 ? 1 : Math.ceil(Math.log(0.1) / Math.log(1 - probability));
  const expectedCost =
    costPerAttempt !== undefined && Number.isFinite(costPerAttempt) && costPerAttempt >= 0
      ? expectedAttempts * costPerAttempt
      : null;

  return {
    probability,
    expectedAttempts,
    attemptsFor50,
    attemptsFor90,
    expectedCost,
    matchingOutcomes: matching.length,
    totalOutcomes: outcomes.length,
    hasUnknownWeights,
  };
}

export function readAffixes(text: string, weighted: false): Modifier[];
export function readAffixes(text: string, weighted: true): Entry[];
export function readAffixes(text: string, weighted: boolean) {
  return text.split(/\r?\n/).flatMap<Modifier | Entry>((line, index) => {
    if (!line.trim()) return [];
    const [side, group, name, last, ...extra] = line.split('|').map(s => s.trim());
    if (
      (side !== 'prefix' && side !== 'suffix') ||
      !group ||
      !name ||
      extra.length ||
      (weighted
        ? !last || !Number.isFinite(Number(last)) || Number(last) <= 0
        : last !== undefined && last !== 'lock')
    ) {
      throw Error('Проверь формат строки ' + (index + 1) + '.');
    }
    const mod: Modifier = {side, group, name};
    return weighted ? [{...mod, weight: Number(last)}] : [{...mod, protected: last === 'lock'}];
  });
}
