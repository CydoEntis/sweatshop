//! The OpenAI API key. It never goes to the window: the window only learns where a key comes from.

use std::fs;
use std::io::{ErrorKind, Write};
use std::path::PathBuf;

use serde::Serialize;
use tauri::{AppHandle, Manager};

const ENV_VAR: &str = "OPENAI_API_KEY";
const FILE_NAME: &str = "openai-key";
const MIN_KEY_LEN: usize = 20;
const MAX_KEY_LEN: usize = 512;

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum KeySource {
    Env,
    Saved,
    None,
}

fn key_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|dir| dir.join(FILE_NAME))
        .map_err(|e| format!("can't find the settings folder: {e}"))
}

fn from_env() -> Option<String> {
    std::env::var(ENV_VAR)
        .ok()
        .map(|k| k.trim().to_owned())
        .filter(|k| !k.is_empty())
}

fn from_file(app: &AppHandle) -> Result<Option<String>, String> {
    match fs::read_to_string(key_path(app)?) {
        Ok(text) => Ok(Some(text.trim().to_owned()).filter(|k| !k.is_empty())),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("can't read the saved OpenAI key: {e}")),
    }
}

/// The environment wins so a key set for the shell is used without saving a copy.
pub fn load(app: &AppHandle) -> Result<Option<String>, String> {
    match from_env() {
        Some(key) => Ok(Some(key)),
        None => from_file(app),
    }
}

pub fn check_key(key: &str) -> Result<&str, String> {
    let key = key.trim();
    let ok = (MIN_KEY_LEN..=MAX_KEY_LEN).contains(&key.len())
        && key.chars().all(|c| c.is_ascii_graphic());
    if ok {
        Ok(key)
    } else {
        Err("that doesn't look like an OpenAI API key".into())
    }
}

#[tauri::command]
pub fn key_status(app: AppHandle) -> Result<KeySource, String> {
    if from_env().is_some() {
        return Ok(KeySource::Env);
    }
    Ok(if from_file(&app)?.is_some() {
        KeySource::Saved
    } else {
        KeySource::None
    })
}

#[tauri::command]
pub fn save_key(app: AppHandle, key: String) -> Result<KeySource, String> {
    let key = check_key(&key)?;
    let path = key_path(&app)?;
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| format!("can't create the settings folder: {e}"))?;
    }
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    // Readable by the owner only; on Windows the per-user app data folder already is.
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let mut file = options
        .open(&path)
        .map_err(|e| format!("can't save the key: {e}"))?;
    file.write_all(key.as_bytes())
        .map_err(|e| format!("can't save the key: {e}"))?;
    key_status(app)
}

#[tauri::command]
pub fn clear_key(app: AppHandle) -> Result<KeySource, String> {
    match fs::remove_file(key_path(&app)?) {
        Ok(()) => {}
        Err(e) if e.kind() == ErrorKind::NotFound => {}
        Err(e) => return Err(format!("can't remove the saved key: {e}")),
    }
    key_status(app)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys_are_trimmed_and_checked() {
        assert_eq!(
            check_key("  sk-abcdefghijklmnopqrstuvwxyz \n"),
            Ok("sk-abcdefghijklmnopqrstuvwxyz")
        );
        assert!(check_key("short").is_err());
        assert!(check_key("sk-abc defghijklmnopqrstuvwxyz").is_err());
    }
}
