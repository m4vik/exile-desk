import React, {useState} from 'react';
import {call} from './native';

const actions = {
  dashboard: 'Игровой оверлей · быстрый выбор',
  split: 'Отметить сплит',
  toggle: 'Показать или скрыть HUD',
  edit: 'Переместить или закрепить HUD',
  price: 'Проверить скопированный предмет',
  'regex-menu': 'Меню regex',
  'regex-quick': 'Вставить выбранный regex',
  'regex-category-1': 'Меню категории 1',
  'regex-category-2': 'Меню категории 2',
  'regex-category-3': 'Меню категории 3',
};
type HotkeyCommand = keyof typeof actions;
export type Bindings = Partial<Record<HotkeyCommand | 'widescreen', {key: string; error: string | null}>>;
export const shortcutLabel = (key: string) => key.replace(/Control/gi, 'Ctrl').replace(/Space/gi, 'Пробел');

export function HotkeySettings({bindings, onChange, regex = false}: {bindings: Bindings; onChange: (bindings: Bindings) => void; regex?: boolean}) {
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
      {!regex && <h2>Горячие клавиши</h2>}
      {!regex && bindings.widescreen && <p>
        <kbd>F2</kbd> переключает широкое окно PoE. В широком режиме <kbd>Ctrl</kbd> + <kbd>↑ / ↓</kbd> двигает окно,
        а <kbd>Shift</kbd> + <kbd>↑ / ↓</kbd> сдвигает его на один пиксель.
        {bindings.widescreen.error && <small role="alert"> Не удалось включить Widescreen. {bindings.widescreen.error}</small>}
      </p>}
      {Object.entries(actions).filter(([id]) => id.startsWith('regex-') === regex).map(([id, title]) => {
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
            <button type="button" disabled={busy || !binding || (command.startsWith('regex-category-') && !binding.key)}
              onClick={() => void update(command, '')}>
              {command.startsWith('regex-category-') ? 'Снять' : 'По умолчанию'}
            </button>
            {binding?.error && <small>Не удалось зарегистрировать сочетание.</small>}
          </form>
        );
      })}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
