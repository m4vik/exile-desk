import {CampaignRewardHint} from './campaignRewardHint';
import React, {useMemo, useState} from 'react';
import {
  classifyStepKind,
  summarizeActs,
  tagStepActs,
  type ActId,
  type ActSummary,
} from '../shared/campaignTracker';
import {actFiveSixTemplate} from './actFiveSixRoute';
import {actFourRoute} from './actFourRoute';
import {actOneRoute, displayZone} from './actOneRoute';
import {actThreeRoute} from './actThreeRoute';
import {actTwoRoute} from './actTwoRoute';
import {BuildImport} from './buildImport';
import {BuildProfilePanel} from './buildProfile';
import {CampaignPrep, StarterHints} from './campaignPrep';
import {CurrencyIcon} from './currencyArt';
import {StepKindIcon, StepKindLabel} from './gameIcons';
import {HudStepHint} from './hudStepHint';
import {interludeRoute} from './interludeRoute';
import {
  broadcast,
  call,
  clock,
  forestDrill,
  isTauri,
  write,
  type Run,
  type Snapshot,
  type Step,
} from './native';
import {importReference} from './reference';
import {RouteBoard} from './routeBoard';
import {RouteLibrary} from './routes';
import {RunHistory} from './runHistory';
import {CampaignLocations, previousLocationRun} from './campaignLocations';

export const FULL_CAMPAIGN_STEPS: Step[] = [
  ...actOneRoute,
  ...actTwoRoute,
  ...actThreeRoute,
  ...actFourRoute,
  ...interludeRoute,
];

const ROUTE_PRESETS: Array<{
  id: string;
  label: string;
  subtitle: string;
  build: string;
  icon: string;
  steps: Step[];
}> = [
  {
    id: 'full',
    label: 'Вся кампания',
    subtitle: 'Акты 1–4 + Интерлюдии',
    build: 'Кампания до Атласа · 0.5.5',
    icon: 'waystone',
    steps: FULL_CAMPAIGN_STEPS,
  },
  {
    id: 'act1',
    label: 'Акт 1',
    subtitle: 'Клирфелл → Геонор',
    build: 'Акт 1 · полный маршрут',
    icon: 'transmute',
    steps: actOneRoute,
  },
  {
    id: 'act2',
    label: 'Акт 2',
    subtitle: 'Вастири → Дредноут',
    build: 'Акт 2 · Vastiri → Dreadnought · 0.5.5',
    icon: 'augment',
    steps: actTwoRoute,
  },
  {
    id: 'act3',
    label: 'Акт 3',
    subtitle: 'Зиккурат → Дориани',
    build: 'Акт 3 · Sandswept → Doryani · 0.5.5',
    icon: 'regal',
    steps: actThreeRoute,
  },
  {
    id: 'act4',
    label: 'Акт 4',
    subtitle: 'Кингсмарч → Тавакай',
    build: 'Акт 4 · Kingsmarch → Tavakai · 0.5.5',
    icon: 'exalted',
    steps: actFourRoute,
  },
  {
    id: 'interlude',
    label: 'Интерлюдии',
    subtitle: 'Тавакай → Атлас',
    build: 'Интерлюдии · Tavakai → Атлас · 0.5.5',
    icon: 'divine',
    steps: interludeRoute,
  },
  {
    id: 'drill',
    label: 'Grelwood Drill',
    subtitle: 'Тренировка старта А1',
    build: 'Акт 1 · тренировка Grelwood',
    icon: 'artificers',
    steps: forestDrill,
  },
  {
    id: 'act56',
    label: 'Акты 5–6 (1.0)',
    subtitle: 'Шаблон под релиз',
    build: 'Акты 5–6 · шаблон 1.0',
    icon: 'chaos',
    steps: actFiveSixTemplate,
  },
];

function formatDelta(ms: number | null): {text: string; cls: string} {
  if (ms === null) return {text: '', cls: ''};
  return {
    text: (ms < 0 ? '−' : '+') + clock(Math.abs(ms)),
    cls: ms <= 0 ? 'delta-pos' : 'delta-neg',
  };
}

export function CampaignTracker({
  snap,
  run,
  active,
  elapsed,
  best,
  matchingReference,
  delta,
  deltaText,
  ready,
  build,
  steps,
  history,
  reference,
  onSetBuild,
  onSetSteps,
  onApplyHints,
  onAction,
  onGuard,
  onOpenHud,
}: {
  snap?: Snapshot;
  run?: Run;
  active: boolean;
  elapsed: number;
  best?: Run;
  matchingReference: Run | null;
  delta: number | null;
  deltaText: string;
  ready: boolean;
  build: string;
  steps: Step[];
  history: Run[];
  reference: Run | null;
  onSetBuild: (b: string) => void;
  onSetSteps: (s: Step[]) => void;
  onApplyHints: (s: Step[]) => Promise<void>;
  onAction: (kind: string) => void;
  onGuard: (fn: () => Promise<unknown>) => void;
  onOpenHud: () => void;
}) {
  const [selectedAct, setSelectedAct] = useState<ActId | 'all'>('all');
  const [editor, setEditor] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'none' | 'starters' | 'pob' | 'editor' | 'board' | 'history'>('none');
  const [logNotice, setLogNotice] = useState('');

  const sourceSteps = active ? run!.steps : steps;
  const completedCount = active ? run!.times.length : run?.finished ? run.steps.length : 0;
  const current = active ? run!.steps[completedCount] : sourceSteps[0];
  const nextStep = active ? run!.steps[completedCount + 1] : sourceSteps[1];
  const locationRun = run?.steps.length ? run : history.find(entry => entry.locationTimes?.length);
  const historyLocationIndex = locationRun?.finished ? history.findIndex(entry =>
    entry === locationRun || (entry.build === locationRun.build && entry.elapsed === locationRun.elapsed &&
      entry.times.length === locationRun.times.length && entry.times.every((time, index) => time === locationRun.times[index]))) : -1;
  const previousLocations = locationRun ? previousLocationRun(locationRun, history.slice(historyLocationIndex + 1)) : undefined;

  const acts = useMemo(
    () => summarizeActs(sourceSteps, run?.times ?? [], best?.times),
    [sourceSteps, run?.times, best?.times],
  );
  const stepActs = useMemo(() => tagStepActs(sourceSteps), [sourceSteps]);

  const activeActSummary: ActSummary | undefined = useMemo(() => {
    return acts.find(a => a.status === 'active') ?? acts.at(-1);
  }, [acts]);

  // Show active act steps during a multi-act run if user hasn't picked a filter manually
  const effectiveActFilter: ActId | 'all' =
    selectedAct !== 'all' && acts.some(a => a.id === selectedAct)
      ? selectedAct
      : acts.length > 1 && activeActSummary
        ? activeActSummary.id
        : 'all';

  const visibleStepIndices = useMemo(() => {
    const indices: number[] = [];
    for (let i = 0; i < sourceSteps.length; i++) {
      if (effectiveActFilter === 'all' || stepActs[i] === effectiveActFilter) {
        indices.push(i);
      }
    }
    return indices;
  }, [sourceSteps, stepActs, effectiveActFilter]);

  // Next upcoming zoned steps for 1-click Web testing of Exile UI auto-progression
  const upcomingZonedChoices = useMemo(() => {
    const start = active ? completedCount : 0;
    const out: Array<{stepIndex: number; name: string; zone: string; skipsBoss: boolean}> = [];
    for (let i = start; i < Math.min(sourceSteps.length, start + 5); i++) {
      const s = sourceSteps[i];
      if (!s.zone) continue;
      if (out.some(item => item.zone === s.zone)) continue;
      out.push({
        stepIndex: i,
        name: s.name,
        zone: s.zone,
        skipsBoss: i > start && !sourceSteps[start].zone,
      });
      if (out.length >= 3) break;
    }
    return out;
  }, [sourceSteps, active, completedCount]);

  const progressPct = sourceSteps.length
    ? Math.min(100, Math.round((completedCount / sourceSteps.length) * 100))
    : 0;

  async function selectPreset(preset: (typeof ROUTE_PRESETS)[number]) {
    onSetBuild(preset.build);
    onSetSteps(preset.steps);
    setSelectedAct('all');
    await write('route', {build: preset.build, steps: preset.steps});
  }

  function handleAutoConnectLog() {
    setLogNotice('');
    onGuard(async () => {
      const connected = await call<string>('detect_client_log');
      setLogNotice(`Подключён журнал: ${connected}`);
    });
  }

  const currentKind = current ? classifyStepKind(current) : 'zone';

  return (
    <div className="campaign-shell">
      {/* 1. Act Progress Rail (Exile UI style) */}
      {acts.length > 0 && (
        <div className="act-rail" role="tablist" aria-label="Прогресс по актам">
          {acts.length > 1 && (
            <button
              type="button"
              role="tab"
              aria-selected={effectiveActFilter === 'all'}
              className={`act-card act-card-all ${effectiveActFilter === 'all' ? 'selected' : ''}`}
              onClick={() => setSelectedAct('all')}
            >
              <span className="act-card-head">
                <strong>Все акты</strong>
                <span className="mono">{completedCount}/{sourceSteps.length}</span>
              </span>
              <span className="act-bar">
                <span style={{width: `${progressPct}%`}} />
              </span>
            </button>
          )}
          {acts.map(act => {
            const pct = act.totalSteps ? Math.round((act.completedSteps / act.totalSteps) * 100) : 0;
            const d = formatDelta(act.deltaMs);
            const isSelected = effectiveActFilter === act.id;
            return (
              <button
                key={act.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`act-card status-${act.status} ${isSelected ? 'selected' : ''}`}
                onClick={() => setSelectedAct(act.id)}
              >
                <span className="act-card-head">
                  <strong>{act.shortLabel}</strong>
                  <span className="mono">
                    {act.status === 'done' && act.splitMs !== null
                      ? clock(act.splitMs)
                      : `${act.completedSteps}/${act.totalSteps}`}
                  </span>
                </span>
                <span className="act-card-meta">
                  <span>{act.status === 'done' ? 'Пройден' : act.status === 'active' ? 'В процессе' : 'Ожидает'}</span>
                  {d.text && <span className={`mono ${d.cls}`}>{d.text}</span>}
                </span>
                <span className="act-bar">
                  <span style={{width: `${pct}%`}} />
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* 2. Exile UI Live Hero Panel */}
      <section className="exile-hero">
        <div className="exile-hero-left">
          <div className="exile-hero-kicker">
            <CurrencyIcon id="waystone" size={22} />
            <span>{activeActSummary?.label ?? 'Кампания PoE 2'}</span>
            <span aria-hidden="true">·</span>
            <span>{active ? run?.build : build}</span>
          </div>
          <div className="exile-timer-row">
            <div className="timer">
              {clock(elapsed)}
              <em>.{String(Math.floor(elapsed / 10) % 100).padStart(2, '0')}</em>
            </div>
            <div className="exile-pace">
              <div>
                <small>{matchingReference ? 'Эталон' : 'Личный рекорд'}</small>
                <strong className="mono">{best ? clock(best.elapsed) : '—'}</strong>
              </div>
              {deltaText && (
                <div className={delta !== null && delta <= 0 ? 'delta-pos' : 'delta-neg'}>
                  <small>Темп</small>
                  <strong className="mono">{deltaText}</strong>
                </div>
              )}
            </div>
          </div>

          <div className="exile-progress-wrap">
            <div className="exile-progress-meta">
              <span>Прогресс маршрута: {completedCount} из {sourceSteps.length}</span>
              <span className="mono">{progressPct}%</span>
            </div>
            <div className="exile-progress-track">
              <div className="exile-progress-fill" style={{width: `${progressPct}%`}} />
            </div>
          </div>

          <div className="actions exile-hero-actions">
            {active ? (
              <>
                <button
                  type="button"
                  onClick={() => onAction(run?.running ? 'pause' : 'resume')}
                >
                  {run?.running ? 'Пауза' : 'Продолжить'}
                </button>
                <button type="button" disabled={!run?.running} onClick={() => onAction('split')}>
                  Сплит вручную
                </button>
                <button type="button" disabled={!run?.times.length} onClick={() => onAction('undo')}>
                  Шаг назад
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (confirm('Сбросить текущую попытку?')) onAction('reset');
                  }}
                >
                  Сброс
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="primary"
                  disabled={!ready || editor}
                  onClick={() => onAction('start')}
                >
                  ▶ Начать забег
                </button>
                <button type="button" onClick={onOpenHud}>
                  Открыть HUD оверлей
                </button>
              </>
            )}
          </div>
        </div>

        {/* Right side: Current Objective + Next Objective (Exile UI live card) */}
        <div className="exile-objective-col">
          <div className="exile-current-card">
            <div className="exile-obj-header">
              <span className="exile-obj-type">
                <StepKindIcon kind={currentKind} size={18} />
                <span>{active ? `Текущая цель · ${StepKindLabel(currentKind)}` : 'Стартовый этап'}</span>
              </span>
              {current?.zone && (
                <span className="mono exile-zone-code">{displayZone(current.zone)}</span>
              )}
            </div>
            <h3>{current?.name || (run?.finished ? 'Кампания завершена!' : 'Выбери маршрут')}</h3>
            <CampaignRewardHint zone={current?.zone} />
        <HudStepHint hint={current?.hint} />
          </div>

          {nextStep && !run?.finished && (
            <div className="exile-next-card">
              <span className="exile-next-label">
                <StepKindIcon kind={classifyStepKind(nextStep)} size={15} />
                <span>Далее</span>
              </span>
              <strong>{nextStep.name}</strong>
              {nextStep.zone && <small className="mono">{nextStep.zone}</small>}
            </div>
          )}
        </div>
      </section>

      {/* 3. Auto-Sync Client.txt Bar (Zero Text Inputs!) */}
      <section className="autosync-strip" aria-label="Автосинхронизация с игрой">
        <div className="autosync-info">
          <div className="autosync-title">
            <strong>Авто-трекинг по Client.txt</strong>
            <span className="autosync-state">
              {snap?.logError
                ? `Ошибка чтения · ${snap.logError}`
                : snap?.log
                  ? `Подключён · ${snap.zone ? 'Зона: ' + displayZone(snap.zone) : 'ожидание смены локации'}`
                  : 'Авто-переход при входе в локацию · авто-старт при входе в Акт 1'}
            </span>
          </div>
          {logNotice && <small role="status">{logNotice}</small>}
        </div>

        <div className="autosync-controls">
          <button type="button" onClick={handleAutoConnectLog}>
            {isTauri() ? 'Найти Client.txt автоматически' : 'Подключить файл Client.txt'}
          </button>

          {!isTauri() && upcomingZonedChoices.length > 0 && (
            <div className="sim-zone-pills" role="group" aria-label="Симуляция входа в локацию">
              <small>Вход в зону:</small>
              {upcomingZonedChoices.map(choice => (
                <button
                  key={choice.stepIndex}
                  type="button"
                  className={choice.stepIndex === completedCount || choice.skipsBoss ? 'primary' : ''}
                  title={`Симулировать запись Client.txt для «${choice.zone}»`}
                  onClick={() => onGuard(() => call('simulate_zone', {zone: choice.zone}))}
                >
                  → {choice.zone}
                  {choice.skipsBoss ? ' (авто-босс)' : ''}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 4. Visual One-Click Route Presets (when not running) */}
      <CampaignLocations run={locationRun} previous={previousLocations}
        elapsed={locationRun === run && run?.running ? elapsed : undefined}/>
      {!active && (
        <section className="preset-grid-section">
          <div className="sectionhead">
            <h2>Маршрут кампании 0.5.5</h2>
            <small>Переключается в один клик · автосплиты настроены по зонам Client.txt</small>
          </div>
          <div className="route-preset-grid">
            {ROUTE_PRESETS.map(preset => {
              const isActivePreset = build === preset.build && steps.length === preset.steps.length;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isActivePreset}
                  className={`route-preset-card ${isActivePreset ? 'on' : ''}`}
                  onClick={() => onGuard(() => selectPreset(preset))}
                >
                  <CurrencyIcon id={preset.icon} size={30} />
                  <span className="route-preset-body">
                    <strong>{preset.label}</strong>
                    <small>{preset.subtitle} · {preset.steps.length} эт.</small>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 5. Visual Step Timeline */}
      <section>
        <div className="sectionhead">
          <h2>
            {effectiveActFilter === 'all'
              ? 'Этапы маршрута'
              : acts.find(a => a.id === effectiveActFilter)?.label ?? 'Этапы маршрута'}
          </h2>
          <small>
            {visibleStepIndices.length} этапов · автопереход пропускает вехи боссов при входе в следующую зону
          </small>
        </div>

        <div className="timeline-list">
          {visibleStepIndices.map(idx => {
            const s = sourceSteps[idx];
            const isDone = run?.times[idx] !== undefined;
            const isCurrent = active && idx === completedCount;
            const kind = classifyStepKind(s);
            const splitMs = run?.times[idx];
            const bestMs = best?.times[idx];
            const splitDelta =
              splitMs !== undefined && bestMs !== undefined ? formatDelta(splitMs - bestMs) : null;

            return (
              <div
                key={idx}
                className={`step timeline-step ${isCurrent ? 'current' : ''} ${isDone ? 'done' : ''}`}
              >
                <span className="step-status-col">
                  <span className="index">
                    {isDone ? '✓' : String(idx + 1).padStart(2, '0')}
                  </span>
                  <StepKindIcon kind={kind} size={17} />
                </span>

                <div className="step-main-col">
                  <div className="step-title-line">
                    <strong>{s.name}</strong>
                    {s.zone && <small className="mono step-zone-tag">{s.zone}</small>}
                  </div>
                  <HudStepHint hint={s.hint} />
                </div>

                <div className="step-time-col">
                  {splitMs !== undefined ? (
                    <>
                      <span className="mono">{clock(splitMs)}</span>
                      {splitDelta?.text && (
                        <small className={`mono ${splitDelta.cls}`}>{splitDelta.text}</small>
                      )}
                    </>
                  ) : (
                    <small className="step-mode-label">
                      {s.zone ? 'Авто' : 'Авто по след. зоне'}
                    </small>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 6. Clean Secondary Tools Drawer (keeps primary view zero-input & visual) */}
      <section className="secondary-tools">
        <div className="sectionhead">
          <h2>Дополнительно</h2>
          <div className="segmented" role="tablist" aria-label="Дополнительные инструменты кампании">
            {(
              [
                ['starters', 'Стартеры 0.5.5'],
                ['pob', 'PoB2 билд'],
                ['board', 'Схема зон'],
                ['editor', 'Редактор маршрута'],
                ['history', `История (${history.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`seg ${drawerTab === id ? 'on' : ''}`}
                onClick={() => {
                  const next = drawerTab === id ? 'none' : id;
                  setDrawerTab(next);
                  setEditor(next === 'editor');
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {drawerTab === 'starters' && (
          <>
            <StarterHints steps={steps} onApply={onApplyHints} editing={false} />
            <CampaignPrep />
          </>
        )}

        {drawerTab === 'pob' && (
          <BuildProfilePanel steps={steps} onApplyRoute={onApplyHints} />
        )}

        {drawerTab === 'board' && (
          <RouteBoard steps={sourceSteps} activeIndex={active ? completedCount : 0} />
        )}

        {drawerTab === 'editor' && (
          <div className="drawer-editor">
            <BuildImport
              onImport={(title, gems) => {
                onSetBuild(title);
                onSetSteps(
                  steps.map((s, i) =>
                    i === 1
                      ? {...s, hint: s.hint.split(' · Камни билда:')[0] + ' · Камни билда: ' + gems.join(', ')}
                      : s,
                  ),
                );
              }}
            />
            <label>
              Название профиля и маршрута
              <input value={build} onChange={e => onSetBuild(e.target.value)} />
            </label>
            {steps.map((s, i) => (
              <div className="editrow" key={i}>
                {(['name', 'zone', 'hint'] as const).map((k, j) => (
                  <input
                    key={k}
                    aria-label={['Этап', 'Зона журнала', 'Подсказка'][j]}
                    placeholder={['Этап', 'Зона или ID для автосплита', 'Подсказка'][j]}
                    value={s[k]}
                    onChange={e =>
                      onSetSteps(steps.map((old, n) => (i === n ? {...old, [k]: e.target.value} : old)))
                    }
                  />
                ))}
                <button
                  type="button"
                  aria-label={`Удалить этап ${i + 1}`}
                  onClick={() => onSetSteps(steps.filter((_, n) => n !== i))}
                >
                  ×
                </button>
              </div>
            ))}
            <div className="actions">
              <button type="button" onClick={() => onSetSteps([...steps, {name: '', zone: '', hint: ''}])}>
                Добавить этап
              </button>
              <button
                type="button"
                className="primary"
                onClick={() =>
                  onGuard(async () => {
                    if (!build.trim() || !steps.length || steps.some(s => !s.name.trim())) {
                      throw Error('Заполни названия этапов');
                    }
                    await write('route', {build, steps});
                    setEditor(false);
                    setDrawerTab('none');
                  })
                }
              >
                Сохранить маршрут
              </button>
            </div>
            {!active && (
              <RouteLibrary
                current={{build, steps}}
                onSelect={async nextRoute => {
                  await write('route', {build: nextRoute.build, steps: nextRoute.steps});
                  onSetBuild(nextRoute.build);
                  onSetSteps(nextRoute.steps);
                  setEditor(false);
                  setDrawerTab('none');
                }}
              />
            )}
          </div>
        )}

        {drawerTab === 'history' && (
          <>
            <div className="reference-bar">
              <div>
                <h3>Эталонный забег</h3>
                {reference ? (
                  <p>
                    {reference.build} · {clock(reference.elapsed)} · {reference.times.length} этапов
                  </p>
                ) : (
                  <p>Загрузи JSON-сплиты для сравнения темпа с эталоном.</p>
                )}
              </div>
              <div className="actions">
                <label className="file">
                  Импорт сплитов JSON
                  <input
                    type="file"
                    accept=".json"
                    disabled={active}
                    onChange={e => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) {
                        onGuard(async () => {
                          const ref = importReference(await file.text());
                          await write('reference', ref);
                          onSetSteps(ref.steps);
                          onSetBuild(ref.build);
                          await write('route', {steps: ref.steps, build: ref.build});
                          await broadcast('changed');
                        });
                      }
                    }}
                  />
                </label>
                {reference && (
                  <button
                    type="button"
                    onClick={() =>
                      onGuard(async () => {
                        await write('reference', null);
                        await broadcast('changed');
                      })
                    }
                  >
                    Сравнивать с личным рекордом
                  </button>
                )}
              </div>
            </div>
            <RunHistory
              history={history}
              reference={reference}
              onPractice={
                active
                  ? undefined
                  : (h, i) => {
                      onSetBuild(h.build);
                      onSetSteps([h.steps[i]]);
                      setDrawerTab('editor');
                      setEditor(true);
                      window.scrollTo(0, 0);
                    }
              }
            />
          </>
        )}
      </section>
    </div>
  );
}
