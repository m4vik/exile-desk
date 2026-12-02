#[tauri::command]
pub fn read_item_clipboard(window: tauri::WebviewWindow) -> Result<String, String> {
    if window.label() != "overlay" {
        return Err("Проверка буфера доступна в оверлее".into());
    }
    read_text()
}

#[cfg(windows)]
fn read_text() -> Result<String, String> {
    use windows_sys::Win32::System::{
        DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard},
        Memory::{GlobalLock, GlobalSize, GlobalUnlock},
    };

    if unsafe { OpenClipboard(std::ptr::null_mut()) } == 0 {
        return Err("Буфер обмена занят. Попробуй ещё раз.".into());
    }
    let result = (|| {
        const CF_UNICODETEXT: u32 = 13;
        const MAX_BYTES: usize = 131_072;
        let handle = unsafe { GetClipboardData(CF_UNICODETEXT) };
        if handle.is_null() {
            return Ok(String::new());
        }
        let size = unsafe { GlobalSize(handle) };
        if size < 2 || size > MAX_BYTES {
            return Err("Текст предмета не помещается в карточку.".into());
        }
        let start = unsafe { GlobalLock(handle) }.cast::<u16>();
        if start.is_null() {
            return Err("Не удалось прочитать буфер обмена.".into());
        }
        let data = unsafe { std::slice::from_raw_parts(start, size / 2) };
        let end = data.iter().position(|&word| word == 0).unwrap_or(data.len());
        let text = String::from_utf16_lossy(&data[..end]);
        unsafe { GlobalUnlock(handle) };
        Ok(text)
    })();
    unsafe { CloseClipboard() };
    result
}

#[cfg(not(windows))]
fn read_text() -> Result<String, String> {
    Err("Проверка буфера доступна в Windows.".into())
}
