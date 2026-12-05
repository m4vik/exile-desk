//! Helper bars in the free space around the narrow game window (F2 / Ctrl+F2), and
//! hiding every in-game panel while another app is in front of the game.
use crate::{err, get, put, Shared};
use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

/// Monitor and game rectangles in physical pixels: (left, top, right, bottom).
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Geometry {
    pub monitor: (i32, i32, i32, i32),
    pub game: (i32, i32, i32, i32),
    pub top_aligned: bool,
}

pub const BANDS: [&str; 2] = ["band-top", "band-bottom"];
/// Every window that floats over the game and should leave with it.
const FLOATING: [&str; 5] = ["hud", "guide", "skills", "band-top", "band-bottom"];
/// A free strip thinner than this (physical px) is not worth a bar.
const MIN_BAND: i32 = 48;

static GEOMETRY: Mutex<Option<Geometry>> = Mutex::new(None);
/// True while panels are hidden because the game lost the foreground.
static AWAY: AtomicBool = AtomicBool::new(false);
static HIDDEN: Mutex<Vec<&'static str>> = Mutex::new(Vec::new());

fn setting(app: &AppHandle, key: &str, default: bool) -> bool {
    let state = app.state::<Shared>();
    let value = state.lock().ok().and_then(|engine| get(&engine.db, key).ok().flatten());
    value.map_or(default, |value| value != "0")
}

pub fn bars_enabled(app: &AppHandle) -> bool {
    setting(app, "help-bars", true)
}

/// Free strips above and below the game: (top, bottom) as (y, height).
fn strips(geometry: &Geometry) -> ((i32, i32), (i32, i32)) {
    let (_, m_top, _, m_bottom) = geometry.monitor;
    let (_, g_top, _, g_bottom) = geometry.game;
    let top = (m_top, (g_top - m_top).max(0));
    let bottom = (g_bottom, (m_bottom - g_bottom).max(0));
    (top, bottom)
}

/// What each bar shows. With no room above, the bottom bar carries everything.
pub fn role(geometry: &Geometry, label: &str) -> Option<&'static str> {
    let ((_, top), (_, bottom)) = strips(geometry);
    let has_top = top >= MIN_BAND;
    match label {
        "band-top" if has_top => Some("character"),
        "band-bottom" if bottom >= MIN_BAND => Some(if has_top { "leveling" } else { "all" }),
        _ => None,
    }
}

pub fn set_geometry(app: &AppHandle, geometry: Option<Geometry>) {
    if let Ok(mut current) = GEOMETRY.lock() {
        *current = geometry;
    }
    refresh(app);
}

/// Shows, sizes or hides both bars for the current game position and settings.
pub fn refresh(app: &AppHandle) {
    let geometry = GEOMETRY.lock().ok().and_then(|g| *g);
    let on = bars_enabled(app) && !AWAY.load(Ordering::Relaxed);
    for label in BANDS {
        let Some(window) = app.get_webview_window(label) else { continue };
        let target = geometry.filter(|_| on).and_then(|g| role(&g, label).map(|role| (g, role)));
        match target {
            Some((g, _)) => {
                let ((top_y, top_h), (bottom_y, bottom_h)) = strips(&g);
                let (y, h) = if label == "band-top" { (top_y, top_h) } else { (bottom_y, bottom_h) };
                let (left, _, right, _) = g.monitor;
                let _ = window.set_size(PhysicalSize::new((right - left).max(1) as u32, h.max(1) as u32));
                let _ = window.set_position(PhysicalPosition::new(left, y));
                show_quiet(&window);
            }
            None => hide_window(&window),
        }
    }
    let _ = app.emit("bands-changed", geometry);
}

/// Shows a floating window without taking the keyboard away from the game.
#[cfg(windows)]
fn show_quiet(window: &WebviewWindow) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_SHOWNOACTIVATE};
    match window.hwnd() {
        Ok(handle) => unsafe {
            ShowWindow(handle.0 as _, SW_SHOWNOACTIVATE);
        },
        Err(_) => {
            let _ = window.show();
        }
    }
}

#[cfg(not(windows))]
fn show_quiet(window: &WebviewWindow) {
    let _ = window.show();
}

/// Hides a floating window for real. Tauri keeps its own "visible" flag and skips the hide when
/// it believes the window is already hidden — which is the case after `show_quiet`, because that
/// bypasses it. So the window is hidden directly as well, and both states end up agreeing.
pub fn hide_window(window: &WebviewWindow) {
    let _ = window.hide();
    #[cfg(windows)]
    if let Ok(handle) = window.hwnd() {
        use windows_sys::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_HIDE};
        unsafe {
            ShowWindow(handle.0 as _, SW_HIDE);
        }
    }
}

/// Panels shown or hidden by hand take over from the automatic hide.
pub fn forget_hidden() {
    if let Ok(mut hidden) = HIDDEN.lock() {
        hidden.clear();
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Front {
    Game,
    /// One of our floating panels: clicking it must not hide anything.
    Panel,
    Other,
    /// Nothing in front (mid alt-tab) or no game running: leave things as they are.
    Unknown,
}

#[cfg(windows)]
fn front(app: &AppHandle) -> Front {
    use windows_sys::Win32::UI::WindowsAndMessaging::{FindWindowW, GetClassNameW, GetForegroundWindow};
    let class: Vec<u16> = "POEWindowClass".encode_utf16().chain([0]).collect();
    if unsafe { FindWindowW(class.as_ptr(), std::ptr::null()) }.is_null() {
        return Front::Unknown;
    }
    let handle = unsafe { GetForegroundWindow() };
    if handle.is_null() {
        return Front::Unknown;
    }
    let mut name = [0u16; 32];
    let length = unsafe { GetClassNameW(handle, name.as_mut_ptr(), name.len() as i32) };
    if length > 0 && name[..length as usize].iter().copied().eq("POEWindowClass".encode_utf16()) {
        return Front::Game;
    }
    let ours = FLOATING.iter().chain(["overlay"].iter()).any(|label| {
        app.get_webview_window(label)
            .and_then(|window| window.hwnd().ok())
            .is_some_and(|own| own.0 as isize == handle as isize)
    });
    if ours { Front::Panel } else { Front::Other }
}

#[cfg(not(windows))]
fn front(_: &AppHandle) -> Front {
    Front::Unknown
}

fn step(app: &AppHandle) {
    let follow = setting(app, "panels-follow-game", true);
    let front = if follow { front(app) } else { Front::Game };
    match front {
        Front::Other if !AWAY.swap(true, Ordering::Relaxed) => {
            let mut hidden = Vec::new();
            for label in FLOATING {
                if let Some(window) = app.get_webview_window(label) {
                    if window.is_visible().unwrap_or(false) {
                        hide_window(&window);
                        if !label.starts_with("band-") {
                            hidden.push(label);
                        }
                    }
                }
            }
            if let Ok(mut list) = HIDDEN.lock() {
                *list = hidden;
            }
        }
        Front::Game | Front::Unknown if AWAY.swap(false, Ordering::Relaxed) => {
            let hidden = HIDDEN.lock().map(|mut list| std::mem::take(&mut *list)).unwrap_or_default();
            for label in hidden {
                if let Some(window) = app.get_webview_window(label) {
                    show_quiet(&window);
                }
            }
            refresh(app);
        }
        _ => {}
    }
}

pub fn start(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_millis(150));
        step(&app);
    });
}

#[derive(Serialize)]
pub struct BandState {
    role: Option<&'static str>,
    enabled: bool,
    follow: bool,
    geometry: Option<Geometry>,
}

#[tauri::command]
pub fn band_state(app: AppHandle, window: WebviewWindow) -> BandState {
    let geometry = GEOMETRY.lock().ok().and_then(|g| *g);
    BandState {
        role: geometry.and_then(|g| role(&g, window.label())),
        enabled: bars_enabled(&app),
        follow: setting(&app, "panels-follow-game", true),
        geometry,
    }
}

/// Turns the helper bars on or off; without a value it flips them.
#[tauri::command]
pub fn set_help_bars(app: AppHandle, enabled: Option<bool>) -> Result<bool, String> {
    let next = enabled.unwrap_or(!bars_enabled(&app));
    {
        let state = app.state::<Shared>();
        let engine = state.lock().map_err(err)?;
        put(&engine.db, "help-bars", if next { "1" } else { "0" })?;
    }
    refresh(&app);
    Ok(next)
}

#[tauri::command]
pub fn set_panels_follow_game(app: AppHandle, enabled: bool) -> Result<(), String> {
    {
        let state = app.state::<Shared>();
        let engine = state.lock().map_err(err)?;
        put(&engine.db, "panels-follow-game", if enabled { "1" } else { "0" })?;
    }
    let _ = app.emit("bands-changed", GEOMETRY.lock().ok().and_then(|g| *g));
    Ok(())
}

/// Gives the keyboard back to the game after typing in a bar.
#[tauri::command]
pub fn return_to_game() {
    #[cfg(windows)]
    {
        use windows_sys::Win32::UI::WindowsAndMessaging::FindWindowW;
        let class: Vec<u16> = "POEWindowClass".encode_utf16().chain([0]).collect();
        let game = unsafe { FindWindowW(class.as_ptr(), std::ptr::null()) };
        if !game.is_null() {
            crate::overlay::restore_focus(game as isize);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn layout(top_aligned: bool) -> Geometry {
        // 1920×1080 with the script ratio: centre leaves 90 px above and 190 below, top leaves 280 below.
        let (top, bottom) = if top_aligned { (0, 800) } else { (90, 890) };
        Geometry { monitor: (0, 0, 1920, 1080), game: (0, top, 1920, bottom), top_aligned }
    }

    #[test]
    fn centred_game_splits_character_above_and_leveling_below() {
        let g = layout(false);
        assert_eq!(strips(&g), ((0, 90), (890, 190)));
        assert_eq!(role(&g, "band-top"), Some("character"));
        assert_eq!(role(&g, "band-bottom"), Some("leveling"));
    }

    #[test]
    fn top_aligned_game_puts_everything_below() {
        let g = layout(true);
        assert_eq!(strips(&g), ((0, 0), (800, 280)));
        assert_eq!(role(&g, "band-top"), None);
        assert_eq!(role(&g, "band-bottom"), Some("all"));
    }
}
