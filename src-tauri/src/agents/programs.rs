//! Finding and starting the agents' own programs (`claude`, `codex`) on every OS.

use std::path::{Path, PathBuf};

use tokio::process::Command;

/// Where installers put these programs. A desktop launch often lacks the shell's PATH,
/// so these are tried before PATH.
fn install_dirs(home: &Path) -> Vec<PathBuf> {
    vec![
        home.join(".local/bin"),
        home.join(".claude/local"),
        home.join(".npm-global/bin"),
        home.join("AppData/Roaming/npm"),
    ]
}

/// Windows installs through npm leave a `.cmd` shim instead of an `.exe`.
fn file_names(name: &str) -> Vec<String> {
    if cfg!(windows) {
        ["exe", "cmd", "bat"]
            .iter()
            .map(|ext| format!("{name}.{ext}"))
            .collect()
    } else {
        vec![name.to_owned()]
    }
}

/// The user's home folder: `HOME`, or `USERPROFILE` on Windows.
pub fn home() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
}

pub fn find(name: &str) -> Option<PathBuf> {
    let home = home();
    let path_dirs = std::env::var_os("PATH")
        .map(|p| std::env::split_paths(&p).collect::<Vec<_>>())
        .unwrap_or_default();
    let dirs = home
        .as_deref()
        .map(install_dirs)
        .unwrap_or_default()
        .into_iter()
        .chain(path_dirs);
    let names = file_names(name);
    for dir in dirs {
        for file in &names {
            let candidate = dir.join(file);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

/// A command for the program. Rust runs Windows `.cmd` shims through `cmd.exe` itself and
/// escapes their arguments, so npm installs work without a wrapper here.
pub fn command(program: &Path) -> Command {
    let mut cmd = Command::new(program);
    hide_console(&mut cmd);
    cmd
}

/// A release build has no console of its own, so each child would otherwise flash a window.
#[cfg(windows)]
fn hide_console(cmd: &mut Command) {
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    cmd.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn hide_console(_cmd: &mut Command) {}

pub fn not_found(name: &str, install: &str) -> String {
    format!("couldn't find `{name}`. {install}")
}

/// The last part of a program's error output, which is where the reason usually is.
pub fn tail(text: &str, max_chars: usize) -> String {
    let count = text.chars().count();
    if count <= max_chars {
        return text.to_owned();
    }
    let skipped: String = text.chars().skip(count - max_chars).collect();
    format!("…{skipped}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_looks_for_shims_too() {
        let names = file_names("codex");
        if cfg!(windows) {
            assert_eq!(names, ["codex.exe", "codex.cmd", "codex.bat"]);
        } else {
            assert_eq!(names, ["codex"]);
        }
    }

    #[test]
    fn tail_keeps_the_end() {
        assert_eq!(tail("abcdef", 3), "…def");
        assert_eq!(tail("ab", 3), "ab");
    }
}
