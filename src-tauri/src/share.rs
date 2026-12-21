//! Sharing an achievement: its card saved as a picture, and a post started on a social site.

use std::path::Path;
use std::process::{Command, Stdio};

use tauri::ipc::{InvokeBody, Request};

/// A share card is a few hundred kilobytes; anything far bigger isn't one.
const MAX_CARD_BYTES: usize = 10 * 1024 * 1024;
const PNG_MAGIC: &[u8] = b"\x89PNG\r\n\x1a\n";
const MAX_SHARE_URL: usize = 4096;

/// Where a post may be started: each site's own "write a post" page, and nothing else.
const SHARE_PAGES: &[&str] = &[
    "https://x.com/intent/post?",
    "https://bsky.app/intent/compose?",
    "https://www.reddit.com/submit?",
];

/// A post link is the site's page and a query of escaped text: no spaces, quotes or controls.
fn share_url_ok(url: &str) -> bool {
    url.len() <= MAX_SHARE_URL
        && SHARE_PAGES.iter().any(|page| url.starts_with(page))
        && url.bytes().all(|b| {
            b.is_ascii_graphic() && !matches!(b, b'"' | b'\'' | b'<' | b'>' | b'`' | b'\\')
        })
}

/// A web page to open: https only, and nothing a shell or an opener could read as more than
/// one link.
fn web_url_ok(url: &str) -> bool {
    url.len() <= MAX_SHARE_URL
        && url.starts_with("https://")
        && url.len() > "https://".len()
        && url.bytes().all(|b| {
            b.is_ascii_graphic() && !matches!(b, b'"' | b'\'' | b'<' | b'>' | b'`' | b'\\')
        })
}

/// Opens a site's "write a post" page in the default browser, with the text filled in.
#[tauri::command]
pub fn open_share(url: String) -> Result<(), String> {
    if !share_url_ok(&url) {
        return Err("that isn't a link Sweatshop shares to".into());
    }
    open_in_browser(&url)
}

/// Opens a pull request, ticket or other web page in the default browser.
#[tauri::command]
pub fn open_web(url: String) -> Result<(), String> {
    if !web_url_ok(&url) {
        return Err("Sweatshop only opens https links".into());
    }
    open_in_browser(&url)
}

fn open_in_browser(url: &str) -> Result<(), String> {
    // No shell: the link is one argument to the system's own opener.
    #[cfg(windows)]
    let mut cmd = Command::new("explorer.exe");
    #[cfg(target_os = "macos")]
    let mut cmd = Command::new("open");
    #[cfg(all(unix, not(target_os = "macos")))]
    let mut cmd = Command::new("xdg-open");
    #[cfg(all(unix, not(target_os = "macos")))]
    for (name, value) in crate::agents::programs::appimage_env_edits(std::env::vars()) {
        match value {
            Some(value) => cmd.env(name, value),
            None => cmd.env_remove(name),
        };
    }
    cmd.arg(url)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map(drop)
        .map_err(|e| format!("couldn't open the browser: {e}"))
}

/// Saves an achievement's card where the boss chose. The picture comes as the raw body, the path
/// in the `path` header.
#[tauri::command]
pub fn save_card(request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("the card didn't arrive as a picture".into());
    };
    if bytes.len() > MAX_CARD_BYTES || !bytes.starts_with(PNG_MAGIC) {
        return Err("that isn't an achievement card".into());
    }
    let path = request
        .headers()
        .get("path")
        .and_then(|v| v.to_str().ok())
        .ok_or("no place to save the card")?;
    let path = Path::new(path);
    if !path
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("png"))
    {
        return Err("the card is saved as a .png file".into());
    }
    std::fs::write(path, bytes).map_err(|e| format!("couldn't save the card: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_plain_https_links_open() {
        assert!(web_url_ok("https://github.com/a/b/pull/3"));
        assert!(!web_url_ok("http://github.com/a"));
        assert!(!web_url_ok("https://"));
        assert!(!web_url_ok("https://x.com/a b"));
        assert!(!web_url_ok("https://x.com/\"&calc"));
        assert!(!web_url_ok("file:///etc/passwd"));
    }

    #[test]
    fn only_post_pages_with_escaped_text_open() {
        assert!(share_url_ok(
            "https://x.com/intent/post?text=I%20unlocked%20it"
        ));
        assert!(share_url_ok("https://bsky.app/intent/compose?text=hi"));
        assert!(!share_url_ok("https://x.com/home"));
        assert!(!share_url_ok("file:///etc/passwd"));
        assert!(!share_url_ok("https://x.com/intent/post?text=a b"));
        assert!(!share_url_ok("https://x.com/intent/post?text=\"&calc"));
        assert!(!share_url_ok("https://x.com.evil.example/intent/post?"));
    }
}
