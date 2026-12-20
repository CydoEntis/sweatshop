//! Getting a project's git branch ready before the foreman starts, and the checkpoints that
//! let `/scrap` put the files back the way they were before an order.

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::Manager;

use crate::agents::programs;
use crate::projects::place::{Place, safe_relative};
use crate::remote::{self, Machine, quote};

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

/// Runs git in the place's folder, on whichever machine it lives.
async fn git(place: &Place, args: &[&str], index: Option<&str>) -> Result<String, String> {
    match place {
        Place::Here(folder) => git_here(folder, args, index.map(Path::new)).await,
        Place::There(machine, dir) => {
            let words = args.iter().map(|a| quote(a)).collect::<Vec<_>>().join(" ");
            let index = index
                .map(|i| format!("GIT_INDEX_FILE={} ", quote(i)))
                .unwrap_or_default();
            let script = format!(
                "cd {} || exit 97; GIT_TERMINAL_PROMPT=0 GIT_EDITOR=true {index}git {words}",
                quote(dir)
            );
            remote::run_ok(machine, &script, None, REMOTE_GIT_LIMIT)
                .await
                .map(|ran| ran.text())
                .map_err(|e| format!("git {} failed: {e}", args.first().unwrap_or(&"")))
        }
    }
}

async fn git_here(folder: &Path, args: &[&str], index: Option<&Path>) -> Result<String, String> {
    let program = programs::find("git").ok_or("git isn't installed or isn't on PATH")?;
    let mut cmd = programs::command(&program);
    cmd.current_dir(folder)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        // Never stop to ask for a password or an editor: there is no terminal to answer.
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_EDITOR", "true");
    if let Some(index) = index {
        cmd.env("GIT_INDEX_FILE", index);
    }
    let out = cmd
        .output()
        .await
        .map_err(|e| format!("couldn't run git: {e}"))?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    } else {
        let err = String::from_utf8_lossy(&out.stderr);
        Err(format!(
            "git {} failed: {}",
            args.first().unwrap_or(&""),
            programs::tail(err.trim(), 400)
        ))
    }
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
    let branch = git(&folder, &["rev-parse", "--abbrev-ref", "HEAD"], None)
        .await
        .ok()
        .map(|b| b.trim().to_owned())
        .filter(|b| !b.is_empty() && b != "HEAD");
    let listed = git(
        &folder,
        &[
            "branch",
            "--format=%(refname:short)",
            "--sort=-committerdate",
        ],
        None,
    )
    .await
    .unwrap_or_default();
    let branches = listed
        .lines()
        .map(str::trim)
        .filter(|b| !b.is_empty())
        .take(MAX_BRANCHES_LISTED)
        .map(str::to_owned)
        .collect();
    Ok(GitInfo {
        is_repo: true,
        branch,
        branches,
    })
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum BranchMode {
    New,
    Existing,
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
    let ok = !name.is_empty()
        && name.len() <= MAX_BRANCH
        && !name.starts_with('-')
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '/'));
    if ok {
        Ok(())
    } else {
        Err(format!("{name:?} isn't a branch name Sweatshop can use"))
    }
}

/// `~/dev/app` on branch `sweat/fix` works in `~/dev/app.worktrees/sweat-fix`.
pub fn worktree_path(folder: &Place, branch: &str) -> Place {
    let (name, parent) = folder.split();
    parent
        .at(&format!("{name}.worktrees"))
        .at(&branch.replace('/', "-"))
}

/// Whether anything is at the place already.
async fn exists(place: &Place) -> Result<bool, String> {
    match place {
        Place::Here(path) => Ok(path.exists()),
        Place::There(machine, path) => {
            let ran = remote::run(
                machine,
                &format!("[ -e {} ]", quote(path)),
                None,
                remote::QUICK,
            )
            .await?;
            match ran.code {
                Some(0) => Ok(true),
                Some(1) => Ok(false),
                _ => Err(remote::explain(&ran.err, &machine.host)),
            }
        }
    }
}

/// Puts the project on the branch the boss picked, in a worktree if asked, before the first order.
#[tauri::command]
pub async fn git_prepare(prepare: Prepare) -> Result<Prepared, String> {
    let folder = Place::open(&prepare.folder, prepare.machine.clone())?;
    let branch = prepare.branch.trim();
    check_branch(branch)?;
    git(&folder, &["check-ref-format", "--branch", branch], None).await?;

    let mut notes = Vec::new();
    if prepare.mode == BranchMode::Existing && prepare.pull {
        match git(&folder, &["fetch", "--prune"], None).await {
            Ok(_) => notes.push("fetched".to_owned()),
            Err(e) => notes.push(format!("couldn't fetch ({e})")),
        }
    }
    let workdir = if prepare.worktree {
        let path = worktree_path(&folder, branch);
        let target = path.shown();
        if exists(&path).await? {
            return Err(format!("{target} already exists"));
        }
        match prepare.mode {
            BranchMode::New => {
                git(&folder, &["worktree", "add", "-b", branch, &target], None).await?
            }
            BranchMode::Existing => {
                git(&folder, &["worktree", "add", &target, branch], None).await?
            }
        };
        notes.push(format!("worktree at {target}"));
        path
    } else {
        match prepare.mode {
            BranchMode::New => git(&folder, &["switch", "-c", branch], None).await?,
            BranchMode::Existing => git(&folder, &["switch", branch], None).await?,
        };
        folder.clone()
    };
    if prepare.mode == BranchMode::Existing && prepare.pull {
        // A branch with no upstream can't pull; that's worth a note, not a failed start.
        match git(&workdir, &["pull", "--ff-only"], None).await {
            Ok(_) => notes.push("pulled latest".to_owned()),
            Err(e) => notes.push(format!("couldn't pull ({e})")),
        }
    }
    let what = match prepare.mode {
        BranchMode::New => format!("new branch {branch}"),
        BranchMode::Existing => format!("branch {branch}"),
    };
    let note = std::iter::once(what)
        .chain(notes)
        .collect::<Vec<_>>()
        .join(" · ");
    Ok(Prepared {
        folder: workdir.shown(),
        note,
    })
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
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("no data folder for Sweatshop: {e}"))?
        .join("scratch");
    std::fs::create_dir_all(&dir).map_err(|e| format!("couldn't make {}: {e}", dir.display()))?;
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
    // Starting from HEAD makes `add` quick; a repository without commits starts empty.
    if git(folder, &["read-tree", "HEAD"], Some(index.as_str()))
        .await
        .is_err()
    {
        git(folder, &["read-tree", "--empty"], Some(index.as_str())).await?;
    }
    git(folder, &["add", "-A"], Some(index.as_str())).await?;
    let tree = git(folder, &["write-tree"], Some(index.as_str())).await?;
    Ok(tree.trim().to_owned())
}

/// The repository's top folder: git reports paths from there, and a foreman in a subfolder
/// can still change files above it.
async fn top_level(folder: &Place) -> Option<Place> {
    let top = git(folder, &["rev-parse", "--show-toplevel"], None)
        .await
        .ok()?;
    Some(folder.with_path(top.trim()))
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
    if (4..=64).contains(&tree.len()) && tree.chars().all(|c| c.is_ascii_hexdigit()) {
        Ok(())
    } else {
        Err("that isn't a checkpoint".into())
    }
}

/// A path git reported, kept only if it stays inside the folder.
fn inside(folder: &Path, relative: &str) -> Option<PathBuf> {
    safe_relative(relative).then(|| folder.join(relative))
}

/// What changed between two trees: files to put back, and files that are new and go.
fn changes(name_status: &str) -> (Vec<String>, Vec<String>) {
    let mut restore = Vec::new();
    let mut remove = Vec::new();
    let mut fields = name_status.split('\0').filter(|f| !f.is_empty());
    while let (Some(status), Some(path)) = (fields.next(), fields.next()) {
        if status.starts_with('A') {
            remove.push(path.to_owned());
        } else {
            restore.push(path.to_owned());
        }
    }
    (restore, remove)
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
    let folder = top_level(&Place::open(&folder, machine)?)
        .await
        .ok_or("this folder isn't a git repository any more")?;
    let backup = snapshot(&folder).await?;
    let listed = git(
        &folder,
        &[
            "diff",
            "--name-status",
            "--no-renames",
            "-z",
            &tree,
            &backup,
        ],
        None,
    )
    .await?;
    let (restore, remove) = changes(&listed);
    if !restore.is_empty() {
        let index = index_path(&folder).await?;
        git(&folder, &["read-tree", &tree], Some(index.as_str())).await?;
        let mut args = vec!["checkout-index", "-f", "--"];
        args.extend(restore.iter().map(String::as_str));
        git(&folder, &args, Some(index.as_str())).await?;
    }
    let removed = remove_new(&folder, &remove).await?;
    Ok(Scrapped {
        restored: restore.len(),
        removed,
        backup,
    })
}

/// Deletes the files an order made, and returns how many went.
async fn remove_new(folder: &Place, paths: &[String]) -> Result<usize, String> {
    let paths: Vec<&String> = paths.iter().filter(|p| safe_relative(p)).collect();
    match folder {
        Place::Here(top) => {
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
        Place::There(machine, top) => {
            if paths.is_empty() {
                return Ok(0);
            }
            let words = paths.iter().map(|p| quote(p)).collect::<Vec<_>>().join(" ");
            let script = format!(
                "cd {} || exit 97; n=0; for f in {words}; do if [ -e \"$f\" ] || [ -L \"$f\" ]; then rm -f -- \"$f\" && n=$((n+1)); fi; done; echo $n",
                quote(top)
            );
            let ran = remote::run_ok(machine, &script, None, REMOTE_GIT_LIMIT).await?;
            ran.text()
                .trim()
                .parse()
                .map_err(|_| "couldn't tell how many files were deleted".to_owned())
        }
    }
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

/// Lines added and removed per path, from `git diff --numstat -z` (renames are off, so each
/// entry is "added<TAB>removed<TAB>path"). A binary file shows "-" for both.
fn line_counts(numstat: &str) -> std::collections::HashMap<&str, (Option<u32>, Option<u32>)> {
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
fn changed_files(name_status: &str, numstat: &str) -> Vec<ChangedFile> {
    let counts = line_counts(numstat);
    let mut fields = name_status.split('\0').filter(|f| !f.is_empty());
    let mut files = Vec::new();
    while let (Some(status), Some(path)) = (fields.next(), fields.next()) {
        let (added, removed) = counts.get(path).copied().unwrap_or((None, None));
        files.push(ChangedFile {
            path: path.to_owned(),
            gone: status.starts_with('D'),
            new: status.starts_with('A'),
            added,
            removed,
        });
    }
    files
}

/// The files an order changed: everything that differs from the checkpoint taken before it.
#[tauri::command]
pub async fn git_changed(
    folder: String,
    tree: String,
    machine: Option<Machine>,
) -> Result<Changed, String> {
    check_tree(&tree)?;
    let top = top_level(&Place::open(&folder, machine)?)
        .await
        .ok_or("this folder isn't a git repository any more")?;
    let now = snapshot(&top).await?;
    let listed = git(
        &top,
        &["diff", "--name-status", "--no-renames", "-z", &tree, &now],
        None,
    )
    .await?;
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
    let top = top_level(&Place::open(&folder, machine)?)
        .await
        .ok_or("this folder isn't a git repository any more")?;
    // No external diff tools or text converters: the repository's settings must not run programs.
    let diff = git(
        &top,
        &[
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
        ],
        None,
    )
    .await
    .map_err(|e| {
        if e.contains("bad object") || e.contains("unknown revision") || e.contains("bad revision")
        {
            "This change is no longer in the repository: git has cleaned it up.".to_owned()
        } else {
            e
        }
    })?;
    let (text, binary) = hunks_only(&diff);
    let (text, cut) = cut_lines(text, MAX_DIFF_BYTES);
    Ok(FileDiff { text, binary, cut })
}

#[cfg(test)]
mod tests {
    use super::*;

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
