import {useEffect, useRef, type CSSProperties} from 'react';

type Tool = {id: string; icon: string};

export function QuickWheel({tools, open, onClose}: {
  tools: readonly Tool[];
  open: (page: string) => void;
  onClose: () => void;
}) {
  const all = useRef<HTMLButtonElement>(null);
  useEffect(() => all.current?.focus(), []);

  return <div className="quick-wheel" aria-label="Быстрый выбор инструмента">
    <button className="quick-close" onClick={onClose} aria-label="Закрыть оверлей">×</button>
    <div className="wheel-ring" />
    {tools.map((tool, i) => {
      const angle = (i * 2 * Math.PI) / tools.length - Math.PI / 2;
      const position = {
        '--wheel-x': `${50 + Math.cos(angle) * 34}%`,
        '--wheel-y': `${50 + Math.sin(angle) * 39}%`,
      } as CSSProperties;
      return <button key={tool.id} className="wheel-tool" style={position} onClick={() => open(tool.id)}>
        <img src={`/icons/${tool.icon}.png`} alt="" />
        <span>{tool.id}</span>
      </button>;
    })}
    <button ref={all} className="wheel-all" onClick={() => open('Инструменты')}>
      <span aria-hidden="true">▦</span>
      Все разделы
    </button>
  </div>;
}
