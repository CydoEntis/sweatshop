//! What Sweatshop keeps about the factory in its own data folder, apart from the repos'
//! `.factory` files: which repos have a factory and who works them, whether the floor is
//! paused, and each job's runs.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::agents::events::Effort;
use crate::factory::job::JOB_FILE;
use crate::service::Provider;

const FOLDER: &str = "factory";
const REPOS_FILE: &str = "repos.json";
const FLOOR_FILE: &str = "floor.json";
/// Sweatshop's own notes on a job, beside its job.json; Maiker Factory ignores the file.
pub const RUNS_FILE: &str = "sweatshop.json";
/// The budget counts what the floor spent over the last day, not since midnight: the service
/// doesn't know the user's time zone.
const DAY_S: u64 = 24 * 60 * 60;

/// A repo with a factory, and the agent that works its stations.
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RepoSettings {
    pub path: String,
    pub provider: Provider,
    #[serde(default)]
    pub model: Option<String>,
    #[serde(default)]
    pub effort: Option<Effort>,
    /// More commands the builder may run on its own, beside the checks.
    #[serde(default)]
    pub allow: Vec<String>,
}

/// The whole floor's switches.
#[derive(Clone, Debug, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Floor {
    pub paused: bool,
    /// Seconds since 1970 when work may start again after a usage limit.
    #[serde(default)]
    pub waiting_until: Option<u64>,
    #[serde(default)]
    pub waiting_why: Option<String>,
    /// Tokens the floor may spend in a day; it holds every job once they're spent.
    #[serde(default)]
    pub budget: Option<u64>,
}

impl Floor {
    pub fn waiting(&self) -> bool {
        self.waiting_until.is_some_and(|t| t > now())
    }
}

/// One station's run, so the floor can open its chat.
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Run {
    pub label: String,
    pub run_id: String,
    pub provider: Provider,
    pub started: u64,
    /// Filled in when the run ends.
    #[serde(default)]
    pub tokens: u64,
}

#[derive(Clone, Debug, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct JobNotes {
    /// Why the job stopped, until the user tries it again.
    #[serde(default)]
    pub stalled: Option<String>,
    #[serde(default)]
    pub runs: Vec<Run>,
    /// When the job shipped or was closed.
    #[serde(default)]
    pub finished: Option<u64>,
    /// Rounds the user has already seen: sending a job back gives it a fresh round cap.
    #[serde(default)]
    pub rounds_seen: u32,
}

pub fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

fn folder(data: &Path) -> PathBuf {
    data.join(FOLDER)
}

fn read<T: for<'de> Deserialize<'de> + Default>(path: &Path) -> Result<T, String> {
    match fs::read_to_string(path) {
        Ok(text) => serde_json::from_str(&text)
            .map_err(|e| format!("{} can't be read: {e}", path.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(T::default()),
        Err(e) => Err(format!("couldn't read {}: {e}", path.display())),
    }
}

/// Writes through a temporary file, so a reader never sees half of it.
fn write<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| format!("couldn't make {}: {e}", dir.display()))?;
    }
    let text = serde_json::to_string_pretty(value).map_err(|e| e.to_string())? + "\n";
    let tmp = path.with_extension(format!("{}.tmp", std::process::id()));
    fs::write(&tmp, text)
        .and_then(|()| fs::rename(&tmp, path))
        .map_err(|e| {
            let _ = fs::remove_file(&tmp);
            format!("couldn't save {}: {e}", path.display())
        })
}

pub fn repos(data: &Path) -> Result<Vec<RepoSettings>, String> {
    read(&folder(data).join(REPOS_FILE))
}

/// Adds the repo, or replaces its settings.
pub fn save_repo(data: &Path, repo: RepoSettings) -> Result<(), String> {
    let mut all = repos(data)?;
    all.retain(|r| r.path != repo.path);
    all.push(repo);
    write(&folder(data).join(REPOS_FILE), &all)
}

pub fn remove_repo(data: &Path, path: &str) -> Result<(), String> {
    let mut all = repos(data)?;
    all.retain(|r| r.path != path);
    write(&folder(data).join(REPOS_FILE), &all)
}

pub fn floor(data: &Path) -> Result<Floor, String> {
    read(&folder(data).join(FLOOR_FILE))
}

pub fn save_floor(data: &Path, floor: &Floor) -> Result<(), String> {
    write(&folder(data).join(FLOOR_FILE), floor)
}

pub fn notes(job_dir: &Path) -> JobNotes {
    read(&job_dir.join(RUNS_FILE)).unwrap_or_default()
}

pub fn change_notes(job_dir: &Path, change: impl FnOnce(&mut JobNotes)) -> Result<(), String> {
    let mut notes = notes(job_dir);
    change(&mut notes);
    write(&job_dir.join(RUNS_FILE), &notes)
}

/// Tokens spent by every job on the floor in the last day.
pub fn spent_today(data: &Path) -> Result<u64, String> {
    let since = now().saturating_sub(DAY_S);
    Ok(repos(data)?
        .iter()
        .flat_map(|r| job_dirs(&crate::factory::git::jobs_dir(Path::new(&r.path))))
        .flat_map(|dir| notes(&dir).runs)
        .filter(|run| run.started >= since)
        .map(|run| run.tokens)
        .sum())
}

/// A job folder the window named, if it belongs to a repo on the factory floor.
pub fn floor_job(data: &Path, job: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(job);
    let ours = repos(data)?.iter().any(|r| {
        path.parent() == Some(crate::factory::git::jobs_dir(Path::new(&r.path)).as_path())
    });
    if !ours || !path.join(JOB_FILE).is_file() {
        return Err(format!("{job} isn't a job on the factory floor"));
    }
    Ok(path)
}

/// The repo's job folders, oldest first.
pub fn job_dirs(jobs: &Path) -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = fs::read_dir(jobs)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.join(JOB_FILE).is_file())
        .collect();
    dirs.sort();
    dirs
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::factory::state::tests::temp;

    #[test]
    fn repos_are_kept_once_each() {
        let data = temp("settings");
        assert!(repos(&data).unwrap().is_empty());
        let repo = |model: &str| RepoSettings {
            path: "/r".into(),
            provider: Provider::Claude,
            model: Some(model.into()),
            effort: None,
            allow: vec![],
        };
        save_repo(&data, repo("a")).unwrap();
        save_repo(&data, repo("b")).unwrap();
        assert_eq!(repos(&data).unwrap(), vec![repo("b")]);
        remove_repo(&data, "/r").unwrap();
        assert!(repos(&data).unwrap().is_empty());
    }

    #[test]
    fn a_wait_ends() {
        let mut floor = Floor::default();
        assert!(!floor.waiting());
        floor.waiting_until = Some(now() + 60);
        assert!(floor.waiting());
        floor.waiting_until = Some(now() - 1);
        assert!(!floor.waiting());
    }
}
