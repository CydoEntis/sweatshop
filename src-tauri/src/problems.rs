//! The window's own problems, kept in a log beside the service's. The installed app has no
//! developer console, so this log is the only record of what broke on the boss's computer.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::projects::place::data_folder;

const WINDOW_LOG: &str = "window.log";
/// Written by the background service; see `service::note`.
const SERVICE_LOG: &str = "service.log";
const MAX_MESSAGE_CHARS: usize = 8_000;
/// Past this the log starts again, and the full one is kept as `.old`.
const MAX_LOG_BYTES: u64 = 1_000_000;
const TAIL_LINES: usize = 200;
/// Shorter words that start like a token are ordinary text, not secrets.
const MIN_SECRET_CHARS: usize = 16;
const SECRET_PREFIXES: [&str; 8] = [
    "ghp_",
    "gho_",
    "ghu_",
    "ghs_",
    "ghr_",
    "github_pat_",
    "sk-",
    "xox",
];
const HIDDEN: &str = "[hidden]";

#[tauri::command]
pub async fn log_problem(app: tauri::AppHandle, message: String) -> Result<(), String> {
    let dir = data_folder(&app)?;
    append(&dir.join(WINDOW_LOG), &one_line(&message))
}

/// The end of both logs, ready to paste into a bug report.
#[tauri::command]
pub async fn read_logs(app: tauri::AppHandle) -> Result<String, String> {
    let dir = data_folder(&app)?;
    let part = |name: &str| format!("== {name} ==\n{}", tail(&dir.join(name)));
    Ok(hide_secrets(&format!(
        "{}\n\n{}",
        part(WINDOW_LOG),
        part(SERVICE_LOG)
    )))
}

fn append(path: &Path, line: &str) -> Result<(), String> {
    if fs::metadata(path).is_ok_and(|m| m.len() > MAX_LOG_BYTES) {
        fs::rename(path, path.with_extension("log.old"))
            .map_err(|e| format!("couldn't start a new log: {e}"))?;
    }
    let mut log = OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|e| format!("couldn't open the log: {e}"))?;
    let when = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs());
    writeln!(log, "{when} {}", hide_secrets(line))
        .map_err(|e| format!("couldn't write the log: {e}"))
}

/// One entry per line, so the tail of the log is whole entries.
fn one_line(message: &str) -> String {
    message
        .chars()
        .take(MAX_MESSAGE_CHARS)
        .collect::<String>()
        .replace('\r', "")
        .replace('\n', " ⏎ ")
}

fn tail(path: &Path) -> String {
    match fs::read_to_string(path) {
        Ok(text) => {
            let lines: Vec<&str> = text.lines().collect();
            lines[lines.len().saturating_sub(TAIL_LINES)..].join("\n")
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => "(empty)".to_owned(),
        Err(e) => format!("(couldn't read it: {e})"),
    }
}

/// Error text can carry what a tool printed, tokens included; the log may be pasted anywhere.
fn hide_secrets(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut after_bearer = false;
    for piece in text.split_inclusive(char::is_whitespace) {
        let word = piece.trim_end();
        let bare = word.trim_matches(|c: char| !(c.is_alphanumeric() || matches!(c, '_' | '-')));
        let secret = after_bearer && !bare.is_empty() || looks_like_token(bare);
        after_bearer = bare.eq_ignore_ascii_case("bearer");
        if secret {
            out.push_str(&piece.replacen(bare, HIDDEN, 1));
        } else {
            out.push_str(piece);
        }
    }
    out
}

fn looks_like_token(word: &str) -> bool {
    word.chars().count() >= MIN_SECRET_CHARS && SECRET_PREFIXES.iter().any(|p| word.starts_with(p))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hides_tokens_and_bearer_values() {
        let text =
            "push failed: token ghp_abcdefghijklmnop1234 refused\nAuthorization: Bearer abc.def";
        assert_eq!(
            hide_secrets(text),
            "push failed: token [hidden] refused\nAuthorization: Bearer [hidden]"
        );
    }

    #[test]
    fn keeps_ordinary_words() {
        let text = "sk-learn and ghp_ are short; a sky-blue sketch";
        assert_eq!(hide_secrets(text), text);
    }

    #[test]
    fn keeps_quotes_around_a_hidden_token() {
        assert_eq!(
            hide_secrets("key \"sk-ant-0123456789abcdef\"."),
            "key \"[hidden]\"."
        );
    }

    #[test]
    fn one_entry_per_line() {
        assert_eq!(one_line("first\r\nsecond"), "first ⏎ second");
        assert_eq!(
            one_line(&"x".repeat(MAX_MESSAGE_CHARS + 5)).len(),
            MAX_MESSAGE_CHARS
        );
    }

    #[test]
    fn appends_and_reads_the_tail() {
        let dir = std::env::temp_dir().join(format!("sweatshop-log-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join(WINDOW_LOG);
        let _ = fs::remove_file(&path);
        append(&path, "one").unwrap();
        append(&path, "two").unwrap();
        let read = tail(&path);
        assert!(read.ends_with(" two") && read.contains(" one\n"), "{read}");
        assert_eq!(tail(&dir.join("missing.log")), "(empty)");
        fs::remove_dir_all(&dir).unwrap();
    }
}
