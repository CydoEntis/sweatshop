//! The service's own log: one short line per thing worth knowing, kept to the last few hundred.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;

use super::{Info, info_path, since_epoch};

const LOG_FILE: &str = "service.log";
const KEEP_LINES: usize = 500;
/// Only a log this big is worth counting the lines of.
const CHECK_BYTES: u64 = 32 * 1024;
const MAX_LINE_CHARS: usize = 300;

pub fn note(dir: &Path, message: &str) {
    let path = dir.join(LOG_FILE);
    let when = since_epoch().as_secs();
    if let Ok(mut log) = OpenOptions::new().create(true).append(true).open(&path) {
        // Nowhere left to report a failure to write the log itself.
        let _ = writeln!(log, "{when} {}", one_line(message));
    }
    trim(&path);
}

fn one_line(message: &str) -> String {
    let flat = message.split_whitespace().collect::<Vec<_>>().join(" ");
    match flat.char_indices().nth(MAX_LINE_CHARS) {
        Some((end, _)) => format!("{}…", &flat[..end]),
        None => flat,
    }
}

fn trim(path: &Path) {
    if fs::metadata(path).is_ok_and(|m| m.len() > CHECK_BYTES)
        && let Ok(text) = fs::read_to_string(path)
        && let Some(kept) = capped(&text, KEEP_LINES)
    {
        let _ = fs::write(path, kept);
    }
}

/// The last `keep` lines, or None when the text already fits.
fn capped(text: &str, keep: usize) -> Option<String> {
    let total = text.lines().count();
    (total > keep).then(|| {
        let mut kept = text
            .lines()
            .skip(total - keep)
            .collect::<Vec<_>>()
            .join("\n");
        kept.push('\n');
        kept
    })
}

/// What a service that finds the last one's file still there should say: that one died without
/// quitting properly. `alive` says whether a process is still running.
fn previous_service_note(
    left: Option<Info>,
    own_pid: u32,
    alive: impl Fn(u32) -> bool,
) -> Option<String> {
    let old = left.filter(|i| i.pid != own_pid && !alive(i.pid))?;
    Some(format!(
        "the previous service ended without saying why (pid {} is gone)",
        old.pid
    ))
}

#[cfg(target_os = "linux")]
fn process_alive(pid: u32) -> bool {
    Path::new(&format!("/proc/{pid}")).exists()
}

/// Without a cheap way to ask, assume it is running: better silent than a false alarm.
#[cfg(not(target_os = "linux"))]
fn process_alive(_: u32) -> bool {
    true
}

/// Notes it when the file an earlier service left behind belongs to one that is no longer
/// running: a service that quits cleanly removes the file.
pub fn note_previous_service(dir: &Path) {
    let left = fs::read_to_string(info_path(dir))
        .ok()
        .and_then(|t| serde_json::from_str::<Info>(&t).ok());
    if let Some(message) = previous_service_note(left, std::process::id(), process_alive) {
        note(dir, &message);
    }
}

/// Logs a panic's message and place before the process goes on, so a service that dies by
/// panicking leaves a reason.
pub fn note_panics(dir: std::path::PathBuf) {
    let before = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let place = info
            .location()
            .map_or_else(String::new, |l| format!(" at {}:{}", l.file(), l.line()));
        let what = info
            .payload()
            .downcast_ref::<&str>()
            .map(|s| (*s).to_owned())
            .or_else(|| info.payload().downcast_ref::<String>().cloned());
        note(
            &dir,
            &format!("panic{place}: {}", what.unwrap_or_else(|| "unknown".into())),
        );
        before(info);
    }));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn info(pid: u32) -> Info {
        Info {
            port: 1,
            token: String::new(),
            pid,
            build: String::new(),
        }
    }

    #[test]
    fn a_log_keeps_only_its_last_lines() {
        let text: String = (1..=10).map(|n| format!("{n}\n")).collect();
        assert_eq!(capped(&text, 3).as_deref(), Some("8\n9\n10\n"));
        assert_eq!(capped(&text, 10), None);
    }

    #[test]
    fn notes_are_one_short_line() {
        assert_eq!(one_line("a\nb  c"), "a b c");
        assert_eq!(
            one_line(&"é".repeat(400)).chars().count(),
            MAX_LINE_CHARS + 1
        );
    }

    #[test]
    fn an_old_file_with_a_dead_process_is_noted() {
        let said = previous_service_note(Some(info(7)), 1, |_| false).unwrap();
        assert!(said.starts_with("the previous service ended without saying why"));
        assert!(previous_service_note(Some(info(7)), 1, |_| true).is_none());
        assert!(previous_service_note(Some(info(1)), 1, |_| false).is_none());
        assert!(previous_service_note(None, 1, |_| false).is_none());
    }

    #[test]
    fn the_log_is_trimmed_on_disk() {
        let dir = std::env::temp_dir().join(format!("sweat-log-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        for n in 0..700 {
            note(&dir, &format!("line {n} {}", "x".repeat(60)));
        }
        let text = fs::read_to_string(dir.join(LOG_FILE)).unwrap();
        assert!(text.lines().count() <= KEEP_LINES + 1);
        assert!(text.contains("line 699"));
        assert!(!text.contains("line 0 "));
        fs::remove_dir_all(&dir).unwrap();
    }
}
