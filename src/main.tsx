import {actFiveSixTemplate} from './actFiveSixRoute';
import {actFourRoute} from './actFourRoute';
import {interludeRoute} from './interludeRoute';
import {CampaignPrep, StarterHints} from './campaignPrep';
import {actThreeRoute} from './actThreeRoute';
import {actTwoRoute} from './actTwoRoute';
import {actOneRoute, displayZone} from './actOneRoute';
import {BuildProfilePanel} from './buildProfile';
import {FloatingHudPreview} from './hudOverlay';
import {Instilling} from './instilling';
import {ReferencesPage} from './references';
import {Ritual} from './ritual';
import {RouteBoard} from './routeBoard';
import {HudPresets} from './hudPresets';
import {HudStepHint} from './hudStepHint';
import {QuickWheel} from './quickWheel';
import {QuickPrice} from './quickPrice';
import {HotkeySettings, shortcutLabel, type Bindings} from './hotkeys';
import {RouteLibrary} from './routes';
import {LootFilter} from './lootFilter';
import {RunHistory} from './runHistory';
import {importReference, sameRoute} from './reference';
import {BuildImport} from './buildImport';
import React, {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {
  broadcast,
  call,
  clock,
  forestDrill,
  isTauri,
  read,
  route,
  startWindowDrag,
  subscribe,
  write,
  type Run,
  type Snapshot,
  type Step,
} from './native';
import {MarketPage} from './market';
import {Library, Items} from './tools';
import './style.css';

const hudMode = new URLSearchParams(location.search).has('hud');
const overlayWindow = new URLSearchParams(location.search).has('overlay');
if (hudMode || overlayWindow) document.documentElement.dataset.window = 'overlay';

const TABS = [
  {id: 'Кампания', glyph: '◷', icon: 'artificers', desc: 'Маршруты 0.5.5, стартеры, PoB2 и таймер'},
  {id: 'Рынок', glyph: '⇄', icon: 'divine', desc: 'Курсы валют, сканер и флипы'},
  {id: 'Предметы', glyph: '◇', icon: 'exalted', desc: 'Сравнение, PoB2-экипировка и сундук'},
  {id: 'Крафт', glyph: '⚒', icon: 'alch', desc: 'Рецепты, Омены, симулятор и бюджет'},
  {id: 'Библиотека', glyph: '▤', icon: 'chaos', desc: 'Заметки, чек-листы и regex'},
  {id: 'Лут-фильтр', glyph: '⌁', icon: 'artificers', desc: 'Редактор, версии и цены'},
  {id: 'Ритуал', glyph: '◈', icon: 'alch', desc: 'Оценка наград за Tribute'},
  {id: 'Instilling', glyph: '❖', icon: 'divine', desc: 'Пассивки и Liquid Emotions'},
  {id: 'Справочники', glyph: '✦', icon: 'exalted', desc: 'Классы, бонусы, руны и убежища'},
] as const;
const WHEEL_TOOLS = [...TABS.slice(0, 7), {id: 'Проверка', icon: 'divine'}];
type OverlayLayout = 'compact' | 'expand' | 'price' | 'hide';

function App() {
  const [page, setPage] = useState('Инструменты');
  const [snap, setSnap] = useState<Snapshot>();
  const [anchor, setAnchor] = useState(0);
  const [tick, setTick] = useState(0);
  const [reference, setReference] = useState<Run | null>(null);
  const [history, setHistory] = useState<Run[]>([]);
  const [error, setError] = useState('');
  const [config, setConfig] = useState(false);
  const [steps, setSteps] = useState<Step[]>(route);
  const [build, setBuild] = useState('Лучник · старт кампании');
  const [log, setLog] = useState('');
  const [ready, setReady] = useState(false);
  const [host, setHost] = useState('http://127.0.0.1:4178');
  const [token, setToken] = useState('');
  const [editor, setEditor] = useState(false);
  const [bindings, setBindings] = useState<Bindings>({});
  const [simZone, setSimZone] = useState('');
  const [wheelOpen, setWheelOpen] = useState(overlayWindow);
  const [priceRequest, setPriceRequest] = useState(0);
  const [itemPreview, setItemPreview] = useState<{raw: string}>();

  function overlayLayout(mode: 'toggle' | OverlayLayout, nextPage?: string) {
    if (nextPage) {
      setPage(nextPage);
      setConfig(false);
    }
    if (isTauri()) {
      guard(() => call('open_overlay', {mode}));
    } else {
      setPriceRequest(mode === 'price' ? request => request + 1 : 0);
      setWheelOpen(current => mode === 'toggle' ? !current : mode === 'compact');
    }
  }

  function openWheelTool(page: string) {
    if (page === 'Проверка') overlayLayout('price');
    else overlayLayout('expand', page);
  }

  const guard = (f: () => Promise<unknown>) => {
    setError('');
    void f().catch(e => setError(String(e)));
  };

  useEffect(() => {
    let live = true;
    let seq = 0;
    const reload = async () => {
      const id = ++seq;
      const [state, h, ref] = await Promise.all([
        call<Snapshot>('status'),
        call<Run[]>('history'),
        read<Run | null>('reference', null),
      ]);
      if (live && id === seq) {
        setSnap(state);
        setAnchor(performance.now());
        setTick(performance.now());
        setHistory(h);
        setReference(ref);
      }
    };
    const sub = subscribe('changed', () => guard(reload));
    guard(async () => {
      await sub;
      await reload();
      const [draft, connection, s, keys] = await Promise.all([
        read('route', {build, steps: route}),
        read('connection', {host, token: ''}),
        call<Snapshot>('status'),
        call<Bindings>('hotkey_settings'),
      ]);
      if (live) {
        setSteps(draft.steps);
        setBuild(draft.build);
        setHost(connection.host);
        setToken(connection.token);
        setLog(s.log);
        setReady(true);
        setBindings(keys);
      }
    });
    return () => {
      live = false;
      void sub.then(fn => fn()).catch(() => {});
    };
  }, []);

  const run = snap?.run;
  const active = !!run?.steps.length && !run.finished;

  useEffect(() => {
    if (!run?.running) return;
    const id = setInterval(() => setTick(performance.now()), 100);
    return () => clearInterval(id);
  }, [run?.running]);

  const elapsed = (run?.elapsed ?? 0) + (run?.running ? Math.max(0, tick - anchor) : 0);

  useEffect(() => {
    if (!overlayWindow) return;
    const sub = subscribe<OverlayLayout>('overlay-layout', layout => {
      setWheelOpen(layout === 'compact');
      setPriceRequest(layout === 'price' ? request => request + 1 : 0);
    });
    return () => { void sub.then(f => f()); };
  }, []);

  // Browser keyboard shortcuts matching desktop defaults when running in Web mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (overlayWindow || wheelOpen || priceRequest) && !e.defaultPrevented) {
        overlayLayout('hide');
        return;
      }
      if (isTauri() || hudMode || e.repeat) return;
      if (e.shiftKey && !e.altKey && !e.metaKey && e.code === 'Space' &&
          !(e.target as HTMLElement).closest('input,textarea,select,[contenteditable="true"]')) {
        e.preventDefault();
        overlayLayout('toggle');
        return;
      }
      if (!e.ctrlKey || !e.shiftKey) return;
      if (e.code === 'KeyE') {
        e.preventDefault();
        overlayLayout('price');
      } else if (e.code === 'F9') {
        e.preventDefault();
        void call('action', {kind: 'split'});
      } else if (e.code === 'F10') {
        e.preventDefault();
        void call('hud', {mode: snap?.hudVisible ? 'hide' : 'view'});
      } else if (e.code === 'F8') {
        e.preventDefault();
        void call('hud', {mode: snap?.edit ? 'view' : 'edit'});
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [snap?.hudVisible, snap?.edit, wheelOpen, priceRequest]);

  const current = run?.steps[run.times.length];
  const sourceSteps = active ? run!.steps : steps;
  const matchingReference =
    reference &&
    reference.build === (run?.build || build) &&
    sameRoute(reference.steps, run?.steps.length ? run.steps : steps)
      ? reference
      : null;
  const best =
    matchingReference ??
    history
      .filter(h => h.build === (run?.build || build) && sameRoute(h.steps, run?.steps.length ? run.steps : steps))
      .sort((a, b) => a.elapsed - b.elapsed)[0];
  const last = (run?.times.length ?? 0) - 1;
  const delta = best && last >= 0 ? run!.times[last] - best.times[last] : null;
  const deltaText = delta === null ? '' : (delta < 0 ? '−' : '+') + clock(Math.abs(delta));

  const act = (kind: string) =>
    guard(async () => {
      if (kind === 'start') await write('route', {steps, build});
      await call('action', {kind, steps: kind === 'start' ? steps : null, build: kind === 'start' ? build : null});
    });

  const showHud = (mode: string) => guard(() => call('hud', {mode}));

  async function applyRouteHints(nextSteps: Step[]) {
    if (!editor) await write('route', {build, steps: nextSteps});
    setSteps(nextSteps);
  }

  if (hudMode) {
    return (
      <div
        className="hud"
        onMouseDown={e => {
          if (snap?.edit && e.button === 0 && !(e.target as HTMLElement).closest('button,select,input,label,.hud-presets')) {
            startWindowDrag();
          }
        }}
      >
        <div className="hudtop">
          <b>EXILE DESK</b>
          <span>{snap?.edit ? 'Перемещение' : displayZone(snap?.zone ?? '') || 'Практика'}</span>
        </div>
        <div className="hudtime">
          {clock(elapsed)} <small>{deltaText}</small>
        </div>
        <strong>{current?.name || (run?.finished ? 'Финиш' : 'Ожидание старта')}</strong>
        <HudStepHint hint={current?.hint} />
        {snap?.edit && <HudPresets onLock={() => showHud('view')} />}
        {error && <span>{error}</span>}
      </div>
    );
  }

  const price = priceRequest > 0 && <QuickPrice
    key={priceRequest} host={host} token={token}
    shortcut={bindings.price && shortcutLabel(bindings.price.key)}
    onClose={() => overlayLayout('hide')}
    onItems={raw => { setItemPreview({raw}); overlayLayout('expand', 'Предметы'); }}
  />;
  return (
    <>
    {overlayWindow && wheelOpen && (
      <QuickWheel tools={WHEEL_TOOLS} open={openWheelTool} onClose={() => overlayLayout('hide')} />
    )}
    {overlayWindow && price}
    <div className={overlayWindow ? 'app app-overlay' : 'app'} hidden={overlayWindow && (wheelOpen || priceRequest > 0)}>
      <aside>
        <button
          className="brand"
          onClick={() => {
            setPage('Инструменты');
            setConfig(false);
          }}
        >
          <i>ED</i> Exile Desk
        </button>
        <nav aria-label="Разделы приложения">
          {TABS.map(tab => (
            <button
              key={tab.id}
              className={page === tab.id && !config ? 'nav on' : 'nav'}
              onClick={() => {
                setPage(tab.id);
                setConfig(false);
              }}
            >
              <span aria-hidden="true">{tab.glyph}</span>
              {tab.id}
            </button>
          ))}
        </nav>
        <button className={config ? 'settings on' : 'settings'} onClick={() => setConfig(!config)}>
          <span aria-hidden="true">⚙</span>
          Настройки
        </button>
      </aside>

      <main>
        <header>
          <div>
            <h1>{config ? 'Настройки' : page}</h1>
            <small className="header-meta">
              {active
                ? `Забег: ${run?.build} · ${clock(elapsed)}`
                : 'Path of Exile 2 · мультитул и игровой оверлей'}
            </small>
          </div>
          <div className="toolbar">
            {overlayWindow ? <>
              <button onClick={() => overlayLayout('compact')}>Быстрый выбор</button>
              <button onClick={() => overlayLayout('hide')} aria-label="Закрыть игровой оверлей">×</button>
            </> : <button onClick={() => overlayLayout('toggle')}>Игровой оверлей</button>}
            <button onClick={() => showHud(snap?.hudVisible && !isTauri() ? 'hide' : 'view')}>
              {snap?.hudVisible && !isTauri() ? 'Скрыть HUD' : 'Открыть HUD'}
            </button>
          </div>
        </header>

        {error && <p role="alert">{error}</p>}

        {config ? (
          <section>
            <h2>Подключения</h2>
            <label>
              Журнал игры · полный путь к Client.txt
              <input value={log} onChange={e => setLog(e.target.value)} placeholder="C:\Program Files (x86)\Grinding Gear Games\Path of Exile 2\logs\Client.txt" />
            </label>
            <button onClick={() => guard(() => call('set_log', {path: log.trim()}))}>Подключить журнал</button>
            {snap?.log && <p>Подключён: {snap.log}</p>}

            <label>
              Адрес рыночного сервера
              <input value={host} onChange={e => setHost(e.target.value)} />
            </label>
            <label>
              Ключ доступа
              <input type="password" value={token} onChange={e => setToken(e.target.value)} />
            </label>
            <button
              onClick={() =>
                guard(async () => {
                  const u = new URL(host);
                  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))) {
                    throw Error('Для удалённого подключения нужен HTTPS');
                  }
                  await write('connection', {host: u.origin, token});
                  setHost(u.origin);
                  setConfig(false);
                })
              }
            >
              Сохранить подключение
            </button>
            <HotkeySettings bindings={bindings} onChange={setBindings} />
          </section>
        ) : page === 'Инструменты' ? (
          <section>
            <div className="sectionhead">
              <h2>Быстрый выбор раздела</h2>
              {bindings.dashboard && !bindings.dashboard.error && (
                <small>Игровой оверлей · {shortcutLabel(bindings.dashboard.key)}</small>
              )}
            </div>
            <div className="tiles">
              {TABS.map(tab => (
                <button key={tab.id} onClick={() => setPage(tab.id)}>
                  <img src={`/icons/${tab.icon}.png`} alt="" />
                  <strong>{tab.id}</strong>
                  <small>{tab.desc}</small>
                </button>
              ))}
            </div>
          </section>
        ) : page === 'Рынок' ? (
          <MarketPage host={host} token={token} />
        ) : page === 'Instilling' ? (
          <Instilling host={host} token={token} />
        ) : page === 'Ритуал' ? (
          <Ritual host={host} token={token} />
        ) : page === 'Лут-фильтр' ? (
          <LootFilter host={host} token={token} />
        ) : page === 'Предметы' ? (
          <Items host={host} token={token} preview={itemPreview} />
        ) : page === 'Справочники' ? (
          <ReferencesPage />
        ) : page === 'Библиотека' || page === 'Крафт' ? (
          <Library host={host} token={token} key={page} craft={page === 'Крафт'} />
        ) : (
          <>
            <section className="hero">
              <div>
                <small>{active ? 'Текущий забег' : run?.finished ? 'Забег завершён' : 'Тренировка кампании'}</small>
                <h2>{active ? run?.build : build}</h2>
                <div className="timer">
                  {clock(elapsed)}
                  <em>.{String(Math.floor(elapsed / 10) % 100).padStart(2, '0')}</em>
                </div>
              </div>
              <div className="right">
                <small>{matchingReference ? 'Эталон' : 'Личный рекорд'}</small>
                <b>{best ? clock(best.elapsed) : '—'}</b>
                <span className={delta !== null ? (delta < 0 ? 'delta-pos' : 'delta-neg') : ''}>{deltaText}</span>
              </div>
            </section>

            <p role="status">
              {snap?.logError
                ? 'Журнал недоступен · ' + snap.logError
                : snap?.log
                  ? 'Client.txt подключён' +
                    (snap.zone ? ' · последняя зона: ' + displayZone(snap.zone) : ' · ожидаю событие зоны')
                  : isTauri()
                    ? 'Подключи Client.txt в настройках для автосплитов.'
                    : 'Веб-режим: отмечай сплиты вручную или проверь автосплит симуляцией входа в зону ниже.'}
            </p>

            <div className="actions">
              {active ? (
                <>
                  <button className="primary" disabled={!run?.running} onClick={() => act('split')}>
                    Отметить сплит
                  </button>
                  <button onClick={() => act(run?.running ? 'pause' : 'resume')}>
                    {run?.running ? 'Пауза' : 'Продолжить'}
                  </button>
                  <button disabled={!run?.times.length} onClick={() => act('undo')}>
                    Отменить сплит
                  </button>
                  <button
                    onClick={() => {
                      if (confirm('Сбросить текущую попытку?')) act('reset');
                    }}
                  >
                    Сброс
                  </button>
                  {!isTauri() && current?.zone && (
                    <button
                      type="button"
                      onClick={() => guard(() => call('simulate_zone', {zone: current.zone}))}
                    >
                      Симулировать вход: {current.zone}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button className="primary" disabled={!ready || editor} onClick={() => act('start')}>
                    ▶ Начать забег
                  </button>
                  <button disabled={!ready} onClick={() => setEditor(!editor)}>
                    {editor ? 'Закрыть редактор' : 'Изменить маршрут'}
                  </button>
                </>
              )}
            </div>

            {!isTauri() && active && (
              <form
                className="actions"
                onSubmit={e => {
                  e.preventDefault();
                  if (!simZone.trim()) return;
                  guard(() => call('simulate_zone', {zone: simZone.trim()}));
                  setSimZone('');
                }}
              >
                <input
                  aria-label="Код или название зоны из Client.txt"
                  placeholder="Зона или код Client.txt (напр. Clearfell, G1_13_1)"
                  value={simZone}
                  onChange={e => setSimZone(e.target.value)}
                  style={{maxWidth: 380}}
                />
                <button type="submit" disabled={!simZone.trim()}>
                  Отправить событие зоны
                </button>
              </form>
            )}

            {!active && !editor && <CampaignPrep />}

            {!active && <>
              <StarterHints steps={steps} onApply={applyRouteHints} editing={editor} />
              <BuildProfilePanel steps={steps} onApplyRoute={applyRouteHints} />
            </>}

            {editor ? (
              <section>
                <div className="actions">
                  <button
                    onClick={() => {
                      setSteps(forestDrill);
                      setBuild('Акт 1 · тренировка Grelwood');
                    }}
                  >
                    Тренировка Grelwood · акт 1
                  </button>
                  <button
                    onClick={() => {
                      setSteps(actOneRoute);
                      setBuild('Акт 1 · полный маршрут');
                    }}
                  >
                    Полный акт 1
                  </button>
                  <button
                    onClick={() => {
                      setSteps(actTwoRoute);
                      setBuild('Акт 2 · Vastiri → Dreadnought · 0.5.5');
                    }}
                  >
                    Акт 2 · 0.5.5
                  </button>
                  <button
                    onClick={() => {
                      setSteps(actThreeRoute);
                      setBuild('Акт 3 · Sandswept → Doryani · 0.5.5');
                    }}
                  >
                    Акт 3 · 0.5.5
                  </button>
                  <button
                    onClick={() => {
                      setSteps(actFourRoute);
                      setBuild('Акт 4 · Kingsmarch → Tavakai · 0.5.5');
                    }}
                  >
                    Акт 4 · 0.5.5
                  </button>
                  <button
                    onClick={() => {
                      setSteps([...actOneRoute, ...actTwoRoute, ...actThreeRoute, ...actFourRoute]);
                      setBuild('Акты 1–4 · 0.5.5');
                    }}
                  >
                    Акты 1–4 · 0.5.5
                  </button>
                  <button
                    onClick={() => {
                      setSteps(interludeRoute);
                      setBuild('Интерлюдии · Tavakai → Атлас · 0.5.5');
                    }}
                  >
                    Интерлюдии · 0.5.5
                  </button>
                  <button
                    onClick={() => {
                      setSteps([...actOneRoute, ...actTwoRoute, ...actThreeRoute, ...actFourRoute, ...interludeRoute]);
                      setBuild('Кампания до Атласа · 0.5.5');
                    }}
                  >
                    Вся кампания до Атласа · 0.5.5
                  </button>
                  <button
                    onClick={() => {
                      setSteps(actFiveSixTemplate);
                      setBuild('Акты 5–6 · шаблон 1.0');
                    }}
                  >
                    Акты 5–6 · шаблон 1.0
                  </button>
                </div>
                <small className="muted">Шаблон 1.0 предназначен для ручного заполнения. Зоны и автосплиты требуют проверки по Client.txt после релиза игры.</small>

                <BuildImport
                  onImport={(title, gems) => {
                    setBuild(title);
                    setSteps(
                      steps.map((s, i) =>
                        i === 1
                          ? {...s, hint: s.hint.split(' · Камни билда:')[0] + ' · Камни билда: ' + gems.join(', ')}
                          : s,
                      ),
                    );
                  }}
                />
                <label>
                  Профиль и маршрут
                  <input value={build} onChange={e => setBuild(e.target.value)} />
                </label>
                {steps.map((s, i) => (
                  <div className="editrow" key={i}>
                    {(['name', 'zone', 'hint'] as const).map((k, j) => (
                      <input
                        key={k}
                        aria-label={['Этап', 'Зона журнала', 'Подсказка'][j]}
                        placeholder={['Этап', 'Зона или ID для автосплита', 'Подсказка'][j]}
                        value={s[k]}
                        onChange={e => setSteps(steps.map((old, n) => (i === n ? {...old, [k]: e.target.value} : old)))}
                      />
                    ))}
                    <button aria-label={`Удалить этап ${i + 1}`} onClick={() => setSteps(steps.filter((_, n) => n !== i))}>
                      ×
                    </button>
                  </div>
                ))}
                <div className="actions">
                  <button onClick={() => setSteps([...steps, {name: '', zone: '', hint: ''}])}>Добавить этап</button>
                  <button
                    className="primary"
                    onClick={() =>
                      guard(async () => {
                        if (!build.trim() || !steps.length || steps.some(s => !s.name.trim())) {
                          throw Error('Заполни названия');
                        }
                        await write('route', {build, steps});
                        setEditor(false);
                      })
                    }
                  >
                    Сохранить
                  </button>
                </div>
              </section>
            ) : (
              <section>
                <div className="sectionhead">
                  <h2>Маршрут</h2>
                  <small>{sourceSteps.length} этапов</small>
                </div>
                {sourceSteps.map((s, i) => (
                  <div key={i} className={'step ' + (active && i === run?.times.length ? 'current' : '')}>
                    <span className="index">{String(i + 1).padStart(2, '0')}</span>
                    <div>
                      <strong>{s.name}</strong>
                      <HudStepHint hint={s.hint} />
                    </div>
                    <small>{run?.times[i] !== undefined ? clock(run.times[i]) : s.zone ? 'Авто' : 'Вручную'}</small>
                  </div>
                ))}
              </section>
            )}

            <RouteBoard steps={sourceSteps} activeIndex={active ? run?.times.length ?? 0 : 0} />

            {!active && (
              <RouteLibrary
                current={{build, steps}}
                onSelect={async nextRoute => {
                  await write('route', {build: nextRoute.build, steps: nextRoute.steps});
                  setBuild(nextRoute.build);
                  setSteps(nextRoute.steps);
                  setEditor(false);
                }}
              />
            )}

            <section>
              <h2>Эталонный забег</h2>
              {reference && (
                <p>
                  {reference.build} · {clock(reference.elapsed)} · {reference.times.length} этапов
                </p>
              )}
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
                      if (file)
                        guard(async () => {
                          const ref = importReference(await file.text());
                          await write('reference', ref);
                          setReference(ref);
                          setSteps(ref.steps);
                          setBuild(ref.build);
                          await write('route', {steps: ref.steps, build: ref.build});
                          await broadcast('changed');
                        });
                    }}
                  />
                </label>
                {reference && (
                  <button
                    onClick={() =>
                      guard(async () => {
                        await write('reference', null);
                        await broadcast('changed');
                      })
                    }
                  >
                    Сравнивать с личным рекордом
                  </button>
                )}
              </div>
            </section>

            <RunHistory
              history={history}
              reference={reference}
              onPractice={
                active
                  ? undefined
                  : (h, i) => {
                      setBuild(h.build);
                      setSteps([h.steps[i]]);
                      setEditor(true);
                      window.scrollTo(0, 0);
                    }
              }
            />
          </>
        )}
      </main>

      {!isTauri() && snap?.hudVisible && (
        <FloatingHudPreview
          elapsed={elapsed}
          deltaText={deltaText}
          current={current}
          run={run}
          zone={snap.zone}
          edit={snap.edit}
          onSplit={() => act('split')}
          onToggleEdit={() => showHud(snap.edit ? 'view' : 'edit')}
          onClose={() => showHud('hide')}
          onSimulateZone={z => guard(() => call('simulate_zone', {zone: z}))}
        />
      )}
      {!isTauri() && wheelOpen && (
        <div className="wheel-preview">
          <QuickWheel tools={WHEEL_TOOLS} open={openWheelTool} onClose={() => overlayLayout('hide')} />
        </div>
      )}
      {!isTauri() && price && <div className="wheel-preview">{price}</div>}
    </div>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
