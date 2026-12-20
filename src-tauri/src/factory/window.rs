//! The window's side of the factory: reading the floor, setting a repo up and suggesting its
//! settings. Changes to jobs go through the service, which works them (`factory_act`).

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::agents::claude;
use crate::agents::events::Effort;
use crate::factory::config;
use crate::factory::driver;
use crate::factory::git;
use crate::factory::job::{self, Job, Stage};
use crate::factory::pipeline;
use crate::factory::settings::{self, Floor, JobNotes, RepoSettings};
use crate::factory::tickets::tracker_read_tools;
use crate::projects::place::data_folder;
use crate::service::Provider;
use crate::validate;

const MAX_COMMAND: usize = 400;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Choice {
    to: Stage,
    label: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobView {
    dir: PathBuf,
    job: Option<Job>,
    /// Why job.json couldn't be read, for a broken job.
    broken: Option<String>,
    notes: JobNotes,
    /// The reviewers this job's flags call for.
    reviewers: Vec<String>,
    /// What the user can answer a job that waits on them.
    choices: Vec<Choice>,
    /// The job waits for its ticket to be pasted in.
    needs_ticket: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoView {
    settings: RepoSettings,
    name: String,
    tracker: Option<String>,
    /// Why the factory can't work this repo, until it's fixed.
    problem: Option<String>,
    jobs: Vec<JobView>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FloorView {
    floor: Floor,
    repos: Vec<RepoView>,
}

fn job_view(dir: PathBuf, pipeline: Option<&pipeline::Pipeline>) -> JobView {
    let notes = settings::notes(&dir);
    let (job, broken) = match job::load(&dir) {
        Ok(job) => (Some(job), None),
        Err(e) => (None, Some(e)),
    };
    let reviewers = match (&job, pipeline) {
        (Some(j), Some(p)) => p.reviewers_for(&j.flags).map(|r| r.name.clone()).collect(),
        _ => Vec::new(),
    };
    let waiting = job.as_ref().and_then(|j| j.needs_human.as_ref());
    let needs_ticket = waiting.is_some() && !dir.join(job::ISSUE).is_file();
    let choices = match waiting {
        Some(_) if needs_ticket => vec![Choice {
            to: Stage::Done,
            label: "Close the job",
        }],
        Some(w) => driver::options(w)
            .into_iter()
            .map(|(to, label)| Choice { to, label })
            .collect(),
        None => Vec::new(),
    };
    JobView {
        dir,
        job,
        broken,
        notes,
        reviewers,
        choices,
        needs_ticket,
    }
}

fn repo_view(repo: RepoSettings) -> RepoView {
    let root = PathBuf::from(&repo.path);
    let cfg = config::load(&root);
    let pipe = pipeline::load(&root);
    let problem = cfg.as_ref().err().or(pipe.as_ref().err()).cloned();
    let jobs = settings::job_dirs(&git::jobs_dir(&root))
        .into_iter()
        .map(|dir| job_view(dir, pipe.as_ref().ok()))
        .collect();
    RepoView {
        name: root
            .file_name()
            .map_or_else(|| repo.path.clone(), |n| n.to_string_lossy().into_owned()),
        tracker: cfg.ok().map(|c| c.tracker),
        problem,
        jobs,
        settings: repo,
    }
}

/// Every factory repo and its jobs, as the files on disk say.
#[tauri::command]
pub async fn factory_floor(app: tauri::AppHandle) -> Result<FloorView, String> {
    let data = data_folder(&app)?;
    let repos = settings::repos(&data)?.into_iter().map(repo_view).collect();
    Ok(FloorView {
        floor: settings::floor(&data)?,
        repos,
    })
}

/// One of a job's step files, for reading on the floor.
#[tauri::command]
pub async fn factory_file(
    app: tauri::AppHandle,
    job: String,
    name: String,
) -> Result<String, String> {
    let dir = settings::floor_job(&data_folder(&app)?, &job)?;
    let listed = job::load(&dir)?.files.contains(&name)
        || name.ends_with(".superseded.md") && !name.contains(['/', '\\']);
    if !listed {
        return Err(format!("{name} isn't one of this job's files"));
    }
    fs::read_to_string(dir.join(&name)).map_err(|e| format!("couldn't read {name}: {e}"))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Setup {
    repo: String,
    tracker: String,
    project: Option<String>,
    checks: Vec<String>,
    prepare: Vec<String>,
    base: Option<String>,
    concurrency: u64,
    pause_all: bool,
    protected_paths: Vec<String>,
    pr_footer: Option<String>,
    provider: Provider,
    model: Option<String>,
    effort: Option<Effort>,
    allow: Vec<String>,
}

fn commands_ok(list: &[String]) -> Result<(), String> {
    match list
        .iter()
        .find(|c| c.trim().is_empty() || c.len() > MAX_COMMAND || c.chars().any(char::is_control))
    {
        Some(bad) => Err(format!("{bad:?} can't be used as a command")),
        None => Ok(()),
    }
}

fn text_or_null(value: &Option<String>) -> Value {
    value
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map_or(Value::Null, |v| json!(v))
}

/// Sets a repo up for the factory: its settings in `.factory/local.json`, which git never
/// sees, and who works its stations in Sweatshop's own data.
#[tauri::command]
pub async fn factory_setup(app: tauri::AppHandle, setup: Setup) -> Result<(), String> {
    let repo = Path::new(&setup.repo);
    if !repo.is_dir() {
        return Err(format!("{} isn't a folder", setup.repo));
    }
    git::ensure_ignored(repo).await?;
    commands_ok(&setup.checks)?;
    commands_ok(&setup.prepare)?;
    commands_ok(&setup.allow)?;
    if let Some(model) = &setup.model {
        validate::model(model)?;
    }
    let mut values = Map::new();
    values.insert("tracker".into(), json!(setup.tracker));
    values.insert("project".into(), text_or_null(&setup.project));
    values.insert("checks".into(), json!(setup.checks));
    values.insert("prepare".into(), json!(setup.prepare));
    values.insert("base".into(), text_or_null(&setup.base));
    values.insert("concurrency".into(), json!(setup.concurrency));
    values.insert(
        "pause".into(),
        json!(if setup.pause_all { "all" } else { "high" }),
    );
    values.insert("protected_paths".into(), json!(setup.protected_paths));
    values.insert("pr_footer".into(), text_or_null(&setup.pr_footer));
    config::write_local(repo, &values)?;
    let settings = RepoSettings {
        path: setup.repo.clone(),
        provider: setup.provider,
        model: setup.model,
        effort: setup.effort,
        allow: setup.allow,
    };
    settings::save_repo(&data_folder(&app)?, settings)
}

/// Takes a repo off the floor. Its `.factory` files and jobs stay where they are.
#[tauri::command]
pub async fn factory_remove(app: tauri::AppHandle, repo: String) -> Result<(), String> {
    settings::remove_repo(&data_folder(&app)?, &repo)
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Suggested {
    checks: Vec<String>,
    prepare: Vec<String>,
    base: Option<String>,
}

/// Settings worked out from the repo's own files, for the setup screen to start from.
#[tauri::command]
pub async fn factory_suggest(repo: String) -> Result<Suggested, String> {
    let root = Path::new(&repo);
    let mut out = suggest_commands(root);
    let head = crate::factory::shell::git(
        root,
        &["symbolic-ref", "--short", "refs/remotes/origin/HEAD"],
    )
    .await;
    out.base = head
        .ok()
        .and_then(|h| h.split_once('/').map(|(_, b)| b.to_owned()));
    Ok(out)
}

fn suggest_commands(root: &Path) -> Suggested {
    let mut out = Suggested::default();
    if let Ok(text) = fs::read_to_string(root.join("package.json")) {
        let runner = if root.join("pnpm-lock.yaml").is_file() {
            "pnpm"
        } else if root.join("yarn.lock").is_file() {
            "yarn"
        } else {
            "npm"
        };
        out.prepare.push(if runner == "npm" {
            "npm ci".into()
        } else {
            format!("{runner} install --frozen-lockfile")
        });
        let scripts = serde_json::from_str::<Value>(&text)
            .ok()
            .and_then(|v| v.get("scripts").cloned());
        for name in ["typecheck", "lint", "test"] {
            if scripts.as_ref().is_some_and(|s| s.get(name).is_some()) {
                out.checks.push(format!(
                    "{runner} {}{name}",
                    if runner == "npm" { "run " } else { "" }
                ));
            }
        }
    }
    if root.join("Cargo.toml").is_file() {
        out.checks.push("cargo test".into());
    }
    out
}

/// Whether the agent can read this tracker's tickets: Claude Code's MCP tools for it.
#[tauri::command]
pub async fn factory_tracker_check(repo: String, tracker: String) -> Result<bool, String> {
    let tools = claude::mcp_tools(&repo).await?;
    Ok(!tracker_read_tools(&tools, &tracker).is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::factory::state::tests::{temp, write};

    #[test]
    fn commands_are_suggested_from_the_repo() {
        let repo = temp("suggest");
        write(
            &repo,
            "package.json",
            r#"{"scripts":{"test":"vitest","lint":"eslint .","dev":"vite"}}"#,
        );
        write(&repo, "pnpm-lock.yaml", "");
        write(&repo, "Cargo.toml", "");
        let s = suggest_commands(&repo);
        assert_eq!(s.checks, ["pnpm lint", "pnpm test", "cargo test"]);
        assert_eq!(s.prepare, ["pnpm install --frozen-lockfile"]);
    }
}
