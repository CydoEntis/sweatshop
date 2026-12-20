//! The window's saved state (projects and chats, settings, score, achievements, bots), one
//! JSON file per save in Sweatshop's data folder. The webview's own storage holds only a few
//! megabytes, which a long history of chats outgrows; files don't.

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use crate::disk::replace_file;
use crate::projects::place::data_folder;
use crate::validate;

const FOLDER: &str = "saves";
const EXTENSION: &str = "json";
const MAX_NAME: usize = 80;
/// Far past any real save; a bug that loops on a save can't fill the disk.
const MAX_SAVE: usize = 64 * 1024 * 1024;

fn folder(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(data_folder(app)?.join(FOLDER))
}

fn name_ok(name: &str) -> bool {
    validate::plain(name, MAX_NAME, |c| {
        c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-')
    }) && !name.starts_with('.')
}

fn read_all(dir: &Path) -> Result<HashMap<String, String>, String> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(HashMap::new()),
        Err(e) => return Err(format!("couldn't read {}: {e}", dir.display())),
    };
    let mut saves = HashMap::new();
    for path in entries.flatten().map(|e| e.path()) {
        let Some(name) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        if path.extension().is_some_and(|x| x == EXTENSION) && name_ok(name) {
            let text = fs::read_to_string(&path)
                .map_err(|e| format!("couldn't read {}: {e}", path.display()))?;
            saves.insert(name.to_owned(), text);
        }
    }
    Ok(saves)
}

fn write_one(dir: &Path, name: &str, text: &str) -> Result<(), String> {
    if !name_ok(name) {
        return Err(format!("{name:?} can't be a save's name"));
    }
    if text.len() > MAX_SAVE {
        return Err(format!("the {name} save is too big to write"));
    }
    replace_file(&dir.join(format!("{name}.{EXTENSION}")), text)
}

/// Every save, by name, read once when the window starts.
#[tauri::command]
pub async fn saves_load(app: tauri::AppHandle) -> Result<HashMap<String, String>, String> {
    read_all(&folder(&app)?)
}

#[tauri::command]
pub async fn saves_write(app: tauri::AppHandle, name: String, text: String) -> Result<(), String> {
    write_one(&folder(&app)?, &name, &text)
}

/// "Start over" in Settings: every save goes; projects' own folders are untouched.
#[tauri::command]
pub async fn saves_clear(app: tauri::AppHandle) -> Result<(), String> {
    let dir = folder(&app)?;
    match fs::remove_dir_all(&dir) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("couldn't clear {}: {e}", dir.display())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("sweatshop-saves-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn saves_round_trip_by_name() {
        let dir = temp("round");
        assert!(read_all(&dir).unwrap().is_empty());
        write_one(&dir, "sweatshop.settings.v3", "{\"a\":1}").unwrap();
        write_one(&dir, "sweatshop.settings.v3", "{\"a\":2}").unwrap();
        fs::write(dir.join("notes.txt"), "not a save").unwrap();
        let all = read_all(&dir).unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(all["sweatshop.settings.v3"], "{\"a\":2}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn names_stay_inside_the_folder() {
        let dir = temp("names");
        for bad in ["../x", "a/b", "", ".hidden", "a\\b", "x y"] {
            assert!(write_one(&dir, bad, "1").is_err(), "{bad:?}");
        }
        let _ = fs::remove_dir_all(&dir);
    }
}
