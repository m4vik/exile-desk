import React, {useEffect, useState} from 'react';
import {estimateSwapImpact} from '../shared/pobBuild';
import {read, write} from './native';
import {readPobGear, SAMPLE_POB_DEMO_XML, type PobGear} from './pob';
import {ItemComparison} from './itemComparison';
import {PobStats} from './pobStats';

const fmt = (n: number) => n.toLocaleString('ru', {maximumFractionDigits: 2});

export function PobGearPanel({candidate}: {candidate: string}) {
  const [input, setInput] = useState('');
  const [gear, setGear] = useState<PobGear | null>(null);
  const [setId, setSetId] = useState('');
  const [slotName, setSlotName] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function show(data: PobGear | null) {
    setGear(data);
    setSetId(data?.active ?? '');
    setSlotName('');
  }

  useEffect(() => {
    let live = true;
    void read<PobGear | null>('pob-gear', null).then(
      data => {
        if (live) {
          show(data);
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

  async function load(rawText: string) {
    setBusy(true);
    setError('');
    try {
      const data = await readPobGear(rawText);
      await write('pob-gear', data);
      show(data);
      setInput('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const set = gear?.sets.find(s => s.id === setId) ?? gear?.sets[0];
  const slot = set?.slots.find(s => s.name === slotName) ?? set?.slots[0];
  const impact = slot && candidate.trim() ? estimateSwapImpact(slot.text, candidate, gear?.stats) : null;

  return (
    <>
      <section>
        <h2>Экипировка из PoB2</h2>
        <label>
          Код экспорта или XML
          <textarea rows={3} value={input} onChange={e => setInput(e.target.value)} />
        </label>
        <div className="actions">
          <button className="primary" disabled={!ready || busy || !input.trim()} onClick={() => void load(input)}>
            Импортировать экипировку
          </button>
          <button type="button" disabled={!ready || busy} onClick={() => void load(SAMPLE_POB_DEMO_XML)}>
            Загрузить пример PoB2
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {gear && set && slot && (
          <>
            <p>{gear.title}</p>
            <div className="fields">
              <label>
                Набор экипировки
                <select
                  value={set.id}
                  onChange={e => {
                    setSetId(e.target.value);
                    setSlotName('');
                  }}
                >
                  {gear.sets.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Слот PoB2
                <select value={slot.name} onChange={e => setSlotName(e.target.value)}>
                  {set.slots.map(s => (
                    <option key={s.name}>{s.name}</option>
                  ))}
                </select>
              </label>
            </div>
            <details>
              <summary>Текст предмета из PoB2</summary>
              <pre>{slot.text}</pre>
            </details>
            {!candidate.trim() && (
              <p>Вставь найденный предмет в поле выше, чтобы сравнить его с этим слотом и оценить вклад в билд.</p>
            )}
          </>
        )}
      </section>

      {impact && (
        <section>
          <h2>Влияние замены на билд ({slot!.name})</h2>
          <p>{impact.summary}</p>
          {impact.metrics.length > 0 && (
            <table className="item-differences">
              <thead>
                <tr>
                  <th>Показатель</th>
                  <th>Было</th>
                  <th>Станет</th>
                  <th>Разница</th>
                  <th>Тип расчёта</th>
                </tr>
              </thead>
              <tbody>
                {impact.metrics.map(m => (
                  <tr key={m.id}>
                    <td>{m.label}</td>
                    <td>
                      {fmt(m.before)}
                      {m.unit ? ' ' + m.unit : ''}
                    </td>
                    <td>
                      {fmt(m.after)}
                      {m.unit ? ' ' + m.unit : ''}
                    </td>
                    <td className={m.delta > 0 ? 'delta-pos' : m.delta < 0 ? 'delta-neg' : ''}>
                      {m.delta > 0 ? '+' : ''}
                      {fmt(m.delta)}
                      {m.unit ? ' ' + m.unit : ''}
                    </td>
                    <td>{m.kind === 'exact' ? 'Прямой вклад' : 'Оценка'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {slot && candidate.trim() && (
        <ItemComparison baseline={slot.text} candidate={candidate} title={'Сравнение со слотом ' + slot.name} />
      )}
      <PobStats />
    </>
  );
}
