//! Updates from the public releases repository. The boss checks or installs from Settings, and
//! the window checks on launch and every hour. Every download is verified against the update
//! key in `tauri.conf.json` before it installs.

use serde::Serialize;
use std::sync::{Mutex, MutexGuard};
use tauri::{AppHandle, Emitter, Manager, State, Url};
use tauri_plugin_updater::{Update, UpdaterExt};

const STABLE: &str =
    "https://github.com/CydoEntis/sweatshop-releases/releases/latest/download/latest.json";
/// The nightly pre-release keeps one fixed tag, rebuilt in place.
const NIGHTLY: &str =
    "https://github.com/CydoEntis/sweatshop-releases/releases/download/nightly/latest.json";

/// The update the last check found, waiting for the boss to install it.
#[derive(Default)]
pub struct Pending(Mutex<Option<Update>>);

impl Pending {
    fn slot(&self) -> Result<MutexGuard<'_, Option<Update>>, String> {
        self.0
            .lock()
            .map_err(|_| "update state is broken".to_owned())
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Offer {
    version: String,
    current: String,
    notes: Option<String>,
    date: Option<String>,
}

#[derive(Serialize, Clone)]
struct Progress {
    done: usize,
    total: Option<u64>,
}

fn endpoint(channel: &str) -> Result<Url, String> {
    let url = match channel {
        "stable" => STABLE,
        "nightly" => NIGHTLY,
        other => return Err(format!("no update channel called {other}")),
    };
    Url::parse(url).map_err(|e| format!("bad update address: {e}"))
}

/// Looks for a newer version on a channel. None means this one is the newest.
#[tauri::command]
pub async fn update_check(
    app: AppHandle,
    pending: State<'_, Pending>,
    channel: String,
) -> Result<Option<Offer>, String> {
    if cfg!(debug_assertions) {
        return Err("Updates only work in an installed copy, not one run from source.".into());
    }
    let update = app
        .updater_builder()
        .endpoints(vec![endpoint(&channel)?])
        .map_err(|e| e.to_string())?
        .build()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| format!("couldn't check for updates: {e}"))?;
    let offer = update.as_ref().map(|u| Offer {
        version: u.version.clone(),
        current: u.current_version.clone(),
        notes: u.body.clone(),
        date: u.date.map(|d| d.to_string()),
    });
    *pending.slot()? = update;
    Ok(offer)
}

/// Downloads the update the last check found, installs it and restarts. On Windows the installer
/// closes the app itself.
#[tauri::command]
pub async fn update_install(app: AppHandle, pending: State<'_, Pending>) -> Result<(), String> {
    let update = pending
        .slot()?
        .take()
        .ok_or("no update to install; check again")?;
    // The update replaces the program the service runs from, so the service has to stop first.
    crate::service::client::quit_for_update(&app).await?;
    let mut done = 0;
    let progress = app.clone();
    update
        .download_and_install(
            |chunk, total| {
                done += chunk;
                // A lost progress event only leaves the bar behind; the install goes on.
                let _ = progress.emit("update-progress", Progress { done, total });
            },
            || {},
        )
        .await
        .map_err(|e| format!("couldn't install the update: {e}"))?;
    app.restart();
}

pub fn register(app: &tauri::App) {
    app.manage(Pending::default());
}
