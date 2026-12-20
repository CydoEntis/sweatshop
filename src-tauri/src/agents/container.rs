//! Docker sandboxes: the agent runs in a container that sees only the project folder (and, for a
//! git worktree, its repository's git folder) and the agent's own login. A bad command can wreck
//! the project, which git can undo, but not the rest of the computer. The network stays open:
//! the agent needs its provider, and installs need their registries.
//!
//! Docker or Podman, whichever is installed, on this computer only.

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use serde::Serialize;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use crate::agents::programs;

/// Bump the number when container.Dockerfile changes, so every computer builds the new one.
pub const IMAGE: &str = "sweatshop-agent:1";
const DOCKERFILE: &str = include_str!("container.Dockerfile");
const HOME_IN: &str = "/home/agent";
/// Where the project goes on Windows, whose paths a Linux container can't use as they are.
const WORK_IN: &str = "/work";
const PICTURES_IN: &str = "/sweatshop/pictures";
/// Passed through by name when set, so a login kept in the environment reaches the box without
/// its value showing on a command line.
const LOGIN_VARS: [&str; 3] = [
    "ANTHROPIC_API_KEY",
    "CLAUDE_CODE_OAUTH_TOKEN",
    "OPENAI_API_KEY",
];
/// Enough for a build's worth of processes, not for a fork bomb to take the computer down.
const PIDS_LIMIT: &str = "4096";
/// Questions to the engine answer at once, or the engine isn't running.
const ASK_TIMEOUT: Duration = Duration::from_secs(15);
const NAME_PREFIX: &str = "sweatshop-";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Kind {
    Docker,
    /// Rootless Podman maps users itself; `--user` would make the files someone else's.
    Podman,
}

#[derive(Clone, Debug)]
pub struct Engine {
    path: PathBuf,
    kind: Kind,
}

impl Engine {
    /// Docker first, then Podman. Podman installed as `docker` says so in its version.
    pub async fn find() -> Option<Engine> {
        if let Some(path) = programs::find("docker") {
            let says = output(&path, &["--version"]).await.unwrap_or_default();
            let kind = if says.to_ascii_lowercase().contains("podman") {
                Kind::Podman
            } else {
                Kind::Docker
            };
            return Some(Engine { path, kind });
        }
        programs::find("podman").map(|path| Engine {
            path,
            kind: Kind::Podman,
        })
    }

    pub fn title(&self) -> &'static str {
        match self.kind {
            Kind::Docker => "Docker",
            Kind::Podman => "Podman",
        }
    }

    pub fn command(&self) -> Command {
        programs::command(&self.path)
    }

    async fn succeeds(&self, args: &[&str]) -> bool {
        output(&self.path, args).await.is_some()
    }

    async fn running(&self) -> bool {
        self.succeeds(&["info", "--format", "{{.ID}}"]).await
    }

    async fn has_image(&self) -> bool {
        self.succeeds(&["image", "inspect", IMAGE]).await
    }

    /// Removes a box by name. It is gone afterwards or was never there; either way there is
    /// nothing left to do, so the outcome isn't looked at.
    pub async fn remove(&self, name: &str) {
        let _ = output(&self.path, &["rm", "-f", name]).await;
    }
}

/// What a program printed when it succeeded in time; None when it failed or hung.
async fn output(program: &Path, args: &[&str]) -> Option<String> {
    let mut cmd = programs::command(program);
    cmd.args(args)
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    let out = tokio::time::timeout(ASK_TIMEOUT, cmd.output())
        .await
        .ok()?
        .ok()?;
    out.status
        .success()
        .then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    /// Docker or Podman, when one is installed.
    pub engine: Option<&'static str>,
    pub running: bool,
    pub image: bool,
    /// What to do before a box can run, in the person's words.
    pub why: Option<String>,
}

pub async fn status() -> Status {
    let Some(engine) = Engine::find().await else {
        return Status {
            engine: None,
            running: false,
            image: false,
            why: Some(
                "Install Docker Desktop (or Docker or Podman on Linux) to run agents in a box."
                    .into(),
            ),
        };
    };
    let running = engine.running().await;
    let image = running && engine.has_image().await;
    let why = if !running {
        Some(format!(
            "{} isn't running. Start it, then check again.",
            engine.title()
        ))
    } else if !image {
        Some(
            "Build the box once (a few minutes): it holds Claude Code, Codex and common tools."
                .into(),
        )
    } else {
        None
    };
    Status {
        engine: Some(engine.title()),
        running,
        image,
        why,
    }
}

/// Builds the box's image. `fresh` builds from scratch, which also brings the agents' programs
/// up to date.
pub async fn build(fresh: bool) -> Result<(), String> {
    let engine = Engine::find()
        .await
        .ok_or("Docker or Podman isn't installed")?;
    // The Dockerfile copies nothing in, so the build only needs an empty folder to start from.
    let context = std::env::temp_dir().join("sweatshop-agent-build");
    std::fs::create_dir_all(&context)
        .map_err(|e| format!("couldn't make a folder to build in: {e}"))?;
    let mut args = vec!["build", "--pull", "-t", IMAGE, "-f", "-"];
    if fresh {
        args.push("--no-cache");
    }
    let mut child = engine
        .command()
        .args(&args)
        .arg(&context)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| format!("couldn't start {}: {e}", engine.title()))?;
    let mut stdin = child.stdin.take().ok_or("the build has no input")?;
    stdin
        .write_all(DOCKERFILE.as_bytes())
        .await
        .map_err(|e| format!("couldn't hand the build its recipe: {e}"))?;
    drop(stdin);
    let out = child
        .wait_with_output()
        .await
        .map_err(|e| format!("the build didn't finish: {e}"))?;
    if out.status.success() {
        return Ok(());
    }
    let errors = String::from_utf8_lossy(&out.stderr);
    Err(format!(
        "the build failed: {}",
        programs::tail(errors.trim(), 600)
    ))
}

/// A box about to run one order's agent.
#[derive(Debug)]
pub struct Boxed {
    pub engine: Engine,
    pub name: String,
    /// `run` and its options, up to and including the image; the program and its arguments
    /// follow.
    pub args: Vec<String>,
    /// The project folder, as the agent inside sees it.
    pub workdir: String,
    /// The order's pictures, as the agent inside sees them.
    pub pictures: Vec<String>,
}

/// The box's name: Docker names take letters, digits, `_`, `.` and `-`.
fn box_name(job_id: &str) -> String {
    let safe: String = job_id
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-') {
                c
            } else {
                '-'
            }
        })
        .collect();
    format!("{NAME_PREFIX}{safe}")
}

/// Where a folder appears inside: the same path on macOS and Linux, so the agent's sessions
/// match the ones it keeps outside; under /work on Windows.
fn inside(dir: &Path) -> String {
    if cfg!(windows) {
        let name = dir
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| "project".into());
        format!("{WORK_IN}/{name}")
    } else {
        dir.to_string_lossy().into_owned()
    }
}

/// `--mount` reads its value as comma-separated fields, so a path with a comma can't be given.
fn mount(source: &Path, target: &str, read_only: bool) -> Result<String, String> {
    let source = source.to_string_lossy();
    if source.contains(',') || target.contains(',') {
        return Err(format!(
            "a Docker sandbox can't use a folder with a comma in its path: {source}"
        ));
    }
    let ro = if read_only { ",readonly" } else { "" };
    Ok(format!("type=bind,source={source},target={target}{ro}"))
}

/// A worktree's `.git` is a file naming a folder inside the main repository's `.git`; git in
/// the box needs that repository's `.git` too, at the same path.
fn worktree_git_dir(dir: &Path) -> Option<PathBuf> {
    let text = std::fs::read_to_string(dir.join(".git")).ok()?;
    let gitdir = PathBuf::from(text.strip_prefix("gitdir:")?.trim());
    let gitdir = if gitdir.is_absolute() {
        gitdir
    } else {
        dir.join(gitdir)
    };
    let common = std::fs::read_to_string(gitdir.join("commondir")).ok()?;
    gitdir.join(common.trim()).canonicalize().ok()
}

/// Who the box runs as: the folder's owner, so what the agent writes stays theirs.
#[cfg(unix)]
fn user_args(engine: &Engine, dir: &Path) -> Result<Vec<String>, String> {
    use std::os::unix::fs::MetadataExt;
    if engine.kind == Kind::Podman {
        return Ok(vec!["--userns=keep-id".into()]);
    }
    let meta = std::fs::metadata(dir).map_err(|e| format!("can't read {}: {e}", dir.display()))?;
    Ok(vec![
        "--user".into(),
        format!("{}:{}", meta.uid(), meta.gid()),
    ])
}

/// Docker Desktop on Windows hands bind-mounted files to whoever the box runs as.
#[cfg(not(unix))]
fn user_args(_engine: &Engine, _dir: &Path) -> Result<Vec<String>, String> {
    Ok(Vec::new())
}

/// The agent's login folder in the home folder, mounted where the box's agent looks for it.
fn login_dir(program: &str) -> Option<(&'static str, &'static str)> {
    match program {
        "claude" => Some((".claude", ".claude")),
        "codex" => Some((".codex", ".codex")),
        _ => None,
    }
}

/// Checks the engine and the image are ready, and lays out the box for one run.
pub async fn prepare(
    job_id: &str,
    dir: &Path,
    program: &str,
    pictures: &[PathBuf],
) -> Result<Boxed, String> {
    let engine = Engine::find()
        .await
        .ok_or("this session runs in a Docker sandbox, but Docker or Podman isn't installed")?;
    if !engine.has_image().await {
        return Err(if engine.running().await {
            "the Docker sandbox isn't built yet: build it in Settings → Permissions".into()
        } else {
            format!(
                "this session runs in a Docker sandbox, but {} isn't running",
                engine.title()
            )
        });
    }
    let name = box_name(job_id);
    // A box left over from a crash would hold the name.
    engine.remove(&name).await;

    let workdir = inside(dir);
    let mut args: Vec<String> = [
        "run",
        "--rm",
        "-i",
        "--init",
        "--name",
        &name,
        "--label",
        "sweatshop=agent",
        "--cap-drop",
        "ALL",
        "--security-opt",
        "no-new-privileges",
        // On SELinux systems (Fedora and friends) a bind mount is unreadable inside unless its
        // files are relabeled, which would change the labels on the person's own folders.
        "--security-opt",
        "label=disable",
        "--pids-limit",
        PIDS_LIMIT,
        "-w",
        &workdir,
    ]
    .map(str::to_owned)
    .into();
    args.extend(user_args(&engine, dir)?);
    args.extend(["--mount".into(), mount(dir, &workdir, false)?]);
    if !cfg!(windows)
        && let Some(git) = worktree_git_dir(dir)
    {
        args.extend(["--mount".into(), mount(&git, &inside(&git), false)?]);
    }
    if let (Some((from, to)), Some(home)) = (login_dir(program), programs::home()) {
        let login = home.join(from);
        if login.is_dir() {
            args.extend([
                "--mount".into(),
                mount(&login, &format!("{HOME_IN}/{to}"), false)?,
            ]);
        }
    }
    for var in LOGIN_VARS {
        if std::env::var_os(var).is_some() {
            args.extend(["-e".into(), var.into()]);
        }
    }
    let mut inside_pictures = Vec::new();
    for (i, picture) in pictures.iter().enumerate() {
        let ext = picture
            .extension()
            .map(|e| e.to_string_lossy().into_owned())
            .unwrap_or_default();
        let target = format!("{PICTURES_IN}/{i}.{ext}");
        args.extend(["--mount".into(), mount(picture, &target, true)?]);
        inside_pictures.push(target);
    }
    args.push(IMAGE.into());
    Ok(Boxed {
        engine,
        name,
        args,
        workdir,
        pictures: inside_pictures,
    })
}

#[tauri::command]
pub async fn container_status() -> Status {
    status().await
}

#[tauri::command]
pub async fn container_build(fresh: bool) -> Result<(), String> {
    build(fresh).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn box_names_keep_only_what_docker_takes() {
        assert_eq!(box_name("f:job-1_a.b"), "sweatshop-f-job-1_a.b");
    }

    #[test]
    fn a_comma_in_a_path_is_refused_not_misread() {
        assert!(mount(Path::new("/a,b"), "/w", false).is_err());
        assert_eq!(
            mount(Path::new("/p"), "/w", true).unwrap(),
            "type=bind,source=/p,target=/w,readonly"
        );
    }

    #[test]
    fn a_worktree_brings_its_repositorys_git_folder() {
        let root = std::env::temp_dir().join(format!("sweatshop-wt-{}", std::process::id()));
        let main_git = root.join("repo/.git");
        let wt_git = main_git.join("worktrees/feature");
        let wt = root.join("feature");
        std::fs::create_dir_all(&wt_git).unwrap();
        std::fs::create_dir_all(&wt).unwrap();
        std::fs::write(wt_git.join("commondir"), "../..\n").unwrap();
        std::fs::write(wt.join(".git"), format!("gitdir: {}\n", wt_git.display())).unwrap();
        assert_eq!(
            worktree_git_dir(&wt),
            Some(main_git.canonicalize().unwrap())
        );
        assert_eq!(worktree_git_dir(&root.join("repo")), None);
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn inside_keeps_the_path_on_unix() {
        assert_eq!(inside(Path::new("/home/a/p")), "/home/a/p");
    }
}
