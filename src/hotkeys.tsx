import React, {useState} from 'react';
import {call} from './native';

const actions = {
  dashboard: 'Игровой оверлей · быстрый выбор',
  split: 'Отметить сплит',
  toggle: 'Показать или скрыть HUD',
  edit: 'Переместить или закрепить HUD',
  price: 'Проверить скопированный предмет',
};
export type Bindings = Partial<Record<keyof typeof actions, {key: string; error: string | null}>>;
export const shortcutLabel = (key: string) => key.replace(/Control/gi, 'Ctrl').replace(/Space/gi, 'Пробел');

export function HotkeySettings({bindings, onChange}: {bindings: Bindings; onChange: (bindings: Bindings) => void}) {
  const [draft, setDraft] = useState<Partial<Record<keyof typeof actions, string>>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function update(command: keyof typeof actions, key: string) {
    setBusy(true);
    setMessage('');
    try {
      await call('set_hotkey', {command, key});
      onChange(await call<Bindings>('hotkey_settings'));
      setDraft(previous => ({...previous, [command]: undefined}));
      setMessage('Сочетание сохранено.');
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h2>Горячие клавиши и схема назначений</h2>
      <p>
        Соответствие правилам GGG: каждое сочетание управляет только окном Exile Desk (оверлеем или таймером) и не
        выполняет серийных игровых действий. Для любых игровых операций соблюдается принцип «1 ручное нажатие = 1 действие».
      </p>
      {Object.entries(actions).map(([id, title]) => {
        const command = id as keyof typeof actions;
        const binding = bindings[command];
        const value = draft[command] ?? binding?.key ?? '';
        return (
          <form
            key={command}
            className="actions"
            onSubmit={e => {
              e.preventDefault();
              void update(command, value);
            }}
          >
            <label>
              {title}
              <input
                value={value}
                placeholder="Control+Shift+F9"
                onChange={e => setDraft({...draft, [command]: e.target.value})}
              />
            </label>
            <button disabled={busy || !binding || !value.trim()}>Применить</button>
            <button type="button" disabled={busy || !binding} onClick={() => void update(command, '')}>
              По умолчанию
            </button>
            {binding?.error && <small>Не удалось зарегистрировать сочетание.</small>}
          </form>
        );
      })}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
