import React, {useState} from 'react';
import {applyCampaignStarter, campaignStarters} from '../shared/campaignStarters';
import type {Step} from './native';

export function CampaignPrep() {
  return <section>
    <details>
      <summary>Подготовка к забегу</summary>
      <h3>До старта</h3>
      <ul>
        <li>Проверь Quick Assign для атрибутов и назначение оружия на нужный набор.</li>
        <li>Проверь настройки вырезания и установки камней. Примени фильтр для прокачки и подготовь вкладку сундука.</li>
        <li>Сверь покупки по билду. В одном визите в город сдавай задания, проверяй обувь на скорость и меняй оружие, когда нужна новая база.</li>
      </ul>
      <h3>На маршруте</h3>
      <ul>
        <li>Если уровень просел, добирай опыт на синих паках по пути.</li>
        <li>После цели в тупике сравни путь назад с возвратом к ближайшему чекпоинту.</li>
        <li>Запланируй Trial of Chaos на конец кампании, если вторая награда восхождения не нужна для прокачки.</li>
      </ul>
    </details>
  </section>;
}

export function StarterHints({steps, onApply, editing}: {
  steps: Step[];
  onApply: (steps: Step[]) => Promise<void>;
  editing: boolean;
}) {
  const [selected, setSelected] = useState(campaignStarters[0].id);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const starter = campaignStarters.find(entry => entry.id === selected)!;
  const preview = applyCampaignStarter(steps, starter);

  async function change(keep: boolean) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await onApply(keep ? preview.steps : applyCampaignStarter(steps).steps);
      setMessage((keep ? `Подсказки добавлены на ${preview.placed} этапах.` : 'Подсказки стартера убраны.') +
        (editing ? ' Сохрани маршрут в редакторе.' : ''));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return <section>
    <details>
      <summary>Стартовые билды · тренировка 0.5.5</summary>
      <p>Подсказки появятся в оверлее перед указанными переходами. Они добавляются к маршруту и могут использоваться вместе с PoB2.</p>
      <label>
        Стартовый билд
        <select value={selected} disabled={busy} onChange={event => {
          setSelected(event.target.value);
          setMessage('');
          setError('');
        }}>
          {campaignStarters.map(entry => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
        </select>
      </label>
      <p>Совпало этапов в этом маршруте: {preview.placed} из {starter.checkpoints.length}.</p>
      <div className="actions">
        <button type="button" className="primary" disabled={busy || !preview.placed} onClick={() => void change(true)}>Добавить подсказки стартера</button>
        <button type="button" disabled={busy} onClick={() => void change(false)}>Убрать подсказки стартера</button>
        <a className="link-btn" href={starter.url} target="_blank" rel="noopener noreferrer">Гайд {starter.author} ↗</a>
      </div>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </details>
  </section>;
}
