//! The microphone for voice orders. Speech becomes text inside the window itself (a Whisper model
//! running in WebAssembly); this side only lets the window hear the microphone.

use tauri::webview::{PermissionKind, PermissionResponse};
use tauri::{App, Runtime, Webview};

/// The window asks for the microphone only when the boss presses the mic button, so that
/// request is allowed; anything else gets the webview's usual answer.
pub fn permission<R: Runtime>(_webview: Webview<R>, kind: PermissionKind) -> PermissionResponse {
    match kind {
        PermissionKind::Microphone => PermissionResponse::Allow,
        _ => PermissionResponse::Default,
    }
}

/// WebKitGTK hides the microphone from pages unless media streams are switched on.
#[cfg(target_os = "linux")]
pub fn enable_microphone<R: Runtime>(app: &App<R>) {
    use tauri::Manager;
    use webkit2gtk::{SettingsExt, WebViewExt};
    for window in app.webview_windows().values() {
        let shown = window.with_webview(|webview| {
            if let Some(settings) = webview.inner().settings() {
                settings.set_enable_media_stream(true);
            }
        });
        if let Err(e) = shown {
            eprintln!("Sweatshop: couldn't turn on the microphone for voice orders: {e}");
        }
    }
}

#[cfg(not(target_os = "linux"))]
pub fn enable_microphone<R: Runtime>(_app: &App<R>) {}
