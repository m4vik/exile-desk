import React, {useState} from 'react';
import {displayZone} from './actOneRoute';
import {HudPresets} from './hudPresets';
import {HudStepHint} from './hudStepHint';
import {clock, type Run, type Step} from './native';

export function FloatingHudPreview({
  elapsed,
  deltaText,
  current,
  run,
  zone,
  edit,
  onSplit,
  onToggleEdit,
  onClose,
  onSimulateZone,
}: {
  elapsed: number;
  deltaText: string;
  current?: Step;
  run?: Run;
  zone: string;
  edit: boolean;
  onSplit: () => void;
  onToggleEdit: () => void;
  onClose: () => void;
  onSimulateZone: (zone: string) => void;
}) {
  const [pos, setPos] = useState({x: 24, y: 24});
  const [dragging, setDragging] = useState<{startX: number; startY: number; origX: number; origY: number} | null>(null);

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('button,select,input,label,.hud-presets')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging({startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y});
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    setPos({
      x: Math.max(8, dragging.origX - (e.clientX - dragging.startX)),
      y: Math.max(8, dragging.origY - (e.clientY - dragging.startY)),
    });
  }

  function onPointerUp() {
    setDragging(null);
  }

  return (
    <div
      className="hud hud-floating"
      style={{right: pos.x, bottom: pos.y}}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      role="region"
      aria-label="Игровой HUD Exile Desk"
    >
      <div className="hudtop">
        <b>EXILE DESK HUD</b>
        <span>{edit ? 'Режим настройки' : displayZone(zone) || 'Оверлей'}</span>
      </div>
      <div className="hudtime">
        {clock(elapsed)} <small>{deltaText}</small>
      </div>
      <strong>{current?.name || (run?.finished ? 'Финиш' : 'Ожидание старта')}</strong>
      <HudStepHint hint={current?.hint} />
      <div className="hud-controls">
        {run?.running && (
          <button type="button" className="primary" onClick={onSplit}>
            Сплит
          </button>
        )}
        {run?.running && current?.zone && (
          <button type="button" onClick={() => onSimulateZone(current.zone)}>
            Тест зоны → {current.zone}
          </button>
        )}
        <button type="button" onClick={onToggleEdit}>
          {edit ? 'Закрепить' : 'Пресеты'}
        </button>
        <button type="button" aria-label="Скрыть HUD" onClick={onClose}>
          ×
        </button>
      </div>
      {edit && <HudPresets onLock={onToggleEdit} />}
    </div>
  );
}
