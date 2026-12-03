use crate::err;
use std::sync::atomic::{AtomicIsize, Ordering};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

static RETURN_FOCUS: AtomicIsize = AtomicIsize::new(0);

#[cfg(windows)]
fn foreground() -> (isize, Option<(f64, f64)>) {
    use windows_sys::Win32::{
        Foundation::RECT,
        UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowRect},
    };
    let handle = unsafe { GetForegroundWindow() };
    let mut bounds = RECT::default();
    let center = if !handle.is_null() && unsafe { GetWindowRect(handle, &mut bounds) } != 0 {
        Some((
            (f64::from(bounds.left) + f64::from(bounds.right)) / 2.0,
            (f64::from(bounds.top) + f64::from(bounds.bottom)) / 2.0,
        ))
    } else {
        None
    };
    (handle as isize, center)
}

#[cfg(not(windows))]
fn foreground() -> (isize, Option<(f64, f64)>) {
    (0, None)
}

#[cfg(windows)]
fn restore_focus(handle: isize) {
    use windows_sys::Win32::UI::WindowsAndMessaging::SetForegroundWindow;
    if handle != 0 {
        unsafe { SetForegroundWindow(handle as _) };
    }
}

#[cfg(not(windows))]
fn restore_focus(_: isize) {}

pub fn hide_overlay(window: &WebviewWindow) -> Result<isize, String> {
    let focused = window.is_focused().map_err(err)?;
    window.hide().map_err(err)?;
    let previous = RETURN_FOCUS.swap(0, Ordering::Relaxed);
    if focused {
        restore_focus(previous);
    }
    window.emit("overlay-layout", "hide").map_err(err)?;
    Ok(if focused { previous } else { 0 })
}

fn place(window: &WebviewWindow, mode: &str, point: Option<(f64, f64)>) -> Result<(), String> {
    let monitor = match point {
        Some((x, y)) => window.monitor_from_point(x, y).map_err(err)?,
        None => window.current_monitor().map_err(err)?,
    }
    .or(window.primary_monitor().map_err(err)?)
    .ok_or("Монитор для оверлея недоступен")?;
    let area = monitor.work_area();
    let scale = monitor.scale_factor();
    let (width, height) = match mode {
        "expand" => (1160.0, 780.0),
        "price" => (490.0, 540.0),
        value if value.starts_with("regex-") => (440.0, 470.0),
        _ => (392.0, 352.0),
    };
    let size = PhysicalSize::new(
        ((width * scale).round() as u32).min(area.size.width.saturating_sub(24).max(1)),
        ((height * scale).round() as u32).min(area.size.height.saturating_sub(24).max(1)),
    );
    window.set_size(size).map_err(err)?;
    window
        .set_position(PhysicalPosition::new(
            area.position.x + ((area.size.width - size.width) / 2) as i32,
            area.position.y + ((area.size.height - size.height) / 2) as i32,
        ))
        .map_err(err)
}

#[tauri::command]
pub fn open_overlay(app: AppHandle, mode: String) -> Result<(), String> {
    let window = app
        .get_webview_window("overlay")
        .ok_or("Игровой оверлей недоступен")?;
    let visible = window.is_visible().map_err(err)?;
    if mode == "hide" || (mode == "toggle" && visible && window.is_focused().map_err(err)?) {
        return hide_overlay(&window).map(|_| ());
    }

    let bring_forward = !visible || !window.is_focused().map_err(err)?;
    let point = if bring_forward {
        let (handle, point) = foreground();
        RETURN_FOCUS.store(handle, Ordering::Relaxed);
        point
    } else {
        None
    };
    let layout = match mode.as_str() {
        custom if custom.starts_with("regex-custom:") => custom,
        "expand" | "price" | "regex-menu" | "regex-category-1" | "regex-category-2"
        | "regex-category-3" => mode.as_str(),
        _ => "compact",
    };
    place(&window, layout, point)?;
    window.emit("overlay-layout", layout).map_err(err)?;
    if bring_forward {
        window.show().map_err(err)?;
        window.set_focus().map_err(err)?;
    }
    Ok(())
}
