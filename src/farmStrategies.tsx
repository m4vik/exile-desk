import {useState} from 'react';
import strategies from './farmStrategies.json';

export function FarmStrategies() {
  const [selected, setSelected] = useState(0);
  const strategy = strategies[selected];
  return <section><div className="sectionhead"><h2>Фарм-стратегии</h2><small>MultiTool · Wex · архив гайдов</small></div>
    <div className="catalog-grid">{strategies.map((row,index) =>
      <button key={row.name} aria-pressed={index === selected} onClick={() => setSelected(index)}>
        <strong>{row.name}</strong>{row.investment && <small>Вложения · {row.investment}</small>}
      </button>)}</div>
    <article key={strategy.name}><h2>{strategy.name}</h2>
      <div className="actions">{strategy.atlas && <a target="_blank" rel="noreferrer" href={strategy.atlas}>Открыть атлас ↗</a>}
        {strategy.video && <a target="_blank" rel="noreferrer" href={strategy.video}>Смотреть видео ↗</a>}</div>
      <details><summary>Показать порядок фарма</summary><small>Доход и затраты приведены по условиям исходного гайда.</small>
        {strategy.sections.map((part,i) => <section key={i}><h3>{part.title}</h3><div style={{whiteSpace:'pre-line'}}>{part.content}</div></section>)}
      </details></article>
  </section>;
}
