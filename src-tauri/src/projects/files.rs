//! Files the boss hands the crew (dropped or pasted) and files the crew hands back.

use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::Manager;
use tauri::ipc::{InvokeBody, Request};

use crate::projects::place::{Place, make_folder, safe_relative};
use crate::remote::{self, Machine};

const MAX_FILES: usize = 20;
/// The most bytes of one dropped file. Big enough for logs and data, small enough for ssh.
const MAX_FILE_BYTES: u64 = 200 * 1024 * 1024;
/// A pasted screenshot is a few megabytes; the providers refuse much more.
const MAX_PASTE_BYTES: usize = 25 * 1024 * 1024;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sent {
    /// The name it got in the project, which may have " (2)" added.
    name: String,
    path: String,
}

fn check_file(path: &str) -> Result<(PathBuf, String), String> {
    let local = Path::new(path)
        .canonicalize()
        .map_err(|e| format!("can't open {path}: {e}"))?;
    let meta = std::fs::metadata(&local).map_err(|e| format!("can't read {path}: {e}"))?;
    let name = local
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .ok_or_else(|| format!("{path} has no file name"))?;
    if meta.is_dir() {
        return Err(format!(
            "{name} is a folder; drop the files inside it instead"
        ));
    }
    if meta.len() > MAX_FILE_BYTES {
        return Err(format!("{name} is over 200 MB"));
    }
    Ok((local, name))
}

/// `name`, or `name (2)`, `name (3)` … whichever isn't taken in `dir`.
fn free_name(dir: &Path, name: &str) -> PathBuf {
    let (stem, ext) = remote::split_name(name);
    let mut candidate = dir.join(name);
    let mut n = 2;
    while candidate.exists() {
        candidate = dir.join(format!("{stem} ({n}){ext}"));
        n += 1;
    }
    candidate
}

/// Copies files from this computer into the project folder, here or on its machine. Nothing
/// already there is overwritten.
#[tauri::command]
pub async fn send_files(
    paths: Vec<String>,
    folder: String,
    machine: Option<Machine>,
) -> Result<Vec<Sent>, String> {
    if paths.len() > MAX_FILES {
        return Err(format!("drop at most {MAX_FILES} files at a time"));
    }
    let checked = paths
        .iter()
        .map(|p| check_file(p))
        .collect::<Result<Vec<_>, _>>()?;
    let place = Place::open(&folder, machine)?;
    let mut sent = Vec::new();
    for (local, name) in checked {
        sent.push(send_one(&place, &local, &name).await?);
    }
    Ok(sent)
}

async fn send_one(place: &Place, local: &Path, name: &str) -> Result<Sent, String> {
    let path = match place {
        Place::Here(dir) => {
            let dest = free_name(dir, name);
            tokio::fs::copy(local, &dest)
                .await
                .map_err(|e| format!("couldn't copy {name}: {e}"))?;
            dest.to_string_lossy().into_owned()
        }
        Place::There(machine, dir) => remote::upload(machine, local, dir, name).await?,
    };
    let name = path.rsplit(['/', '\\']).next().unwrap_or(name).to_owned();
    Ok(Sent { name, path })
}

/// The picture type from its first bytes; anything else is refused.
fn picture_ext(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("png")
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("jpg")
    } else if bytes.starts_with(b"GIF8") {
        Some("gif")
    } else if bytes.len() > 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("webp")
    } else {
        None
    }
}

/// Keeps a pasted picture in Sweatshop's cache, so it can go with an order like any other.
#[tauri::command]
pub fn save_paste(app: tauri::AppHandle, request: Request<'_>) -> Result<String, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("the paste didn't arrive as a picture".into());
    };
    keep_picture(&app, bytes)
}

/// Linux's webview often pastes nothing for a copied picture, so it is read from the clipboard
/// here. Returns nothing when the clipboard holds no picture, and on the other systems.
#[tauri::command]
pub async fn paste_clipboard_picture(app: tauri::AppHandle) -> Result<Option<String>, String> {
    #[cfg(target_os = "linux")]
    {
        let (found, picture) = tokio::sync::oneshot::channel();
        // GTK only answers on the main thread.
        app.run_on_main_thread(move || {
            gtk::Clipboard::get(&gtk::gdk::SELECTION_CLIPBOARD).request_image(move |_, image| {
                let png = image.map(|i| i.save_to_bufferv("png", &[]));
                let _ = found.send(png);
            });
        })
        .map_err(|e| format!("couldn't read the clipboard: {e}"))?;
        match picture.await {
            Ok(Some(Ok(png))) => keep_picture(&app, &png).map(Some),
            Ok(Some(Err(e))) => Err(format!("couldn't read the copied picture: {e}")),
            _ => Ok(None),
        }
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = app;
        Ok(None)
    }
}

fn keep_picture(app: &tauri::AppHandle, bytes: &[u8]) -> Result<String, String> {
    if bytes.len() > MAX_PASTE_BYTES {
        return Err("that picture is over 25 MB".into());
    }
    let ext = picture_ext(bytes).ok_or("only PNG, JPEG, GIF and WebP pictures can be pasted")?;
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| format!("no cache folder for Sweatshop: {e}"))?
        .join("pastes");
    make_folder(&dir)?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or_default();
    let path = free_name(&dir, &format!("paste-{stamp}.{ext}"));
    std::fs::write(&path, bytes).map_err(|e| format!("couldn't keep the picture: {e}"))?;
    Ok(path.to_string_lossy().into_owned())
}

/// Copies a file the crew changed to where the boss chose on this computer.
#[tauri::command]
pub async fn download_file(
    top: String,
    path: String,
    to: String,
    machine: Option<Machine>,
) -> Result<(), String> {
    if !safe_relative(&path) {
        return Err(format!("{path} isn't inside the project"));
    }
    let to = PathBuf::from(&to);
    if !to.is_absolute() || to.parent().is_none_or(|p| !p.is_dir()) {
        return Err(format!("can't save to {}", to.display()));
    }
    match Place::open(&top, machine)?.at(&path) {
        Place::Here(from) => tokio::fs::copy(&from, &to)
            .await
            .map(|_| ())
            .map_err(|e| format!("couldn't copy {path}: {e}")),
        Place::There(machine, from) => remote::download(&machine, &from, &to).await,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pictures_are_known_by_their_first_bytes() {
        assert_eq!(picture_ext(b"\x89PNG\r\n\x1a\nrest"), Some("png"));
        assert_eq!(picture_ext(&[0xFF, 0xD8, 0xFF, 0xE0]), Some("jpg"));
        assert_eq!(picture_ext(b"RIFF\0\0\0\0WEBPVP8 "), Some("webp"));
        assert_eq!(picture_ext(b"<svg>"), None);
    }

    #[test]
    fn a_taken_name_gets_a_number() {
        let dir = std::env::temp_dir().join(format!("sweatshop-files-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        assert_eq!(free_name(&dir, "a.txt"), dir.join("a.txt"));
        std::fs::write(dir.join("a.txt"), "").unwrap();
        std::fs::write(dir.join("a (2).txt"), "").unwrap();
        assert_eq!(free_name(&dir, "a.txt"), dir.join("a (3).txt"));
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
