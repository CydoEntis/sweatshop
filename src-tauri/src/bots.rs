//! Each bot's own folder in Sweatshop's data folder: where its chats run and its notes live.

use std::path::{Path, PathBuf};

use tauri::Manager;

const MAX_BOT_ID: usize = 64;
const NOTES_FILE: &str = "NOTES.md";
const NOTES_START: &str =
    "# Notes\n\nWhat I remember about the boss and their projects. One short dated line each.\n";

/// Bot ids become folder names, so only plain characters are allowed and nothing can climb out.
fn check_id(id: &str) -> Result<(), String> {
    let ok = !id.is_empty()
        && id.len() <= MAX_BOT_ID
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'));
    if ok {
        Ok(())
    } else {
        Err(format!("invalid bot id: {id:?}"))
    }
}

/// Makes the folder and an empty notes file the first time; later calls leave both alone.
fn prepare(root: &Path, id: &str) -> Result<PathBuf, String> {
    check_id(id)?;
    let dir = root.join("bots").join(id);
    std::fs::create_dir_all(&dir).map_err(|e| format!("couldn't make {}: {e}", dir.display()))?;
    let notes = dir.join(NOTES_FILE);
    if !notes.exists() {
        std::fs::write(&notes, NOTES_START)
            .map_err(|e| format!("couldn't write {}: {e}", notes.display()))?;
    }
    Ok(dir)
}

/// The bot's folder on this computer, made on first use.
#[tauri::command]
pub async fn bot_home(app: tauri::AppHandle, id: String) -> Result<String, String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("no data folder for Sweatshop: {e}"))?;
    let dir = prepare(&root, &id)?;
    Ok(dir.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refuses_ids_that_could_leave_the_bots_folder() {
        for bad in [
            "",
            "..",
            "../x",
            "a/b",
            "a\\b",
            "C:",
            "x y",
            &"a".repeat(65),
        ] {
            assert!(check_id(bad).is_err(), "{bad:?} should be refused");
        }
        assert!(check_id("bot-lx2k3a_9").is_ok());
    }

    #[test]
    fn makes_the_folder_and_keeps_existing_notes() {
        let root = std::env::temp_dir().join(format!("sweatshop-bots-{}", std::process::id()));
        let dir = prepare(&root, "intern").expect("folder");
        let notes = dir.join(NOTES_FILE);
        assert!(
            std::fs::read_to_string(&notes)
                .expect("notes")
                .starts_with("# Notes")
        );
        std::fs::write(&notes, "kept").expect("write");
        prepare(&root, "intern").expect("again");
        assert_eq!(std::fs::read_to_string(&notes).expect("notes"), "kept");
        std::fs::remove_dir_all(&root).expect("clean up");
    }
}
