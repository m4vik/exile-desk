use crate::{err, get, put, Shared};
use serde::Deserialize;
use std::{collections::BTreeMap, sync::RwLock};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Modifiers, Shortcut};

const KEY: &str = "regex-library-v1";
#[cfg(windows)]
static SCOPED_KEYS: RwLock<Vec<u32>> = RwLock::new(Vec::new());

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Library {
    quick_id: String,
    quick_key: Option<String>,
    #[serde(default)]
    favorite_keys: BTreeMap<String, String>,
    #[serde(default)]
    category_keys: BTreeMap<String, String>,
    entries: Vec<Entry>,
}
#[derive(Deserialize)]
struct Entry {
    id: String,
    query: String,
}

pub fn shortcut_code(shortcut: Shortcut) -> Option<u32> {
    let key = shortcut.key.to_string();
    let code = match key.as_bytes() {
        [b'K', b'e', b'y', letter @ b'A'..=b'Z'] => u32::from(*letter),
        [b'D', b'i', b'g', b'i', b't', digit @ b'0'..=b'9'] => u32::from(*digit),
        b"Space" => 32,
        [b'F', ..] => {
            111 + key[1..]
                .parse::<u32>()
                .ok()
                .filter(|n| (1..=24).contains(n))?
        }
        _ => return None,
    };
    let single_key = (48..=57).contains(&code) || ((112..=135).contains(&code) && code != 113);
    if shortcut.mods.intersects(Modifiers::SUPER)
        || (shortcut.mods.is_empty() && !single_key)
    {
        return None;
    }
    Some(
        code | ((shortcut.mods.contains(Modifiers::CONTROL) as u32) << 16)
            | ((shortcut.mods.contains(Modifiers::ALT) as u32) << 17)
            | ((shortcut.mods.contains(Modifiers::SHIFT) as u32) << 18),
    )
}

#[cfg(test)]
#[test]
fn scoped_shortcuts_match_windows_keys_and_preserve_unmodified_game_letters() {
    let code = |key: &str| shortcut_code(key.parse().unwrap());
    assert_eq!(code("3"), Some(0x33));
    assert_eq!(code("Alt+Control+J"), Some(0x3004a));
    assert_eq!(code("Shift+F9"), Some(0x40078));
    assert_eq!(code("Shift+Space"), Some(0x40020));
    assert_eq!(code("F9"), Some(0x78));
    assert_eq!(code("F2"), None);
    assert_eq!(code("K"), None);
}

fn configured_keys(lib: &Library) -> impl Iterator<Item = &String> {
    let main = lib.quick_key.iter().filter(|key| !key.is_empty());
    main.chain(lib.favorite_keys.values())
        .chain(lib.category_keys.values())
}

pub fn has_shortcut(code: u32) -> bool {
    #[cfg(windows)]
    return SCOPED_KEYS
        .try_read()
        .is_ok_and(|keys| keys.contains(&code));
    #[cfg(not(windows))]
    {
        let _ = code;
        false
    }
}

pub fn conflicts_with_scoped(shortcut: Shortcut) -> bool {
    shortcut_code(shortcut).is_some_and(has_shortcut)
}

fn refresh_shortcuts(lib: &Library) {
    #[cfg(windows)]
    if let Ok(mut keys) = SCOPED_KEYS.write() {
        let main = lib
            .quick_key
            .iter()
            .filter(|_| lib.entries.iter().any(|entry| entry.id == lib.quick_id));
        *keys = main
            .chain(
                lib.favorite_keys
                    .iter()
                    .filter(|(id, _)| lib.entries.iter().any(|entry| entry.id == **id))
                    .map(|(_, key)| key),
            )
            .chain(lib.category_keys.values())
            .filter_map(|key| key.parse().ok().and_then(shortcut_code))
            .collect();
    }
}

pub fn init(db: &rusqlite::Connection) -> Result<(), String> {
    if let Some(lib) = get(db, KEY)?.and_then(|raw| serde_json::from_str::<Library>(&raw).ok()) {
        refresh_shortcuts(&lib);
    }
    Ok(())
}

#[tauri::command]
pub fn compare_set_regex_library(
    state: State<Shared>,
    app: AppHandle,
    expected: Option<String>,
    value: String,
) -> Result<bool, String> {
    let library: Library = serde_json::from_str(&value).map_err(err)?;
    let mut keys = std::collections::BTreeSet::new();
    for key in configured_keys(&library) {
        let shortcut: Shortcut = key
            .parse()
            .map_err(|_| "Неподдерживаемое сочетание regex.")?;
        let code = shortcut_code(shortcut).ok_or("Неподдерживаемое сочетание regex.")?;
        if !keys.insert(code) || app.global_shortcut().is_registered(shortcut) {
            return Err(format!("Сочетание {key} уже назначено другому действию."));
        }
    }
    let mut engine = state.lock().map_err(err)?;
    let tx = engine.db.transaction().map_err(err)?;
    if get(&tx, KEY)? != expected {
        return Ok(false);
    }
    put(&tx, KEY, &value)?;
    tx.commit().map_err(err)?;
    refresh_shortcuts(&library);
    Ok(true)
}

fn read_library(app: &AppHandle) -> Result<Library, String> {
    let state = app.state::<Shared>();
    let engine = state.lock().map_err(err)?;
    let missing = "Выбери regex для быстрого хоткея в настройках.";
    let raw = get(&engine.db, KEY)?.ok_or(missing)?;
    serde_json::from_str(&raw).map_err(err)
}

fn query_for<'a>(library: &'a Library, id: &str) -> Result<&'a str, String> {
    library
        .entries
        .iter()
        .find(|entry| {
            entry.id == id
                && !entry.query.trim().is_empty()
                && !entry.query.contains(['\n', '\r', '\0'])
        })
        .map(|entry| entry.query.as_str())
        .ok_or_else(|| "Выбери regex для быстрого хоткея.".into())
}

pub fn quick(app: &AppHandle) {
    #[cfg(windows)]
    let target =
        unsafe { windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow() } as isize;
    #[cfg(not(windows))]
    let target = 0;
    quick_at(app, target);
}

pub fn quick_at(app: &AppHandle, target: isize) {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let result = read_library(&app)
            .and_then(|library| paste(&app, target, query_for(&library, &library.quick_id)?));
        if let Err(message) = result {
            let _ = app.emit("regex-hotkey-error", message);
        }
    });
}

#[cfg(windows)]
pub fn run_scoped(app: &AppHandle, target: isize, code: u32) {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let result = (|| {
            let matches = |key: &str| key.parse().ok().and_then(shortcut_code) == Some(code);
            let library = read_library(&app)?;
            if library.quick_key.as_deref().is_some_and(matches) {
                return paste(&app, target, query_for(&library, &library.quick_id)?);
            }
            if let Some((id, _)) = library.favorite_keys.iter().find(|(_, key)| matches(key)) {
                return paste(&app, target, query_for(&library, id)?);
            }
            if let Some((category, _)) = library.category_keys.iter().find(|(_, key)| matches(key))
            {
                let handle = app.clone();
                let mode = format!("regex-custom:{category}");
                return app
                    .run_on_main_thread(move || {
                        if unsafe {
                            windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow()
                        } as isize
                            == target
                        {
                            let _ = crate::overlay::open_overlay(handle, mode);
                        }
                    })
                    .map_err(err);
            }
            Ok(())
        })();
        if let Err(message) = result {
            let _ = app.emit("regex-hotkey-error", message);
        }
    });
}
#[tauri::command]
pub fn paste_overlay_regex(window: tauri::WebviewWindow, query: String) -> Result<(), String> {
    if window.label() != "overlay" || !window.is_focused().map_err(err)? {
        return Err("Открой мини-окно regex поверх игры.".into());
    }
    if query.trim().is_empty() || query.len() > 4096 || query.contains(['\n', '\r', '\0']) {
        return Err("Для поиска в игре нужна одна непустая строка.".into());
    }
    let sequence = write_clipboard(window.app_handle(), &query)?;
    let target = crate::overlay::hide_overlay(&window)?;
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(message) = paste_from_clipboard(target, sequence) {
            let _ = app.emit("regex-hotkey-error", message);
        }
    });
    Ok(())
}

fn paste(app: &AppHandle, target: isize, query: &str) -> Result<(), String> {
    paste_from_clipboard(target, write_clipboard(app, query)?)
}

#[cfg(windows)]
fn write_clipboard(app: &AppHandle, query: &str) -> Result<u32, String> {
    use std::mem::size_of;
    use windows_sys::Win32::{
        Foundation::GlobalFree,
        System::{
            DataExchange::{
                CloseClipboard, EmptyClipboard, GetClipboardSequenceNumber, OpenClipboard,
                SetClipboardData,
            },
            Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE},
        },
    };

    let owner = app
        .get_webview_window("main")
        .ok_or("Окно Exile Desk недоступно.")?
        .hwnd()
        .map_err(err)?;
    let utf16: Vec<u16> = query.encode_utf16().chain([0]).collect();
    unsafe {
        if OpenClipboard(owner.0 as _) == 0 {
            return Err("Буфер обмена занят, попробуй ещё раз.".into());
        }
        let result = (|| {
            let memory = GlobalAlloc(GMEM_MOVEABLE, utf16.len() * size_of::<u16>());
            if memory.is_null() {
                return Err("Не удалось выделить память для буфера обмена.");
            }
            let buffer = GlobalLock(memory).cast::<u16>();
            if buffer.is_null() {
                GlobalFree(memory);
                return Err("Не удалось записать regex в буфер обмена.");
            }
            std::ptr::copy_nonoverlapping(utf16.as_ptr(), buffer, utf16.len());
            GlobalUnlock(memory);
            if EmptyClipboard() == 0 || SetClipboardData(13, memory).is_null() {
                GlobalFree(memory);
                return Err("Не удалось записать regex в буфер обмена.");
            }
            Ok(GetClipboardSequenceNumber())
        })();
        CloseClipboard();
        result.map_err(str::to_owned)
    }
}

#[cfg(windows)]
fn paste_from_clipboard(target: isize, sequence: u32) -> Result<(), String> {
    use std::{
        mem::{size_of, zeroed},
        thread,
        time::Duration,
    };
    use windows_sys::Win32::{
        Foundation::CloseHandle,
        System::{
            DataExchange::GetClipboardSequenceNumber,
            Threading::{
                OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
            },
        },
        UI::{
            Input::KeyboardAndMouse::{
                GetAsyncKeyState, SendInput, INPUT, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP,
                VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT,
            },
            WindowsAndMessaging::{GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId},
        },
    };
    unsafe {
        const NO_FOCUS: &str = "Игра не получила фокус, regex остался в буфере: вставь его через Ctrl+V.";
        if target == 0 {
            return Err(NO_FOCUS.into());
        }
        // The game handles the activation asynchronously: wait for it, retry once, then let it settle,
        // otherwise the first keystrokes are dropped.
        let mut focused = false;
        for attempt in 0..50 {
            if GetForegroundWindow() as isize == target {
                focused = true;
                break;
            }
            if attempt == 20 {
                crate::overlay::restore_focus(target);
            }
            thread::sleep(Duration::from_millis(10));
        }
        if !focused {
            return Err(NO_FOCUS.into());
        }
        thread::sleep(Duration::from_millis(80));
        let mut pid = 0;
        GetWindowThreadProcessId(target as _, &mut pid);
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return Err("Вставка отменена: активное окно не PoE 2 или клавиши ещё зажаты. Regex в буфере, вставь через Ctrl+V.".into());
        }
        let mut path = [0u16; 1024];
        let mut length = path.len() as u32;
        let found = QueryFullProcessImageNameW(process, 0, path.as_mut_ptr(), &mut length);
        CloseHandle(process);
        if found == 0 {
            return Err("Вставка отменена: активное окно не PoE 2 или клавиши ещё зажаты. Regex в буфере, вставь через Ctrl+V.".into());
        }
        let path = String::from_utf16_lossy(&path[..length as usize]).to_ascii_lowercase();
        let executable = path.rsplit('\\').next().unwrap_or_default();
        let mut title = [0u16; 128];
        let length = GetWindowTextW(target as _, title.as_mut_ptr(), title.len() as i32).max(0);
        let title = String::from_utf16_lossy(&title[..length as usize]);
        if !executable.starts_with("pathofexile")
            || !(title.starts_with("Path of Exile 2")
                || executable.starts_with("pathofexile2")
                || path.contains("\\path of exile 2\\"))
        {
            return Err("Вставка отменена: активное окно не PoE 2 или клавиши ещё зажаты. Regex в буфере, вставь через Ctrl+V.".into());
        }
        let modifiers = [VK_CONTROL, VK_SHIFT, VK_MENU, VK_LWIN, VK_RWIN];
        let held = || {
            modifiers
                .iter()
                .any(|key| GetAsyncKeyState(i32::from(*key)) < 0)
        };
        for _ in 0..30 {
            if !held() {
                break;
            }
            if GetForegroundWindow() as isize != target {
                return Err("Вставка отменена: активное окно не PoE 2 или клавиши ещё зажаты. Regex в буфере, вставь через Ctrl+V.".into());
            }
            thread::sleep(Duration::from_millis(10));
        }
        if held()
            || GetForegroundWindow() as isize != target
            || GetClipboardSequenceNumber() != sequence
        {
            return Err("Вставка отменена: активное окно не PoE 2 или клавиши ещё зажаты. Regex в буфере, вставь через Ctrl+V.".into());
        }
        let input = |key, flags| {
            let mut value: INPUT = zeroed();
            value.r#type = INPUT_KEYBOARD;
            value.Anonymous.ki = KEYBDINPUT {
                wVk: key,
                dwFlags: flags,
                ..zeroed()
            };
            value
        };
        for key in [0x46, 0x41, 0x56] { // Ctrl+F, Ctrl+A, Ctrl+V
            if GetForegroundWindow() as isize != target || held() || GetClipboardSequenceNumber() != sequence {
                return Err("Вставка прервана: изменился фокус, буфер или состояние клавиатуры.".into());
            }
            let keys = [input(VK_CONTROL, 0), input(key, 0), input(key, KEYEVENTF_KEYUP), input(VK_CONTROL, KEYEVENTF_KEYUP)];
            if SendInput(keys.len() as u32, keys.as_ptr(), size_of::<INPUT>() as i32) != keys.len() as u32 {
                return Err("Regex скопирован. Вставь его в поле поиска через Ctrl+V.".into());
            }
            if key != 0x56 { thread::sleep(Duration::from_millis(60)); }
        }
    }
    Ok(())
}

#[cfg(not(windows))]
fn write_clipboard(_: &AppHandle, _: &str) -> Result<u32, String> {
    Err("Глобальная вставка доступна в Windows.".into())
}

#[cfg(not(windows))]
fn paste_from_clipboard(_: isize, _: u32) -> Result<(), String> {
    Err("Глобальная вставка доступна в Windows.".into())
}
