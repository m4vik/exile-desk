import React, {useEffect, useState} from 'react';
import {
  analyzeCraftGoal,
  craftOutcomes,
  readAffixes,
  rollCraft,
  type CraftItem,
  type Entry,
  type Operation,
  type Rarity,
  type Side,
} from '../shared/craftSimulation';
import {BUILTIN_CRAFT_POOLS} from '../shared/craftPresets';
import {readCraftPool, type CraftPool} from '../shared/craftPool';
import {read, write} from './native';

type Step = {item: CraftItem; label: string};
type Branch = {name: string; steps: Step[]};
type Project = {
  pool: Entry[];
  poolInfo?: Omit<CraftPool, 'entries'>;
  branches: Branch[];
  branch: number;
  step: number;
};

const KEY = 'craft-simulator';

const OPERATIONS: Record<Operation, string> = {
  transmute: 'Orb of Transmutation (Normal → Magic)',
  alchemy: 'Orb of Alchemy (Normal → Rare 4 mods)',
  augment: 'Orb of Augmentation (Magic +1)',
  regal: 'Regal Orb (Magic → Rare +1)',
  exalt: 'Exalted Orb (Rare +1)',
  annul: 'Orb of Annulment (−1 мод)',
  chaos: 'Chaos Orb (−1 / +1 мод)',
  omen_whittling: 'Omen of Whittling + Chaos (удалить мин. уровень)',
  omen_sinistral_exalt: 'Omen of Sinistral Exaltation (+Префикс)',
  omen_dextral_exalt: 'Omen of Dextral Exaltation (+Суффикс)',
  omen_sinistral_annul: 'Omen of Sinistral Annulment (−Префикс)',
  omen_dextral_annul: 'Omen of Dextral Annulment (−Суффикс)',
  essence: 'Essence (целевой мод из группы)',
  vaal: 'Vaal Orb (Осквернение · 4 исхода)',
};

const fmtNum = (n: number, digits = 2) => n.toLocaleString('ru', {maximumFractionDigits: digits});
const fmtPct = (p: number) => p.toLocaleString('ru', {style: 'percent', maximumFractionDigits: 2});

export function CraftSimulator() {
  const [project, setProject] = useState<Project | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [presetId, setPresetId] = useState(BUILTIN_CRAFT_POOLS[0].id);
  const [base, setBase] = useState('');
  const [level, setLevel] = useState('82');
  const [imported, setImported] = useState<CraftPool>();
  const [kind, setKind] = useState('rare');
  const [mods, setMods] = useState('');
  const [pool, setPool] = useState('');
  const [operation, setOperation] = useState<Operation>('exalt');
  const [side, setSide] = useState<Side | ''>('');
  const [essenceGroup, setEssenceGroup] = useState('');
  const [goalGroups, setGoalGroups] = useState<string[]>([]);
  const [attemptCost, setAttemptCost] = useState('0.05');

  useEffect(() => {
    let live = true;
    void read<Project | null>(KEY, null).then(
      data => {
        if (live) {
          setProject(data);
          setReady(true);
        }
      },
      e => {
        if (live) setError(String(e));
      },
    );
    return () => {
      live = false;
    };
  }, []);

  async function save(next: Project) {
    setBusy(true);
    setError('');
    try {
      await write(KEY, next);
      setProject(next);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  function loadBuiltinPool(id: string) {
    const chosen = BUILTIN_CRAFT_POOLS.find(p => p.id === id);
    if (!chosen) return;
    setPresetId(id);
    setImported({
      base: chosen.base,
      patch: chosen.patch,
      source: chosen.source,
      entries: chosen.entries,
    });
    setBase(chosen.base);
    setLevel(String(chosen.defaultItemLevel));
    setKind(chosen.kind);
    setError('');
  }

  function create() {
    try {
      const rarity: Rarity = kind === 'normal' ? 'normal' : kind.startsWith('magic') ? 'magic' : 'rare';
      const rareLimit = kind.endsWith('jewel') ? 2 : 3;
      const limit = rarity === 'normal' ? 0 : rarity === 'magic' ? 1 : rareLimit;
      const affixes = rarity === 'normal' ? [] : readAffixes(mods, false);
      const name = imported?.base ?? base.trim();
      if (!name) throw Error('Укажи название базы.');
      const itemLevel = level.trim() ? Number(level) : undefined;
      if (
        (imported && itemLevel === undefined) ||
        (itemLevel !== undefined && (!Number.isSafeInteger(itemLevel) || itemLevel < 1 || itemLevel > 100))
      ) {
        throw Error('Укажи уровень предмета от 1 до 100.');
      }
      if (
        new Set(affixes.map(mod => mod.group)).size !== affixes.length ||
        (['prefix', 'suffix'] as const).some(s => affixes.filter(mod => mod.side === s).length > limit)
      ) {
        throw Error('Проверь лимиты слотов и уникальность групп.');
      }
      const initial: Step = {
        item: {name, rarity, limit, rareLimit, level: itemLevel, mods: affixes},
        label: 'Исходный предмет',
      };
      const poolInfo = imported ? {base: imported.base, patch: imported.patch, source: imported.source} : undefined;
      const entries = imported?.entries ?? readAffixes(pool, true);
      setGoalGroups([]);
      setOperation(rarity === 'normal' ? 'transmute' : rarity === 'magic' ? 'augment' : 'exalt');
      void save({
        pool: entries,
        poolInfo,
        branches: [{name: 'Основная ветка', steps: [initial]}],
        branch: 0,
        step: 0,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const branch = project?.branches[project.branch];
  const step = branch && project ? branch.steps[project.step] : undefined;
  const poolGroups = project ? [...new Set(project.pool.map(e => e.group))] : [];
  const activeEssence = essenceGroup || poolGroups[0] || '';
  const outcomes = step
    ? craftOutcomes(
        step.item,
        operation,
        project!.pool,
        side || undefined,
        operation === 'essence' ? activeEssence : undefined,
      )
    : [];
  const total = outcomes.reduce((sum, entry) => sum + entry.weight, 0);
  const unknownWeightEntries = project?.pool.filter(e => e.weightUnknown) ?? [];

  const parsedCost = attemptCost.trim() ? Number(attemptCost.replace(',', '.')) : undefined;
  const goalAnalysis =
    step && goalGroups.length > 0
      ? analyzeCraftGoal(outcomes, goalGroups, parsedCost, project?.pool)
      : null;

  function roll() {
    if (!project || !branch) return;
    const result = rollCraft(outcomes, Math.random());
    if (!result) return;
    const change = result.removed ? `− ${result.removed.name} / + ${result.mod.name}` : result.mod.name;
    const steps = [...branch.steps.slice(0, project.step + 1), {item: result.item, label: `${OPERATIONS[operation].split(' (')[0]} · ${change}`}];
    const diverged = project.step < branch.steps.length - 1;
    const branches = diverged
      ? [...project.branches, {name: 'Вариант ' + (project.branches.length + 1), steps}]
      : project.branches.map((b, i) => (i === project.branch ? {...b, steps} : b));
    void save({...project, branches, branch: diverged ? branches.length - 1 : project.branch, step: steps.length - 1});
  }

  function toggleGoalGroup(group: string) {
    setGoalGroups(prev => (prev.includes(group) ? prev.filter(g => g !== group) : [...prev, group]));
  }

  return (
    <section>
      <details open>
        <summary>Симулятор крафта · PoE 2 (14 операций, Омены, вероятности и бюджет)</summary>
        <p>
          Выбери встроенный версионированный пул PoE 2 (патч 0.5.5), импортируй собственный JSON или задай моды вручную.
          Веса с пометкой неизвестных отображаются явно, чтобы не скрывать допущения модели.
        </p>

        <fieldset disabled={!ready || busy} style={{border: 0, padding: 0, margin: 0}}>
          <details open={!project}>
            <summary>Настройка базы и пула модификаторов</summary>

            <div className="actions">
              <select
                aria-label="Встроенный пул PoE 2"
                value={presetId}
                onChange={e => setPresetId(e.target.value)}
              >
                {BUILTIN_CRAFT_POOLS.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <button type="button" onClick={() => loadBuiltinPool(presetId)}>
                Загрузить встроенный пул
              </button>
              <label className="file">
                Импорт пула JSON
                <input
                  type="file"
                  accept=".json"
                  onChange={e => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file)
                      void file
                        .text()
                        .then(text => {
                          setImported(readCraftPool(text));
                          setError('');
                        })
                        .catch(err => setError(err instanceof Error ? err.message : String(err)));
                  }}
                />
              </label>
              {imported && (
                <button type="button" onClick={() => setImported(undefined)}>
                  Ручной пул
                </button>
              )}
            </div>

            {imported && (
              <p>
                <strong>{imported.base}</strong> · патч {imported.patch} · {imported.source} · {imported.entries.length}{' '}
                модификаторов
              </p>
            )}

            <div className="fields">
              <label>
                База
                <input readOnly={!!imported} value={imported?.base ?? base} onChange={e => setBase(e.target.value)} />
              </label>
              <label>
                Уровень предмета (ilvl)
                <input type="number" min={1} max={100} value={level} onChange={e => setLevel(e.target.value)} />
              </label>
              <label>
                Редкость и слоты
                <select value={kind} onChange={e => setKind(e.target.value)}>
                  <option value="normal">Обычная база (Normal · 0 модов)</option>
                  <option value="magic">Магическая экипировка · 1 + 1</option>
                  <option value="rare">Редкая экипировка · 3 + 3</option>
                  <option value="magic-jewel">Магический самоцвет · 1 + 1</option>
                  <option value="jewel">Редкий самоцвет · 2 + 2</option>
                </select>
              </label>
            </div>

            {kind !== 'normal' && (
              <label>
                Стартовые модификаторы предмета · сторона | группа | название | lock
                <textarea
                  rows={3}
                  placeholder="prefix | life | +100 to Maximum Life"
                  value={mods}
                  onChange={e => setMods(e.target.value)}
                />
              </label>
            )}

            {!imported && (
              <label>
                Пул добавления · сторона | группа | название | вес
                <textarea
                  rows={4}
                  placeholder="suffix | cold_res | Cold Resistance | 1000"
                  value={pool}
                  onChange={e => setPool(e.target.value)}
                />
              </label>
            )}

            <details>
              <summary>Формат файла пула (exile-desk-craft-pool-v1)</summary>
              <pre>
                {JSON.stringify(
                  {
                    format: 'exile-desk-craft-pool-v1',
                    base: 'Expert Boots',
                    patch: '0.5.5',
                    source: 'Источник весов',
                    entries: [{side: 'prefix', group: 'movement_speed', name: '35% Movement Speed', weight: 500, minLevel: 82}],
                  },
                  null,
                  2,
                )}
              </pre>
            </details>

            <button
              className="primary"
              type="button"
              onClick={() => {
                if (!project || confirm('Заменить текущую симуляцию со всеми ветками?')) create();
              }}
            >
              Создать виртуальный предмет
            </button>
          </details>

          {project && branch && step && (
            <div className="craft-workspace">
              <div className="sectionhead">
                <div>
                  <h2>
                    {step.item.name} ·{' '}
                    {step.item.rarity === 'normal' ? 'Обычный' : step.item.rarity === 'magic' ? 'Магический' : 'Редкий'}
                    {step.item.corrupted ? ' · Осквернён' : ''}
                  </h2>
                  <small>
                    {step.item.level !== undefined ? `ilvl ${step.item.level}` : 'ilvl не указан'}
                    {project.poolInfo ? ` · патч ${project.poolInfo.patch} · ${project.poolInfo.source}` : ''}
                    {' · '}Префиксы {step.item.mods.filter(m => m.side === 'prefix').length}/{step.item.limit} · Суффиксы{' '}
                    {step.item.mods.filter(m => m.side === 'suffix').length}/{step.item.limit}
                  </small>
                </div>
              </div>

              {unknownWeightEntries.length > 0 && (
                <p role="status">
                  Внимание: {unknownWeightEntries.length} мод(ов) в пуле имеют неподтверждённый вес (
                  {unknownWeightEntries.map(e => e.name).join(', ')}). Вероятности приведены с ориентировочным весом.
                </p>
              )}

              {step.item.implicit && <p>Имплицит: <strong>{step.item.implicit}</strong></p>}
              {step.item.extraSocket && <p>Осквернение: <strong>+1 дополнительное гнездо</strong></p>}

              {step.item.mods.length === 0 ? (
                <p>На предмете пока нет модификаторов. Примени Transmutation, Alchemy или Essence.</p>
              ) : (
                <table className="item-differences">
                  <thead>
                    <tr>
                      <th>Сторона</th>
                      <th>Модификатор</th>
                      <th>Группа</th>
                      <th>Мин. ilvl</th>
                    </tr>
                  </thead>
                  <tbody>
                    {step.item.mods.map((mod, index) => (
                      <tr key={index}>
                        <td>{mod.side === 'prefix' ? 'Префикс' : 'Суффикс'}</td>
                        <td>
                          {mod.name}
                          {mod.protected ? ' · защищён' : ''}
                        </td>
                        <td>{mod.group}</td>
                        <td>{mod.minLevel ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              <div className="fields">
                <label>
                  Ветка истории
                  <select
                    value={project.branch}
                    onChange={e => {
                      const n = Number(e.target.value);
                      void save({...project, branch: n, step: project.branches[n].steps.length - 1});
                    }}
                  >
                    {project.branches.map((b, i) => (
                      <option key={i} value={i}>
                        {b.name} ({b.steps.length})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Шаг (откат / ветвление)
                  <select
                    value={project.step}
                    onChange={e => void save({...project, step: Number(e.target.value)})}
                  >
                    {branch.steps.map((s, i) => (
                      <option key={i} value={i}>
                        {i} · {s.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Операция / Валюта
                  <select value={operation} onChange={e => setOperation(e.target.value as Operation)}>
                    {Object.entries(OPERATIONS).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                {operation === 'essence' ? (
                  <label>
                    Целевая группа Essence
                    <select value={activeEssence} onChange={e => setEssenceGroup(e.target.value)}>
                      {poolGroups.map(grp => (
                        <option key={grp} value={grp}>
                          {grp}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label>
                    {operation === 'chaos' ? 'Сторона удаления' : 'Ограничение стороны'}
                    <select value={side} onChange={e => setSide(e.target.value as Side | '')}>
                      <option value="">Обе стороны</option>
                      <option value="prefix">Только префиксы</option>
                      <option value="suffix">Только суффиксы</option>
                    </select>
                  </label>
                )}
              </div>

              <div className="actions">
                <button
                  className="primary"
                  type="button"
                  disabled={!outcomes.length || !Number.isFinite(total)}
                  onClick={roll}
                >
                  {project.step < branch.steps.length - 1
                    ? 'Применить и создать новую ветку'
                    : 'Применить операцию'}
                </button>
              </div>

              {outcomes.length === 0 && (
                <p>Для текущей редкости/слотов и выбранной операции нет доступных исходов.</p>
              )}

              {outcomes.length > 0 && (
                <details>
                  <summary>Все возможные исходы и вероятности · {outcomes.length}</summary>
                  <table className="item-differences">
                    <thead>
                      <tr>
                        <th>Исход</th>
                        <th>Примечание</th>
                        <th>Шанс</th>
                      </tr>
                    </thead>
                    <tbody>
                      {outcomes.map(({mod, removed, note, weight}, i) => (
                        <tr key={i}>
                          <td>
                            {removed ? `− ${removed.name} / + ` : ''}
                            {mod.name}
                          </td>
                          <td>{note ?? '—'}</td>
                          <td>{fmtPct(weight / total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              )}

              <details open>
                <summary>Калькулятор цели и ожидаемого бюджета</summary>
                <p>Отметь целевые группы модов, чтобы рассчитать шанс попадания за 1 попытку, среднее число попыток и бюджет.</p>
                <div className="segmented">
                  {poolGroups.map(grp => (
                    <button
                      key={grp}
                      type="button"
                      className={goalGroups.includes(grp) ? 'seg on' : 'seg'}
                      onClick={() => toggleGoalGroup(grp)}
                    >
                      {grp}
                    </button>
                  ))}
                </div>
                <label>
                  Стоимость 1 попытки операции, Divine
                  <input
                    inputMode="decimal"
                    value={attemptCost}
                    onChange={e => setAttemptCost(e.target.value)}
                    placeholder="0.05"
                  />
                </label>
                {goalAnalysis && (
                  <div className="stat-strip">
                    <div>
                      <small>Шанс за 1 попытку</small>
                      <strong>{fmtPct(goalAnalysis.probability)}</strong>
                    </div>
                    <div>
                      <small>Среднее попыток</small>
                      <strong>
                        {goalAnalysis.expectedAttempts ? `~${fmtNum(goalAnalysis.expectedAttempts, 1)}` : '—'}
                      </strong>
                    </div>
                    <div>
                      <small>50% / 90% уверенности</small>
                      <strong>
                        {goalAnalysis.attemptsFor50 ?? '—'} / {goalAnalysis.attemptsFor90 ?? '—'}
                      </strong>
                    </div>
                    <div>
                      <small>Ожидаемый бюджет</small>
                      <strong>
                        {goalAnalysis.expectedCost !== null ? `${fmtNum(goalAnalysis.expectedCost, 3)} Divine` : '—'}
                      </strong>
                    </div>
                  </div>
                )}
              </details>
            </div>
          )}
        </fieldset>
        {error && <p role="alert">{error}</p>}
      </details>
    </section>
  );
}
