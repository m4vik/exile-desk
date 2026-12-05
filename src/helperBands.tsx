import React, {useEffect, useState} from 'react';
import levels from '../shared/campaignAreaLevels.json';
import {zoneMatches} from '../shared/campaignZoneMatch';
import {ACT_META, type ActId} from '../shared/campaignTracker';
import {rewardsAt} from '../shared/campaignGuide';
import {PERMANENT_BONUSES} from '../shared/poe2Reference';
import {iceNovaStages, type LevelingStage} from '../shared/iceNovaLeveling';
import {monkStages} from '../shared/monkLeveling';
import {
  actOfZone, defenceTarget, experience, poolTarget, resistTarget, routeStarter, RESIST_PENALTY,
  vendorChecks, vendorStatus, verdict, type CharacterStats, type Defence, type Verdict,
} from '../shared/characterHelp';
import {displayZone} from './actOneRoute';
import {broadcast, call, isTauri, read, subscribe, write, type Snapshot, type Step} from './native';
import './helperBands.css';

type Role = 'character' | 'leveling' | 'all';
type BandState = {role: Role | null; enabled: boolean; follow: boolean};

const STATS_KEY = 'character-stats';
const VENDOR_KEY = 'vendor-checks-done';
const BONUS_KEY = 'campaign-permanent-bonuses';
const STAGES: Record<string, LevelingStage[]> = {'ice-nova-stormweaver': iceNovaStages, 'glacial-cascade-monk': monkStages};
const ACT_NO: Record<ActId, number> = {act1: 1, act2: 2, act3: 3, act4: 4, interlude: 5, act56: 6, custom: 9};
/** PERMANENT_BONUSES label their act in Russian. */
const BONUS_ACT: Record<ActId, RegExp> = {act1: /^Акт 1/, act2: /^Акт 2/, act3: /^Акт 3/, act4: /^Акт 4/, interlude: /^Интерлюдия/, act56: /^$/, custom: /^$/};

function useBandData() {
  const [snap, setSnap] = useState<Snapshot>();
  const [level, setLevel] = useState<number | null>(null);
  const [areaLevel, setAreaLevel] = useState<number | null>(null);
  const [who, setWho] = useState<{name: string; class: string} | null>(null);
  const [stats, setStats] = useState<CharacterStats>({});
  const [route, setRoute] = useState<Step[]>([]);
  const [vendorDone, setVendorDone] = useState<string[]>([]);
  const [bonuses, setBonuses] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    const loadStatus = () => call<Snapshot>('status').then(s => {if (live) setSnap(s);}).catch(() => {});
    const loadLevel = () => Promise.all([
      read<number | null>('character-level', null), read<number | null>('area-level', null),
      read<{name: string; class: string} | null>('character-name', null),
    ]).then(([n, a, w]) => {if (!live) return; setLevel(n); setAreaLevel(a); setWho(w);}).catch(() => {});
    const loadSaved = () => Promise.all([
      read<CharacterStats>(STATS_KEY, {}), read<{steps: Step[]} | null>('route', null),
      read<string[]>(VENDOR_KEY, []), read<string[]>(BONUS_KEY, []),
    ]).then(([s, r, v, b]) => {if (!live) return; setStats(s); setRoute(r?.steps ?? []); setVendorDone(v); setBonuses(b);}).catch(() => {});
    const subs = [
      subscribe('changed', () => {void loadStatus(); void loadSaved();}),
      subscribe('character-level-changed', loadLevel),
      subscribe('character-stats-changed', loadSaved),
    ];
    void Promise.all(subs).then(() => Promise.all([loadStatus(), loadLevel(), loadSaved()]));
    return () => {live = false; subs.forEach(s => void s.then(stop => stop()));};
  }, []);
  // Browser preview only: ?zone= stands in for Client.txt.
  const previewZone = isTauri() ? null : new URLSearchParams(location.search).get('zone');
  if (previewZone && snap) snap.zone = previewZone;
  const steps = snap?.run.steps.length ? snap.run.steps : route;
  return {snap, level, areaLevel, who, stats, setStats, steps, vendorDone, setVendorDone, bonuses, setBonuses};
}

function Metric({label, value, target, suffix = '', icon}: {label: string; value?: number; target: number; suffix?: string; icon?: string}) {
  const state: Verdict = verdict(value, target);
  return <div className={'hb-metric hb-' + state} title={`Цель на этом этапе: ${target}${suffix}`}>
    <span className="hb-label">{icon && <i aria-hidden>{icon}</i>}{label}</span>
    <span className="hb-value">{value ?? '—'}{value !== undefined && suffix}<small>/ {target}{suffix}</small></span>
    <span className="hb-meter" aria-hidden><span style={{width: value === undefined ? 0 : `${Math.max(4, Math.min(100, target > 0 ? value / target * 100 : value >= 0 ? 100 : 30))}%`}}/></span>
  </div>;
}

const FIELDS: {key: 'fire' | 'cold' | 'lightning' | 'chaos' | 'life' | 'es' | 'armour' | 'evasion'; label: string}[] = [
  {key: 'fire', label: 'Огонь %'}, {key: 'cold', label: 'Холод %'}, {key: 'lightning', label: 'Молния %'}, {key: 'chaos', label: 'Хаос %'},
  {key: 'life', label: 'Life'}, {key: 'es', label: 'ES'}, {key: 'armour', label: 'Armour'}, {key: 'evasion', label: 'Evasion'},
];

function StatsEditor({stats, level, onDone}: {stats: CharacterStats; level: number | null; onDone: (next?: CharacterStats) => void}) {
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(FIELDS.map(f => [f.key, stats[f.key] === undefined ? '' : String(stats[f.key])])));
  function save(e: React.FormEvent) {
    e.preventDefault();
    const next: CharacterStats = {level: level ?? undefined, source: 'manual', at: Date.now()};
    for (const f of FIELDS) {
      const raw = draft[f.key].trim();
      if (raw !== '' && Number.isFinite(Number(raw))) next[f.key] = Math.round(Number(raw));
    }
    onDone(next);
  }
  return <form className="hb-editor" onSubmit={save} onKeyDown={e => {if (e.key === 'Escape') onDone();}}>
    <span className="hb-editor-hint">Цифры из окна персонажа <kbd>C</kbd> → Defences</span>
    {FIELDS.map((f, i) => <label key={f.key}>{f.label}
      <input autoFocus={i === 0} inputMode="numeric" value={draft[f.key]} onChange={e => setDraft({...draft, [f.key]: e.target.value.replace(/[^\d-]/g, '')})}/>
    </label>)}
    <button className="hb-primary">Сохранить</button>
    <button type="button" onClick={() => onDone()}>Отмена</button>
  </form>;
}

function CharacterRow({data}: {data: ReturnType<typeof useBandData>}) {
  const {snap, level, areaLevel, who, stats, steps} = data;
  const [editing, setEditing] = useState(false);
  const [scanNote, setScanNote] = useState('');
  async function scanSheet() {
    setScanNote('Читаю окно C…');
    try {
      const found = await call<boolean>('scan_character_sheet');
      setScanNote(found ? '' : 'Не нашёл статов: открой окно персонажа (C) и нажми ещё раз');
    } catch (e) {setScanNote(String(e));}
  }
  const zone = snap?.zone ?? '';
  const act = actOfZone(zone);
  const lvl = level ?? stats.level ?? 1;
  const starter = routeStarter(steps);
  const defence: Defence = starter?.defence ?? (stats.es && !stats.evasion && !stats.armour ? 'es' : (stats.armour ?? 0) > (stats.evasion ?? 0) ? 'armour' : 'evasion');
  const res = resistTarget(act);
  // The level the game generated the zone at beats the reference table.
  const area = areaLevel ?? (zone ? Object.entries(levels).find(([name]) => zoneMatches(name, zone))?.[1] : undefined);
  const xp = level && area ? experience(level, area) : null;
  const pool = (stats.life ?? 0) + (stats.es ?? 0);
  const hasPool = stats.life !== undefined || stats.es !== undefined;
  const stale = stats.level && level && level - stats.level >= 3;
  async function finish(next?: CharacterStats) {
    setEditing(false);
    if (next) {
      data.setStats(next);
      await write(STATS_KEY, next);
      await broadcast('character-stats-changed');
    }
    if (isTauri()) void call('return_to_game');
  }
  if (editing) return <div className="hb-row"><StatsEditor stats={stats} level={level} onDone={next => void finish(next)}/></div>;
  return <div className="hb-row">
    <div className="hb-who">
      <b>{level ? `Ур. ${level}` : 'Ур. —'}</b>
      <span>{who ? `${who.name}${who.class ? ` · ${who.class}` : ''}` : starter?.title ?? 'Персонаж'}</span>
      <small>{zone ? displayZone(zone) : 'Зона из Client.txt'}{area ? ` · зона ${area}` : ''}</small>
      {xp && <small className={xp.percent < 100 ? 'hb-warn' : ''}>Опыт {xp.percent}%{xp.percent < 100 ? (xp.delta > 0 ? ' · ты перекачан, иди дальше' : ' · отстаёшь, добери на паках') : ''}</small>}
    </div>
    <div className="hb-group" aria-label="Сопротивления">
      <Metric label="Огонь" icon="🔥" value={stats.fire} target={res.elemental} suffix="%"/>
      <Metric label="Холод" icon="❄" value={stats.cold} target={res.elemental} suffix="%"/>
      <Metric label="Молния" icon="⚡" value={stats.lightning} target={res.elemental} suffix="%"/>
      <Metric label="Хаос" icon="☠" value={stats.chaos} target={res.chaos} suffix="%"/>
    </div>
    <div className="hb-group" aria-label="Защита">
      <Metric label={stats.es ? 'Life + ES' : 'Life'} value={hasPool ? pool : undefined} target={poolTarget(lvl)}/>
      <Metric label={defence === 'es' ? 'Energy Shield' : defence === 'armour' ? 'Armour' : 'Evasion'}
        value={defence === 'es' ? stats.es : defence === 'armour' ? stats.armour : stats.evasion} target={defenceTarget(defence, lvl)}/>
    </div>
    <div className="hb-side">
      <span className="hb-buttons">
        {isTauri() && <button className="hb-primary" onClick={() => void scanSheet()} title="Откройте окно персонажа (C) в игре — статы считаются с экрана. Срабатывает и само при нажатии C.">Считать с C</button>}
        <button onClick={() => setEditing(true)}>{hasPool ? 'Вручную' : 'Ввести статы'}</button>
      </span>
      <small className={stale || scanNote ? 'hb-warn' : ''}>{scanNote || (stats.level
        ? `${stats.source === 'sheet' ? 'считано с C' : 'введено'} на ур. ${stats.level}${stale ? ' — открой C, чтобы обновить' : ''}`
        : 'открой C в игре — статы подтянутся сами')}</small>
      <small>{ACT_META[act].shortLabel}{RESIST_PENALTY[act] ? ` · штраф ${RESIST_PENALTY[act]}% уже в окне C` : ''}</small>
    </div>
  </div>;
}

function Card({kicker, tone, children}: {kicker: string; tone?: 'now'; children: React.ReactNode}) {
  return <section className={'hb-card' + (tone ? ' hb-card-' + tone : '')}><header>{kicker}</header>{children}</section>;
}

function LevelingRow({data}: {data: ReturnType<typeof useBandData>}) {
  const {snap, level, steps, vendorDone, bonuses} = data;
  const zone = snap?.zone ?? '';
  const act = actOfZone(zone);
  const lvl = level ?? 1;
  const starter = routeStarter(steps);
  const checks = vendorChecks(starter?.id);
  const {now, next} = vendorStatus(checks, lvl, act, vendorDone);
  const stages = starter ? STAGES[starter.id] : undefined;
  const stage = stages && ([...stages].reverse().find(s => ACT_NO[s.act as ActId] <= ACT_NO[act]) ?? stages[0]);
  const actBonuses = PERMANENT_BONUSES.filter(b => BONUS_ACT[act].test(b.act) && b.category !== 'rune_well');
  const missing = actBonuses.filter(b => !bonuses.includes(b.id));
  const here = zone ? rewardsAt(zone).filter(r => r.pick === 'core') : [];
  async function tickVendor(id: string) {
    const list = [...vendorDone, id];
    data.setVendorDone(list);
    await write(VENDOR_KEY, list);
    await broadcast('character-stats-changed');
  }
  async function tickBonus(id: string) {
    const list = bonuses.includes(id) ? bonuses.filter(b => b !== id) : [...bonuses, id];
    data.setBonuses(list);
    await write(BONUS_KEY, list);
    await broadcast('character-stats-changed');
  }
  return <div className="hb-cards">
    <Card kicker={now ? 'Вендор · сейчас' : 'Вендор'} tone={now ? 'now' : undefined}>
      {now ? <>
        <h3>{now.title}</h3><p>{now.detail}</p>
        <button onClick={() => void tickVendor(now.id)}>✓ Проверил</button>
      </> : next ? <><h3>С ур. {next.level}: {next.title}</h3><p>{next.detail}</p></> : <p>Все проверки для этого этапа пройдены.</p>}
    </Card>
    <Card kicker={stage ? `Билд · ${stage.title}` : 'Билд'}>
      {stage ? <><h3>{starter?.title}</h3><p>{stage.summary}</p></> : <p>Примени стартер на вкладке «Кампания» — здесь появится план по акту.</p>}
    </Card>
    <Card kicker={`Награды · ${ACT_META[act].shortLabel}${actBonuses.length ? ` · собрано ${actBonuses.length - missing.length}/${actBonuses.length}` : ''}`}>
      {missing.length ? <ul>{missing.slice(0, 3).map(b => <li key={b.id}>
        <button onClick={() => void tickBonus(b.id)} title="Отметить как полученную">
          <span>{b.reward}</span><small>{b.bossOrNpc} · {b.zone}</small>
        </button></li>)}</ul>
        : <p className={actBonuses.length ? 'hb-good-text' : ''}>{actBonuses.length ? 'Все постоянные награды акта собраны.' : 'В этой части нет постоянных наград.'}</p>}
      {missing.length > 3 && <small>ещё {missing.length - 3} — в «Справочниках»</small>}
    </Card>
    <Card kicker={zone ? `Здесь · ${displayZone(zone)}` : 'Здесь'}>
      {here.length ? <ul className="hb-plain">{here.slice(0, 3).map((r, i) => <li key={i}><b>{r.reward}</b> — {r.task}</li>)}</ul>
        : <p>{zone ? 'В этой зоне нет обязательных наград — проходи дальше.' : 'Жду вход в зону из Client.txt.'}</p>}
    </Card>
  </div>;
}

/** Settings: helper bars on/off and hiding in-game panels together with the game. */
export function BandSettings() {
  const [state, setState] = useState<BandState>();
  const [error, setError] = useState('');
  const [sheetOcr, setSheetOcr] = useState(true);
  useEffect(() => {
    if (!isTauri()) return;
    let live = true;
    void read<string | number | null>('sheet-ocr', null).then(v => {if (live) setSheetOcr(String(v) !== '0');}).catch(() => {});
    const load = () => call<BandState>('band_state').then(s => {if (live) setState(s);}).catch(e => setError(String(e)));
    const sub = subscribe('bands-changed', load);
    void sub.then(load);
    return () => {live = false; void sub.then(stop => stop());};
  }, []);
  if (!isTauri()) return null;
  const guard = (f: () => Promise<unknown>) => {setError(''); void f().catch(e => setError(String(e)));};
  return <fieldset className="band-settings">
    <legend>Поверх игры</legend>
    <label><input type="checkbox" checked={state?.follow ?? true}
      onChange={e => {const follow = e.target.checked; guard(() => call('set_panels_follow_game', {enabled: follow}));}}/>
      Скрывать HUD, мини-гид и полосы, когда игра свёрнута или не в фокусе (Alt+Tab)</label>
    <label><input type="checkbox" checked={state?.enabled ?? true}
      onChange={e => {const enabled = e.target.checked; guard(() => call('set_help_bars', {enabled}));}}/>
      Инфо-полосы в свободном месте широкого режима: <kbd>F2</kbd> — окно по центру, <kbd>Ctrl</kbd>+<kbd>F2</kbd> — окно сверху</label>
    <label><input type="checkbox" checked={sheetOcr}
      onChange={e => {const enabled = e.target.checked; setSheetOcr(enabled); guard(() => call('set_sheet_ocr', {enabled}));}}/>
      Считывать резисты, Life/ES и защиту с экрана, когда в игре открыто окно персонажа (<kbd>C</kbd>)</label>
    {error && <small role="alert">{error}</small>}
  </fieldset>;
}

/** One helper bar. Rust places it in the free strip above or below the narrow game window. */
export function HelperBand({position}: {position: 'top' | 'bottom'}) {
  const data = useBandData();
  const preview = new URLSearchParams(location.search).get('role') as Role | null;
  const [role, setRole] = useState<Role | null>(preview ?? (isTauri() ? null : position === 'top' ? 'character' : 'leveling'));
  useEffect(() => {
    if (!isTauri() || preview) return;
    let live = true;
    const load = () => call<BandState>('band_state').then(s => {if (live) setRole(s.role);}).catch(() => {});
    const sub = subscribe('bands-changed', load);
    void sub.then(load);
    return () => {live = false; void sub.then(stop => stop());};
  }, []);
  if (!role) return null;
  return <div role="complementary" className={`helper-band hb-${position} hb-role-${role}`} aria-label="Инфо-полоса Exile Desk">
    <div className="hb-inner">
      {role !== 'leveling' && <CharacterRow data={data}/>}
      {role !== 'character' && <LevelingRow data={data}/>}
    </div>
  </div>;
}
