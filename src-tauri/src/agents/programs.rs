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

/// Like [`command`], but on Linux the program runs in a transient systemd scope of its own, so the
/// memory it and its children use is accounted to it alone. When the machine runs out of memory,
/// `systemd-oomd` kills a whole cgroup: with every agent in the app's own, one runaway test run
/// took the window and every session with it. In a scope of its own it is the one that goes.
/// Falls back to a plain [`command`] where there is no usable user systemd, or when
/// `SWEATSHOP_NO_SCOPE` is set.
pub fn scoped_command(program: &Path, label: &str) -> Command {
    #[cfg(target_os = "linux")]
    if let Some(runner) = scope_runner() {
        let mut cmd = command(runner);
        cmd.args(scope_args(label)).arg(program);
        return cmd;
    }
    #[cfg(not(target_os = "linux"))]
    let _ = label;
    command(program)
}

/// What goes between `systemd-run` and the program. Scope mode runs the program as this same
/// process, so its pipes, exit code and `kill` behave exactly as without the wrapper.
#[cfg(target_os = "linux")]
fn scope_args(label: &str) -> Vec<String> {
    let label: String = label
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || " ._-".contains(*c))
        .collect();
    vec![
        "--user".to_owned(),
        "--scope".to_owned(),
        "--quiet".to_owned(),
        "--collect".to_owned(),
        format!("--description=Sweatshop {label}"),
        "--".to_owned(),
    ]
}

/// `systemd-run`, when a user session can start scopes: checked once by starting one.
#[cfg(target_os = "linux")]
fn scope_runner() -> Option<&'static Path> {
    static RUNNER: std::sync::OnceLock<Option<PathBuf>> = std::sync::OnceLock::new();
    RUNNER
        .get_or_init(|| {
            if std::env::var_os("SWEATSHOP_NO_SCOPE").is_some() {
                return None;
            }
            let path = find("systemd-run")?;
            let mut probe = std::process::Command::new(&path);
            for (name, value) in appimage_env_edits(std::env::vars()) {
                match value {
                    Some(value) => probe.env(name, value),
                    None => probe.env_remove(name),
                };
            }
            let works = probe
                .args(scope_args("probe"))
                .arg("true")
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .status()
                .is_ok_and(|status| status.success());
            works.then_some(path)
        })
        .as_deref()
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
    let Some(mount) = appimage_mount(&vars) else {
        return Vec::new();
    };
    let mount = mount.as_str();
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

/// Where the AppImage is mounted: `APPDIR`, or failing that the `/tmp/.mount_*` folder its
/// libraries are being loaded from (some launches leave `APPDIR` unset, and git then warns
/// about the bundled libpcre2 on every call).
fn appimage_mount(vars: &[(String, String)]) -> Option<String> {
    let appdir = vars
        .iter()
        .find(|(name, _)| name == "APPDIR")
        .map(|(_, value)| value.trim_end_matches('/'))
        .filter(|mount| !mount.is_empty());
    if let Some(mount) = appdir {
        return Some(mount.to_owned());
    }
    let (_, value) = vars.iter().find(|(name, _)| name == "LD_LIBRARY_PATH")?;
    value
        .split(':')
        .find(|part| part.starts_with("/tmp/.mount_"))
        .map(|part| {
            format!(
                "/tmp/{}",
                part["/tmp/".len()..].split('/').next().unwrap_or("")
            )
        })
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

    #[cfg(target_os = "linux")]
    #[test]
    fn the_scope_label_cannot_smuggle_in_an_option() {
        let args = scope_args("claude --property=MemoryMax=1\n");
        assert_eq!(args.last().map(String::as_str), Some("--"));
        assert_eq!(
            args.iter()
                .filter(|a| a.starts_with("--description="))
                .count(),
            1
        );
        assert!(
            args.iter()
                .any(|a| a == "--description=Sweatshop claude --propertyMemoryMax1")
        );
        assert!(!args.iter().any(|a| a == "--property=MemoryMax=1"));
    }

    /// Needs a systemd user session, as every desktop Sweatshop runs on has.
    #[cfg(target_os = "linux")]
    #[tokio::test]
    async fn a_scoped_program_runs_in_its_own_cgroup_and_still_reports_its_exit() {
        let cgroup = |cmd: &mut Command| {
            cmd.args(["-c", "cat /proc/self/cgroup; exit 3"]);
        };
        let ours = std::fs::read_to_string("/proc/self/cgroup").unwrap();
        let mut plain = command(Path::new("sh"));
        cgroup(&mut plain);
        let mut scoped = scoped_command(Path::new("sh"), "test");
        cgroup(&mut scoped);
        let plain = plain.output().await.unwrap();
        let scoped = scoped.output().await.unwrap();
        assert_eq!(String::from_utf8_lossy(&plain.stdout), ours);
        if scope_runner().is_none() {
            return; // no user systemd here: it must have fallen back to the plain run
        }
        let theirs = String::from_utf8_lossy(&scoped.stdout);
        assert_ne!(theirs, ours);
        assert!(theirs.trim_end().ends_with(".scope"), "{theirs}");
        assert_eq!(scoped.status.code(), Some(3));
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
    fn a_mount_in_the_library_path_is_found_without_appdir() {
        let vars = env(&[
            ("LD_LIBRARY_PATH", "/tmp/.mount_SweatsX/usr/lib:/opt/lib"),
            ("HOME", "/home/me"),
        ]);
        assert_eq!(
            appimage_env_edits(vars),
            vec![("LD_LIBRARY_PATH".to_owned(), Some("/opt/lib".to_owned()))]
        );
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
