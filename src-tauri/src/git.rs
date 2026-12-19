//! Getting a project's git branch ready before the foreman starts, and the checkpoints that
//! let `/scrap` put the files back the way they were before an order.

use std::path::{Component, Path, PathBuf};
use std::process::Stdio;

use serde::{Deserialize, Serialize};
use tauri::Manager;

use crate::claude::check_folder;
use crate::programs;

const MAX_BRANCH: usize = 200;
/// Where Sweatshop keeps its own index, so the user's staging area is never touched.
const CHECKPOINT_INDEX: &str = "sweatshop-checkpoint-index";
const MAX_BRANCHES_LISTED: usize = 40;

async fn git(folder: &Path, args: &[&str], index: Option<&Path>) -> Result<String, String> {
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
pub async fn git_info(folder: String) -> Result<GitInfo, String> {
    let folder = check_folder(&folder)?;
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
pub fn worktree_path(folder: &Path, branch: &str) -> PathBuf {
    let name = folder
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "project".into());
    let parent = folder.parent().unwrap_or(folder);
    parent
        .join(format!("{name}.worktrees"))
        .join(branch.replace('/', "-"))
}

/// Puts the project on the branch the boss picked, in a worktree if asked, before the first order.
#[tauri::command]
pub async fn git_prepare(prepare: Prepare) -> Result<Prepared, String> {
    let folder = check_folder(&prepare.folder)?;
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
        if path.exists() {
            return Err(format!("{} already exists", path.display()));
        }
        let target = path.to_string_lossy().into_owned();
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
        folder: workdir.to_string_lossy().into_owned(),
        note,
    })
}

/// A folder for "No project" chats, inside Sweatshop's own data folder.
#[tauri::command]
pub fn scratch_dir(app: tauri::AppHandle) -> Result<String, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("no data folder for Sweatshop: {e}"))?
        .join("scratch");
    std::fs::create_dir_all(&dir).map_err(|e| format!("couldn't make {}: {e}", dir.display()))?;
    Ok(dir.to_string_lossy().into_owned())
}

async fn index_path(folder: &Path) -> Result<PathBuf, String> {
    let path = git(folder, &["rev-parse", "--git-path", CHECKPOINT_INDEX], None).await?;
    Ok(folder.join(path.trim()))
}

/// Records every file in the folder (ignored files aside) as a git tree, without a commit and
/// without touching the user's staging area.
async fn snapshot(folder: &Path) -> Result<String, String> {
    let index = index_path(folder).await?;
    // Starting from HEAD makes `add` quick; a repository without commits starts empty.
    if git(folder, &["read-tree", "HEAD"], Some(&index))
        .await
        .is_err()
    {
        git(folder, &["read-tree", "--empty"], Some(&index)).await?;
    }
    git(folder, &["add", "-A"], Some(&index)).await?;
    let tree = git(folder, &["write-tree"], Some(&index)).await?;
    Ok(tree.trim().to_owned())
}

/// The repository's top folder: git reports paths from there, and a foreman in a subfolder
/// can still change files above it.
async fn top_level(folder: &Path) -> Option<PathBuf> {
    let top = git(folder, &["rev-parse", "--show-toplevel"], None)
        .await
        .ok()?;
    Some(PathBuf::from(top.trim()))
}

/// A checkpoint before an order: None when the folder isn't a git repository.
#[tauri::command]
pub async fn git_checkpoint(folder: String) -> Result<Option<String>, String> {
    let folder = check_folder(&folder)?;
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
    let rel = Path::new(relative);
    let safe = rel
        .components()
        .all(|c| matches!(c, Component::Normal(_) | Component::CurDir));
    safe.then(|| folder.join(rel))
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
pub async fn git_scrap(folder: String, tree: String) -> Result<Scrapped, String> {
    check_tree(&tree)?;
    let folder = top_level(&check_folder(&folder)?)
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
        git(&folder, &["read-tree", &tree], Some(&index)).await?;
        let mut args = vec!["checkout-index", "-f", "--"];
        args.extend(restore.iter().map(String::as_str));
        git(&folder, &args, Some(&index)).await?;
    }
    let mut removed = 0;
    for path in remove.iter().filter_map(|p| inside(&folder, p)) {
        match std::fs::remove_file(&path) {
            Ok(()) => removed += 1,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(format!("couldn't delete {}: {e}", path.display())),
        }
    }
    Ok(Scrapped {
        restored: restore.len(),
        removed,
        backup,
    })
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
        let path = worktree_path(Path::new("/home/me/dev/app"), "sweat/fix");
        assert_eq!(path, Path::new("/home/me/dev/app.worktrees/sweat-fix"));
    }

    #[test]
    fn new_files_go_and_the_rest_come_back() {
        let (restore, remove) = changes("M\0src/a.ts\0A\0new.txt\0D\0gone.md\0");
        assert_eq!(restore, vec!["src/a.ts", "gone.md"]);
        assert_eq!(remove, vec!["new.txt"]);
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
        git(&dir, &["init", "-q"], None).await.unwrap();
        std::fs::write(dir.join("keep.txt"), "one\n").unwrap();
        std::fs::write(dir.join("doomed.txt"), "bye\n").unwrap();

        let tree = git_checkpoint(folder.clone()).await.unwrap().unwrap();
        std::fs::write(dir.join("keep.txt"), "changed\n").unwrap();
        std::fs::remove_file(dir.join("doomed.txt")).unwrap();
        std::fs::write(dir.join("new.txt"), "fresh\n").unwrap();

        let done = git_scrap(folder, tree).await.unwrap();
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
