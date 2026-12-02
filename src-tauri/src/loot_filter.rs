use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File, OpenOptions},
    io::{ErrorKind, Read, Write},
    path::{Path, PathBuf},
    sync::{atomic::{AtomicU64, Ordering}, Mutex},
};
use tauri::Manager;

const FILE_NAME: &str = "Exile Desk (managed).filter";
const MARKER: &str = "# Managed by Exile Desk\n";
const MAX_SOURCE: usize = 4 * 1024 * 1024;
static WRITE_LOCK: Mutex<()> = Mutex::new(());
static TEMP_ID: AtomicU64 = AtomicU64::new(0);

#[derive(Serialize)]
pub struct ActiveFilter {
    path: String,
    source: Option<String>,
    digest: Option<String>,
    occupied: bool,
}

fn target(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    if let Some(profile) = std::env::var_os("EXILE_DESK_PROFILE") {
        return Ok(PathBuf::from(profile).join("filter-test").join(FILE_NAME));
    }
    Ok(app.path().document_dir().map_err(|error| error.to_string())?
        .join("My Games").join("Path of Exile 2").join(FILE_NAME))
}

fn inspect(path: &Path) -> Result<ActiveFilter, String> {
    let mut state = ActiveFilter {
        path: path.display().to_string(), source: None, digest: None, occupied: false,
    };
    let metadata = match fs::symlink_metadata(path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(state),
        Err(error) => return Err(error.to_string()),
    };
    if !metadata.file_type().is_file() || metadata.len() > (MAX_SOURCE + MARKER.len()) as u64 {
        state.occupied = true;
        return Ok(state);
    }
    let mut text = String::new();
    File::open(path).map_err(|error| error.to_string())?
        .take((MAX_SOURCE + MARKER.len() + 1) as u64).read_to_string(&mut text)
        .map_err(|error| error.to_string())?;
    if let Some(source) = text.strip_prefix(MARKER).filter(|source| source.len() <= MAX_SOURCE) {
        state.digest = Some(format!("{:x}", Sha256::digest(text.as_bytes())));
        state.source = Some(source.into());
    } else {
        state.occupied = true;
    }
    Ok(state)
}

fn publish(path: &Path, source: &str, expected: Option<&str>) -> Result<ActiveFilter, String> {
    if source.trim().is_empty() || source.len() > MAX_SOURCE || source.contains('\0') {
        return Err("Нужен непустой текст фильтра до 4 МБ.".into());
    }
    let _guard = WRITE_LOCK.lock().map_err(|error| error.to_string())?;
    let state = inspect(path)?;
    if state.occupied {
        return Err("Путь уже занят файлом, который не принадлежит Exile Desk.".into());
    }
    if state.digest.as_deref() != expected {
        return Err("Файл изменился после чтения. Обнови состояние рабочей версии и повтори.".into());
    }
    let folder = path.parent().ok_or("Папка фильтров недоступна.")?;
    fs::create_dir_all(folder).map_err(|error| error.to_string())?;
    let temp = folder.join(format!(".exile-desk-filter-{}-{}.tmp", std::process::id(),
        TEMP_ID.fetch_add(1, Ordering::Relaxed)));
    let mut file = OpenOptions::new().create_new(true).write(true).open(&temp)
        .map_err(|error| error.to_string())?;
    let source = source.strip_prefix('\u{feff}').unwrap_or(source);
    let result = (|| {
        file.write_all(MARKER.as_bytes())?;
        file.write_all(source.as_bytes())?;
        file.sync_all()?;
        drop(file);
        if expected.is_none() {
            fs::hard_link(&temp, path)?;
            let _ = fs::remove_file(&temp);
            Ok(())
        } else {
            fs::rename(&temp, path)
        }
    })();
    if let Err(error) = result {
        let _ = fs::remove_file(temp);
        return Err(error.to_string());
    }
    inspect(path)
}

#[tauri::command]
pub fn loot_filter_status(app: tauri::AppHandle) -> Result<ActiveFilter, String> {
    inspect(&target(&app)?)
}

#[tauri::command]
pub fn write_loot_filter(app: tauri::AppHandle, source: String, expected: Option<String>) -> Result<ActiveFilter, String> {
    publish(&target(&app)?, &source, expected.as_deref())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn publishes_and_restores_without_overwriting_an_unowned_file() {
        let folder = std::env::temp_dir().join(format!(
            "exile-filter-test-{}-{}",
            std::process::id(), TEMP_ID.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir(&folder).unwrap();
        let target = folder.join(FILE_NAME);
        fs::write(&target, "Show\n").unwrap();
        assert!(inspect(&target).unwrap().occupied);
        assert!(publish(&target, "Hide\n", None).is_err());
        assert_eq!(fs::read_to_string(&target).unwrap(), "Show\n");
        fs::remove_file(&target).unwrap();
        let first = publish(&target, "\u{feff}Show\n", None).unwrap();
        let second = publish(&target, "Show\n    SetFontSize 42\n", first.digest.as_deref()).unwrap();
        assert!(publish(&target, "Hide\n", first.digest.as_deref()).is_err());
        let restored = publish(&target, first.source.as_deref().unwrap(), second.digest.as_deref()).unwrap();
        assert_eq!(restored.digest, first.digest);
        assert_eq!(fs::read_to_string(&target).unwrap(), format!("{MARKER}Show\n"));
        assert_eq!(folder.read_dir().unwrap().count(), 1);
        fs::remove_file(&target).unwrap();
        fs::remove_dir(&folder).unwrap();
    }
}
