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
    for (name, value) in appimage_env_edits(std::env::vars()) {
        match value {
            Some(value) => cmd.env(name, value),
            None => cmd.env_remove(name),
        };
    }
    cmd
}

/// How a child's environment differs from ours when we run from an AppImage: every variable
/// the AppImage pointed into its own mount (`PYTHONHOME`, `LD_LIBRARY_PATH`, `PATH`, ...) loses
/// those entries, and is removed when nothing else is left. Left alone they break the user's own
/// programs: a venv's Python can't find its standard library, and `git` loads the bundled libs.
/// `Some` sets the value, `None` removes the variable. Empty outside an AppImage.
pub fn appimage_env_edits(
    vars: impl IntoIterator<Item = (String, String)>,
) -> Vec<(String, Option<String>)> {
    let vars: Vec<(String, String)> = vars.into_iter().collect();
    let Some(mount) = vars
        .iter()
        .find(|(name, _)| name == "APPDIR")
        .map(|(_, value)| value.trim_end_matches('/'))
        .filter(|mount| !mount.is_empty())
    else {
        return Vec::new();
    };
    vars.iter()
        .filter(|(_, value)| value.contains(mount))
        .map(|(name, value)| {
            let kept: Vec<&str> = value
                .split(':')
                .filter(|part| !part.is_empty() && !is_inside(part, mount))
                .collect();
            let rest = (!kept.is_empty()).then(|| kept.join(":"));
            (name.clone(), rest)
        })
        .collect()
}

/// Whether `part` is the mount or something under it, not just a path that starts with its text.
fn is_inside(part: &str, mount: &str) -> bool {
    part.strip_prefix(mount)
        .is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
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

    fn env(pairs: &[(&str, &str)]) -> Vec<(String, String)> {
        pairs
            .iter()
            .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
            .collect()
    }

    #[test]
    fn outside_an_appimage_nothing_changes() {
        let vars = env(&[("PATH", "/usr/bin"), ("PYTHONHOME", "/tmp/.mount_x/usr/")]);
        assert!(appimage_env_edits(vars).is_empty());
    }

    #[test]
    fn appimage_paths_are_dropped_and_the_users_are_kept() {
        let vars = env(&[
            ("APPDIR", "/tmp/.mount_x"),
            (
                "PATH",
                "/tmp/.mount_x/usr/bin/:/tmp/.mount_x/bin:/usr/bin:/home/u/.local/bin",
            ),
            ("PYTHONHOME", "/tmp/.mount_x/usr/"),
            ("PYTHONPATH", "/tmp/.mount_x/usr/share/pyshared/:"),
            ("HOME", "/home/u"),
        ]);
        let edits = appimage_env_edits(vars);
        let get = |name: &str| {
            edits
                .iter()
                .find(|(n, _)| n == name)
                .map(|(_, v)| v.clone())
        };
        assert_eq!(
            get("PATH"),
            Some(Some("/usr/bin:/home/u/.local/bin".to_owned()))
        );
        assert_eq!(get("PYTHONHOME"), Some(None));
        assert_eq!(get("PYTHONPATH"), Some(None));
        assert_eq!(get("APPDIR"), Some(None));
        assert_eq!(get("HOME"), None);
    }

    #[test]
    fn a_sibling_path_with_the_same_prefix_is_not_the_mount() {
        let vars = env(&[
            ("APPDIR", "/tmp/.mount_x"),
            ("PATH", "/tmp/.mount_xyz/bin:/tmp/.mount_x/bin"),
        ]);
        let edits = appimage_env_edits(vars);
        let path = edits.iter().find(|(n, _)| n == "PATH").unwrap();
        assert_eq!(path.1.as_deref(), Some("/tmp/.mount_xyz/bin"));
    }

    #[test]
    fn tail_keeps_the_end() {
        assert_eq!(tail("abcdef", 3), "…def");
        assert_eq!(tail("ab", 3), "ab");
    }
}
