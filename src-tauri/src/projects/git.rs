//! Getting a project's git branch ready before the foreman starts, and the checkpoints that
//! let `/scrap` put the files back the way they were before an order.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::agents::programs;
use crate::projects::place::{Place, data_folder, make_folder, safe_relative};
use crate::remote::{self, Machine, Ran, quote, quote_all};
use crate::validate;

const MAX_BRANCH: usize = 200;
/// Where Sweatshop keeps its own index, so the user's staging area is never touched.
const CHECKPOINT_INDEX: &str = "sweatshop-checkpoint-index";
const MAX_BRANCHES_LISTED: usize = 40;
/// Fetching, pulling and big checkouts on another machine can take a while.
const REMOTE_GIT_LIMIT: Duration = Duration::from_secs(300);
/// The most changed files listed after an order.
const MAX_CHANGED: usize = 300;
/// The most of one file's diff sent to the chat; past this it's cut, since nobody reads more inline.
const MAX_DIFF_BYTES: usize = 256 * 1024;
const TREE_LEN: std::ops::RangeInclusive<usize> = 4..=64;
const NOT_A_REPO: &str = "this folder isn't a git repository any more";
/// Never stop to ask for a password or an editor: there is no terminal to answer.
const NO_PROMPTS: [(&str, &str); 2] = [("GIT_TERMINAL_PROMPT", "0"), ("GIT_EDITOR", "true")];

/// git on this computer.
pub fn git_program() -> Result<PathBuf, String> {
    programs::find("git").ok_or_else(|| "git isn't installed or isn't on PATH".to_owned())
}

/// Runs git in the place's folder, on whichever machine it lives.
async fn git(place: &Place, args: &[&str], index: Option<&str>) -> Result<String, String> {
    let failed = |e: String| format!("git {} failed: {e}", args.first().unwrap_or(&""));
    match place {
        Place::Here(folder) => git_here(folder, args, index.map(Path::new))
            .await?
            .into_stdout()
            .map_err(failed),
        Place::There(machine, dir) => remote::run_ok(
            machine,
            &git_script(dir, args, index),
            None,
            REMOTE_GIT_LIMIT,
        )
        .await
        .map(|ran| ran.text())
        .map_err(failed),
    }
}

async fn git_here(folder: &Path, args: &[&str], index: Option<&Path>) -> Result<Ran, String> {
    let mut cmd = programs::command(&git_program()?);
    cmd.current_dir(folder)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .envs(NO_PROMPTS);
    if let Some(index) = index {
        cmd.env("GIT_INDEX_FILE", index);
    }
    let out = cmd
        .output()
        .await
        .map_err(|e| format!("couldn't run git: {e}"))?;
    Ok(Ran::from(out))
}

/// The same git command as a script for the far side.
fn git_script(dir: &str, args: &[&str], index: Option<&str>) -> String {
    let env = NO_PROMPTS
        .iter()
        .map(|(key, value)| format!("{key}={value} "))
        .collect::<String>();
    let index = index
        .map(|i| format!("GIT_INDEX_FILE={} ", quote(i)))
        .unwrap_or_default();
    remote::in_dir(dir, &format!("{env}{index}git {}", quote_all(args)))
}

/// The repository's top folder for a folder the window named.
async fn repo_top(folder: &str, machine: Option<Machine>) -> Result<Place, String> {
    top_level(&Place::open(folder, machine)?)
        .await
        .ok_or_else(|| NOT_A_REPO.to_owned())
}

/// The project's `origin` remote, as git has it.
pub async fn origin(folder: &str, machine: Option<Machine>) -> Result<String, String> {
    let top = repo_top(folder, machine).await?;
    git(&top, &["remote", "get-url", "origin"], None)
        .await
        .map(|url| url.trim().to_owned())
        .map_err(|_| "this project has no origin remote".to_owned())
}

/// The repository's top folder: git reports paths from there, and a foreman in a subfolder
/// can still change files above it.
async fn top_level(folder: &Place) -> Option<Place> {
    let top = git(folder, &["rev-parse", "--show-toplevel"], None)
        .await
        .ok()?;
    Some(folder.with_path(top.trim()))
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitInfo {
    is_repo: bool,
    branch: Option<String>,
    branches: Vec<String>,
}

/// Whether the folder is a git repository, and its branches, newest first.
#[tauri::command]
pub async fn git_info(folder: String, machine: Option<Machine>) -> Result<GitInfo, String> {
    let folder = Place::open(&folder, machine)?;
    if git(&folder, &["rev-parse", "--is-inside-work-tree"], None)
        .await
        .is_err()
    {
        return Ok(GitInfo {
            is_repo: false,
            branch: None,
            branches: Vec::new(),
        });
    }
    Ok(GitInfo {
        is_repo: true,
        branch: current_branch(&folder).await,
        branches: branches(&folder).await,
    })
}

async fn current_branch(folder: &Place) -> Option<String> {
    let branch = git(folder, &["rev-parse", "--abbrev-ref", "HEAD"], None)
        .await
        .ok()?;
    let branch = branch.trim();
    (!branch.is_empty() && branch != "HEAD").then(|| branch.to_owned())
}

async fn branches(folder: &Place) -> Vec<String> {
    let args = [
        "branch",
        "--format=%(refname:short)",
        "--sort=-committerdate",
    ];
    let listed = git(folder, &args, None).await.unwrap_or_default();
    listed
        .lines()
        .map(str::trim)
        .filter(|b| !b.is_empty())
        .take(MAX_BRANCHES_LISTED)
        .map(str::to_owned)
        .collect()
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum BranchMode {
    New,
    Existing,
}

impl BranchMode {
    fn worktree_args<'a>(self, branch: &'a str, target: &'a str) -> Vec<&'a str> {
        match self {
            BranchMode::New => vec!["worktree", "add", "-b", branch, target],
            BranchMode::Existing => vec!["worktree", "add", target, branch],
        }
    }

    fn switch_args(self, branch: &str) -> Vec<&str> {
        match self {
            BranchMode::New => vec!["switch", "-c", branch],
            BranchMode::Existing => vec!["switch", branch],
        }
    }

    fn describe(self, branch: &str) -> String {
        match self {
            BranchMode::New => format!("new branch {branch}"),
            BranchMode::Existing => format!("branch {branch}"),
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Prepare {
    folder: String,
    mode: BranchMode,
    branch: String,
    pull: bool,
    worktree: bool,
    #[serde(default)]
    machine: Option<Machine>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Prepared {
    /// Where the foreman works: the project folder, or the new worktree.
    folder: String,
    /// What was done, in a line for the chat.
    note: String,
}

/// Branch names go on git's command line, so anything that could read as a flag is refused.
fn check_branch(name: &str) -> Result<(), String> {
    let ok = !name.starts_with('-')
        && validate::plain(name, MAX_BRANCH, |c| {
            c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '/')
        });
    validate::check(ok, || {
        format!("{name:?} isn't a branch name Sweatshop can use")
    })
}

/// `~/dev/app` on branch `sweat/fix` works in `~/dev/app.worktrees/sweat-fix`.
pub fn worktree_path(folder: &Place, branch: &str) -> Place {
    let (name, parent) = folder.split();
    parent
        .at(&format!("{name}.worktrees"))
        .at(&branch.replace('/', "-"))
}

/// Runs a git step whose failure is worth a note rather than a failed start.
async fn try_step(place: &Place, args: &[&str], done: &str, verb: &str) -> String {
    match git(place, args, None).await {
        Ok(_) => done.to_owned(),
        Err(e) => format!("couldn't {verb} ({e})"),
    }
}

/// Puts the project on the branch the boss picked, in a worktree if asked, before the first order.
#[tauri::command]
pub async fn git_prepare(prepare: Prepare) -> Result<Prepared, String> {
    let folder = Place::open(&prepare.folder, prepare.machine.clone())?;
    let branch = prepare.branch.trim();
    check_branch(branch)?;
    git(&folder, &["check-ref-format", "--branch", branch], None).await?;

    let pull = prepare.mode == BranchMode::Existing && prepare.pull;
    let mut notes = vec![prepare.mode.describe(branch)];
    if pull {
        notes.push(try_step(&folder, &["fetch", "--prune"], "fetched", "fetch").await);
    }
    let workdir = if prepare.worktree {
        let path = add_worktree(&folder, prepare.mode, branch).await?;
        notes.push(format!("worktree at {}", path.shown()));
        path
    } else {
        git(&folder, &prepare.mode.switch_args(branch), None).await?;
        folder
    };
    if pull {
        // A branch with no upstream can't pull.
        notes.push(try_step(&workdir, &["pull", "--ff-only"], "pulled latest", "pull").await);
    }
    Ok(Prepared {
        folder: workdir.shown(),
        note: notes.join(" · "),
    })
}

async fn add_worktree(folder: &Place, mode: BranchMode, branch: &str) -> Result<Place, String> {
    let path = worktree_path(folder, branch);
    let target = path.shown();
    if path.exists().await? {
        return Err(format!("{target} already exists"));
    }
    git(folder, &mode.worktree_args(branch, &target), None).await?;
    Ok(path)
}

/// A folder for "No project" chats, inside Sweatshop's own data folder.
#[tauri::command]
pub async fn scratch_dir(
    app: tauri::AppHandle,
    machine: Option<Machine>,
) -> Result<String, String> {
    if let Some(machine) = machine {
        return remote::scratch(&machine).await;
    }
    let dir = data_folder(&app)?.join("scratch");
    make_folder(&dir)?;
    Ok(dir.to_string_lossy().into_owned())
}

async fn index_path(folder: &Place) -> Result<String, String> {
    let path = git(folder, &["rev-parse", "--git-path", CHECKPOINT_INDEX], None).await?;
    Ok(folder.at(path.trim()).shown())
}

/// Records every file in the folder (ignored files aside) as a git tree, without a commit and
/// without touching the user's staging area.
async fn snapshot(folder: &Place) -> Result<String, String> {
    let index = index_path(folder).await?;
    if let Place::Here(_) = folder {
        clear_stale_lock(Path::new(&index), STALE_LOCK);
    }
    match snapshot_with(folder, &index).await {
        Err(e) if matches!(folder, Place::Here(_)) && e.contains(LOCK_FILE) => {
            // A git of ours may still be working; give it a moment, then take the lock if it is
            // an old one, and try once more.
            tokio::time::sleep(LOCK_WAIT).await;
            clear_stale_lock(Path::new(&index), STALE_LOCK);
            snapshot_with(folder, &index).await
        }
        done => done,
    }
}

/// A checkpoint index lock older than this was left by a git that was killed: no git holds a
/// lock for minutes.
const STALE_LOCK: Duration = Duration::from_secs(120);
const LOCK_WAIT: Duration = Duration::from_secs(2);
const LOCK_FILE: &str = "sweatshop-checkpoint-index.lock";

/// Deletes the checkpoint index's own lock when it is older than `max_age`. Only that file:
/// the repository's `index.lock` and every other lock are left alone.
fn clear_stale_lock(index: &Path, max_age: Duration) {
    let lock = PathBuf::from(format!("{}.lock", index.display()));
    if lock.file_name().is_none_or(|n| n != LOCK_FILE) {
        return;
    }
    let old = lock
        .metadata()
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.elapsed().ok())
        .is_some_and(|age| age >= max_age);
    if old {
        let _ = std::fs::remove_file(lock);
    }
}

async fn snapshot_with(folder: &Place, index: &str) -> Result<String, String> {
    let index = Some(index);
    // Starting from HEAD makes `add` quick; a repository without commits starts empty.
    if git(folder, &["read-tree", "HEAD"], index).await.is_err() {
        git(folder, &["read-tree", "--empty"], index).await?;
    }
    git(folder, &["add", "-A"], index).await?;
    let tree = git(folder, &["write-tree"], index).await?;
    Ok(tree.trim().to_owned())
}

/// A checkpoint before an order: None when the folder isn't a git repository.
#[tauri::command]
pub async fn git_checkpoint(
    folder: String,
    machine: Option<Machine>,
) -> Result<Option<String>, String> {
    let folder = Place::open(&folder, machine)?;
    let Some(top) = top_level(&folder).await else {
        return Ok(None);
    };
    snapshot(&top).await.map(Some)
}

fn check_tree(tree: &str) -> Result<(), String> {
    let ok = TREE_LEN.contains(&tree.len()) && tree.chars().all(|c| c.is_ascii_hexdigit());
    validate::check(ok, || "that isn't a checkpoint".into())
}

/// A path git reported, kept only if it stays inside the folder.
fn inside(folder: &Path, relative: &str) -> Option<PathBuf> {
    safe_relative(relative).then(|| folder.join(relative))
}

/// `git diff --name-status -z` between two trees.
async fn diff_names(top: &Place, from: &str, to: &str) -> Result<String, String> {
    let args = ["diff", "--name-status", "--no-renames", "-z", from, to];
    git(top, &args, None).await
}

/// The (status, path) pairs of `git diff --name-status -z`.
fn name_status(text: &str) -> impl Iterator<Item = (&str, &str)> {
    let mut fields = text.split('\0').filter(|f| !f.is_empty());
    std::iter::from_fn(move || Some((fields.next()?, fields.next()?)))
}

/// What changed between two trees: files to put back, and files that are new and go.
fn changes(listed: &str) -> (Vec<String>, Vec<String>) {
    let (remove, restore): (Vec<_>, Vec<_>) =
        name_status(listed).partition(|(status, _)| status.starts_with('A'));
    let paths = |pairs: Vec<(&str, &str)>| pairs.into_iter().map(|(_, p)| p.to_owned()).collect();
    (paths(restore), paths(remove))
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Scrapped {
    restored: usize,
    removed: usize,
    /// The files as they were just before the scrap, in case it was a mistake.
    backup: String,
}

/// Puts every file back the way the checkpoint recorded it; files made since are deleted.
#[tauri::command]
pub async fn git_scrap(
    folder: String,
    tree: String,
    machine: Option<Machine>,
) -> Result<Scrapped, String> {
    check_tree(&tree)?;
    let folder = repo_top(&folder, machine).await?;
    let backup = snapshot(&folder).await?;
    let (restore, remove) = changes(&diff_names(&folder, &tree, &backup).await?);
    if !restore.is_empty() {
        restore_files(&folder, &tree, &restore).await?;
    }
    let removed = remove_new(&folder, &remove).await?;
    Ok(Scrapped {
        restored: restore.len(),
        removed,
        backup,
    })
}

/// Writes the files as `tree` has them, through Sweatshop's own index.
async fn restore_files(folder: &Place, tree: &str, paths: &[String]) -> Result<(), String> {
    let index = index_path(folder).await?;
    let index = Some(index.as_str());
    git(folder, &["read-tree", tree], index).await?;
    let mut args = vec!["checkout-index", "-f", "--"];
    args.extend(paths.iter().map(String::as_str));
    git(folder, &args, index).await?;
    Ok(())
}

/// Deletes the files an order made, and returns how many went.
async fn remove_new(folder: &Place, paths: &[String]) -> Result<usize, String> {
    let paths: Vec<&str> = paths
        .iter()
        .map(String::as_str)
        .filter(|p| safe_relative(p))
        .collect();
    match folder {
        Place::Here(top) => remove_here(top, &paths),
        Place::There(_, _) if paths.is_empty() => Ok(0),
        Place::There(machine, top) => remove_there(machine, top, &paths).await,
    }
}

fn remove_here(top: &Path, paths: &[&str]) -> Result<usize, String> {
    let mut removed = 0;
    for path in paths.iter().filter_map(|p| inside(top, p)) {
        match std::fs::remove_file(&path) {
            Ok(()) => removed += 1,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(format!("couldn't delete {}: {e}", path.display())),
        }
    }
    Ok(removed)
}

async fn remove_there(machine: &Machine, top: &str, paths: &[&str]) -> Result<usize, String> {
    let script = remote::in_dir(
        top,
        &format!(
            "n=0; for f in {}; do if [ -e \"$f\" ] || [ -L \"$f\" ]; then rm -f -- \"$f\" && n=$((n+1)); fi; done; echo $n",
            quote_all(paths)
        ),
    );
    let ran = remote::run_ok(machine, &script, None, REMOTE_GIT_LIMIT).await?;
    ran.text()
        .trim()
        .parse()
        .map_err(|_| "couldn't tell how many files were deleted".to_owned())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Changed {
    /// The repository's top folder, which the paths start from.
    top: String,
    files: Vec<ChangedFile>,
    /// More files changed than are listed.
    more: bool,
    /// The files as the order left them, so each file's diff can be shown later even after
    /// more work changes them again.
    after: String,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ChangedFile {
    path: String,
    /// Deleted by the order, so there is nothing to download.
    gone: bool,
    /// Made by the order.
    new: bool,
    /// Lines added and removed; None for a binary file.
    added: Option<u32>,
    removed: Option<u32>,
}

type LineCounts = (Option<u32>, Option<u32>);

/// Lines added and removed per path, from `git diff --numstat -z` (renames are off, so each
/// entry is "added<TAB>removed<TAB>path"). A binary file shows "-" for both.
fn line_counts(numstat: &str) -> HashMap<&str, LineCounts> {
    numstat
        .split('\0')
        .filter_map(|entry| {
            let mut parts = entry.trim_start_matches('\n').splitn(3, '\t');
            let (added, removed, path) = (parts.next()?, parts.next()?, parts.next()?);
            Some((path, (added.parse().ok(), removed.parse().ok())))
        })
        .collect()
}

/// The files from `git diff --name-status -z`, with their line counts.
fn changed_files(listed: &str, numstat: &str) -> Vec<ChangedFile> {
    let counts = line_counts(numstat);
    name_status(listed)
        .map(|(status, path)| {
            let (added, removed) = counts.get(path).copied().unwrap_or((None, None));
            ChangedFile {
                path: path.to_owned(),
                gone: status.starts_with('D'),
                new: status.starts_with('A'),
                added,
                removed,
            }
        })
        .collect()
}

/// The files an order changed: everything that differs from the checkpoint taken before it.
#[tauri::command]
pub async fn git_changed(
    folder: String,
    tree: String,
    machine: Option<Machine>,
) -> Result<Changed, String> {
    check_tree(&tree)?;
    let top = repo_top(&folder, machine).await?;
    let now = snapshot(&top).await?;
    let listed = diff_names(&top, &tree, &now).await?;
    let numstat = git(
        &top,
        &["diff", "--numstat", "--no-renames", "-z", &tree, &now],
        None,
    )
    .await?;
    let mut files = changed_files(&listed, &numstat);
    let more = files.len() > MAX_CHANGED;
    files.truncate(MAX_CHANGED);
    Ok(Changed {
        top: top.shown(),
        files,
        more,
        after: now,
    })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileDiff {
    /// The unified diff, from its first "@@" line.
    text: String,
    binary: bool,
    /// The diff was longer than MAX_DIFF_BYTES and ends early.
    cut: bool,
}

/// Keeps the hunks of a `git diff` and drops the header above the first "@@".
fn hunks_only(diff: &str) -> (String, bool) {
    let binary = diff.lines().any(|l| l.starts_with("Binary files "));
    let start = diff.find("\n@@").map(|i| i + 1).unwrap_or(diff.len());
    (diff[start..].to_owned(), binary)
}

/// Cuts text at the last whole line under `max` bytes.
fn cut_lines(text: String, max: usize) -> (String, bool) {
    if text.len() <= max {
        return (text, false);
    }
    let mut end = max;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    let end = text[..end].rfind('\n').map(|i| i + 1).unwrap_or(end);
    (text[..end].to_owned(), true)
}

/// git's error for a tree that has been garbage-collected, said so the boss understands.
fn gone_checkpoint(e: String) -> String {
    let gone = ["bad object", "unknown revision", "bad revision"];
    if gone.iter().any(|g| e.contains(g)) {
        "This change is no longer in the repository: git has cleaned it up.".to_owned()
    } else {
        e
    }
}

/// One file's changes between two checkpoints, for the chat to show line by line.
#[tauri::command]
pub async fn git_file_diff(
    folder: String,
    from: String,
    to: String,
    path: String,
    machine: Option<Machine>,
) -> Result<FileDiff, String> {
    check_tree(&from)?;
    check_tree(&to)?;
    if !safe_relative(&path) {
        return Err("that path isn't inside the project".into());
    }
    let top = repo_top(&folder, machine).await?;
    // No external diff tools or text converters: the repository's settings must not run programs.
    let args = [
        "diff",
        "--no-color",
        "--no-ext-diff",
        "--no-textconv",
        "--no-renames",
        "-U3",
        &from,
        &to,
        "--",
        &path,
    ];
    let diff = git(&top, &args, None).await.map_err(gone_checkpoint)?;
    let (text, binary) = hunks_only(&diff);
    let (text, cut) = cut_lines(text, MAX_DIFF_BYTES);
    Ok(FileDiff { text, binary, cut })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_an_old_checkpoint_lock_is_cleared() {
        let dir = std::env::temp_dir().join(format!("sweat-lock-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let index = dir.join(CHECKPOINT_INDEX);
        let lock = dir.join(LOCK_FILE);
        let real = dir.join("index.lock");
        std::fs::write(&lock, "").unwrap();
        std::fs::write(&real, "").unwrap();

        clear_stale_lock(&index, Duration::from_secs(3600));
        assert!(lock.exists(), "a fresh lock may belong to a running git");

        clear_stale_lock(&index, Duration::ZERO);
        assert!(!lock.exists());
        assert!(real.exists(), "index.lock is never touched");

        let other = dir.join("some-other-index");
        std::fs::write(dir.join("some-other-index.lock"), "").unwrap();
        clear_stale_lock(&other, Duration::ZERO);
        assert!(dir.join("some-other-index.lock").exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn branch_names_reject_flags_and_spaces() {
        assert!(check_branch("sweat/fix-export").is_ok());
        assert!(check_branch("--force").is_err());
        assert!(check_branch("a b").is_err());
        assert!(check_branch("x;rm").is_err());
    }

    #[test]
    fn worktrees_sit_beside_the_project() {
        let path = worktree_path(&Place::Here(PathBuf::from("/home/me/dev/app")), "sweat/fix");
        assert_eq!(
            path.shown(),
            Path::new("/home/me/dev/app.worktrees/sweat-fix").to_string_lossy()
        );
        let far = Place::There(
            Machine {
                host: "pi".into(),
                port: None,
            },
            "/srv/app".into(),
        );
        assert_eq!(
            worktree_path(&far, "sweat/fix").shown(),
            "/srv/app.worktrees/sweat-fix"
        );
    }

    #[test]
    fn new_files_go_and_the_rest_come_back() {
        let (restore, remove) = changes("M\0src/a.ts\0A\0new.txt\0D\0gone.md\0");
        assert_eq!(restore, vec!["src/a.ts", "gone.md"]);
        assert_eq!(remove, vec!["new.txt"]);
    }

    #[test]
    fn changed_files_carry_their_line_counts() {
        let files = changed_files(
            "M\0src/a.ts\0A\0logo.png\0D\0old.md\0",
            "3\t1\tsrc/a.ts\0-\t-\tlogo.png\0\x30\t9\told.md\0",
        );
        assert_eq!(
            files,
            vec![
                ChangedFile {
                    path: "src/a.ts".into(),
                    gone: false,
                    new: false,
                    added: Some(3),
                    removed: Some(1)
                },
                ChangedFile {
                    path: "logo.png".into(),
                    gone: false,
                    new: true,
                    added: None,
                    removed: None
                },
                ChangedFile {
                    path: "old.md".into(),
                    gone: true,
                    new: false,
                    added: Some(0),
                    removed: Some(9)
                },
            ]
        );
    }

    #[test]
    fn a_diff_keeps_its_hunks_and_is_cut_on_a_line() {
        let (text, binary) =
            hunks_only("diff --git a/x b/x\nindex 1..2\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n");
        assert_eq!(text, "@@ -1 +1 @@\n-a\n+b\n");
        assert!(!binary);
        assert!(hunks_only("diff --git a/p b/p\nBinary files a/p and b/p differ\n").1);
        let (cut, was_cut) = cut_lines("one\ntwo\nthree\n".into(), 9);
        assert_eq!(cut, "one\ntwo\n");
        assert!(was_cut);
    }

    #[test]
    fn paths_that_climb_out_are_dropped() {
        let root = Path::new("/p");
        assert!(inside(root, "../etc/passwd").is_none());
        assert!(inside(root, "/etc/passwd").is_none());
        assert_eq!(inside(root, "src/a.ts"), Some(PathBuf::from("/p/src/a.ts")));
    }

    #[test]
    fn far_git_is_quoted_and_never_prompts() {
        assert_eq!(
            git_script("/srv/it's", &["log", "a b"], Some("/x/i")),
            r"cd '/srv/it'\''s' || exit 97; GIT_TERMINAL_PROMPT=0 GIT_EDITOR=true GIT_INDEX_FILE='/x/i' git 'log' 'a b'"
        );
    }

    #[test]
    fn checkpoints_are_hex() {
        assert!(check_tree("4b825dc642cb6eb9a060e54bf8d69288fbee4904").is_ok());
        assert!(check_tree("HEAD; rm").is_err());
    }

    /// The whole round trip on a real repository: change, add and delete files, then scrap.
    #[tokio::test]
    async fn scrap_puts_the_folder_back() {
        let dir = std::env::temp_dir().join(format!("sweatshop-git-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let folder = dir.to_string_lossy().into_owned();
        git(&Place::Here(dir.clone()), &["init", "-q"], None)
            .await
            .unwrap();
        std::fs::write(dir.join("keep.txt"), "one\n").unwrap();
        std::fs::write(dir.join("doomed.txt"), "bye\n").unwrap();

        let tree = git_checkpoint(folder.clone(), None).await.unwrap().unwrap();
        std::fs::write(dir.join("keep.txt"), "changed\n").unwrap();
        std::fs::remove_file(dir.join("doomed.txt")).unwrap();
        std::fs::write(dir.join("new.txt"), "fresh\n").unwrap();

        let changed = git_changed(folder.clone(), tree.clone(), None)
            .await
            .unwrap();
        let mut names: Vec<_> = changed
            .files
            .iter()
            .map(|f| (f.path.as_str(), f.gone))
            .collect();
        names.sort();
        assert_eq!(
            names,
            [
                ("doomed.txt", true),
                ("keep.txt", false),
                ("new.txt", false)
            ]
        );

        let done = git_scrap(folder, tree, None).await.unwrap();
        assert_eq!((done.restored, done.removed), (2, 1));
        assert_eq!(
            std::fs::read_to_string(dir.join("keep.txt")).unwrap(),
            "one\n"
        );
        assert!(dir.join("doomed.txt").exists());
        assert!(!dir.join("new.txt").exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
