//! The window's side of the factory: reading the floor, setting a repo up and suggesting its
//! settings. Changes to jobs go through the service, which works them (`factory_act`).

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::agents::claude;
use crate::agents::events::Effort;
use crate::factory::browse;
use crate::factory::config::{self, Config};
use crate::factory::driver;
use crate::factory::git;
use crate::factory::job::{self, Job, Stage};
use crate::factory::line;
use crate::factory::pipeline;
use crate::factory::settings::{self, Floor, JobNotes, RepoSettings};
use crate::factory::tickets::{self, tracker_read_tools};
use crate::projects::place::data_folder;
use crate::projects::pulls::github_repo;
use crate::service::Provider;
use crate::service::client::{Service, factory_active};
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

/// The repo's factory settings, for the setup screen to edit.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigView {
    tracker: String,
    project: Option<String>,
    workspace: Option<String>,
    plane_url: Option<String>,
    checks: Vec<String>,
    prepare: Vec<String>,
    base: Option<String>,
    concurrency: usize,
    pause_all: bool,
    protected_paths: Vec<String>,
    round_cap: u32,
    check_timeout_s: u64,
    branch: String,
    pr_footer: Option<String>,
}

impl From<Config> for ConfigView {
    fn from(c: Config) -> Self {
        ConfigView {
            tracker: c.tracker,
            project: c.project,
            workspace: c.workspace,
            plane_url: c.plane_url,
            checks: c.checks,
            prepare: c.prepare,
            base: c.base,
            concurrency: c.concurrency,
            pause_all: c.pause_all,
            protected_paths: c.protected_paths,
            round_cap: c.round_cap,
            check_timeout_s: c.check_timeout_s,
            branch: c.branch,
            pr_footer: c.pr_footer,
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoView {
    settings: RepoSettings,
    name: String,
    config: Option<ConfigView>,
    /// The repo's GitHub page, for pull request links.
    web: Option<String>,
    /// Why the factory can't work this repo, until it's fixed.
    problem: Option<String>,
    jobs: Vec<JobView>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FloorView {
    floor: Floor,
    repos: Vec<RepoView>,
    /// Tokens spent over the last day, against the floor's budget.
    spent: u64,
    /// Job folders being worked right now.
    active: Vec<PathBuf>,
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

/// A GitHub remote's web page: `https://github.com/owner/repo`.
fn github_page(remote: &str) -> Option<String> {
    github_repo(remote).map(|repo| format!("https://github.com/{repo}"))
}

/// The floor is read every couple of seconds; the remote seldom changes, so it's asked once.
async fn web_page(repo: &Path) -> Option<String> {
    static PAGES: OnceLock<Mutex<HashMap<PathBuf, Option<String>>>> = OnceLock::new();
    let pages = PAGES.get_or_init(Default::default);
    if let Some(page) = pages.lock().ok()?.get(repo) {
        return page.clone();
    }
    let remote = crate::factory::shell::git(repo, &["remote", "get-url", "origin"]).await;
    let page = remote.ok().and_then(|r| github_page(&r));
    pages.lock().ok()?.insert(repo.to_path_buf(), page.clone());
    page
}

async fn repo_view(repo: RepoSettings) -> RepoView {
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
        config: cfg.ok().map(ConfigView::from),
        web: web_page(&root).await,
        problem,
        jobs,
        settings: repo,
    }
}

/// Every factory repo and its jobs, as the files on disk say.
#[tauri::command]
pub async fn factory_floor(
    app: tauri::AppHandle,
    service: tauri::State<'_, Service>,
) -> Result<FloorView, String> {
    let data = data_folder(&app)?;
    let mut repos = Vec::new();
    for repo in settings::repos(&data)? {
        repos.push(repo_view(repo).await);
    }
    Ok(FloorView {
        floor: settings::floor(&data)?,
        spent: settings::spent_today(&data)?,
        active: factory_active(&service).await,
        repos,
    })
}

/// One ticket from the hand-in box, as the factory will take it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Parsed {
    text: String,
    source: Option<String>,
    key: Option<String>,
    /// Why it can't be handed in.
    problem: Option<String>,
    /// Already on the line: a job for it hasn't finished.
    on_line: bool,
}

/// What the hand-in box holds, ticket by ticket, before anything is handed in.
#[tauri::command]
pub async fn factory_parse(repo: String, text: String) -> Result<Vec<Parsed>, String> {
    let root = Path::new(&repo);
    let cfg = config::load(root)?;
    let open: Vec<(String, String)> = settings::job_dirs(&git::jobs_dir(root))
        .iter()
        .filter_map(|d| job::load(d).ok())
        .filter(|j| j.stage != Stage::Done)
        .map(|j| (j.ticket.source, j.ticket.key))
        .collect();
    Ok(tickets::split(&text)
        .into_iter()
        .map(|one| match tickets::parse(one, &cfg) {
            Ok(r) => {
                let source = r.source.name().to_owned();
                let on_line = open.contains(&(source.clone(), r.key.clone()));
                Parsed {
                    text: one.into(),
                    source: Some(source),
                    key: Some(r.key),
                    problem: None,
                    on_line,
                }
            }
            Err(e) => Parsed {
                text: one.into(),
                source: None,
                key: None,
                problem: Some(e),
                on_line: false,
            },
        })
        .collect())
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
    #[serde(default)]
    workspace: Option<String>,
    #[serde(default)]
    plane_url: Option<String>,
    checks: Vec<String>,
    prepare: Vec<String>,
    base: Option<String>,
    concurrency: u64,
    pause_all: bool,
    protected_paths: Vec<String>,
    pr_footer: Option<String>,
    round_cap: u32,
    check_timeout_s: u64,
    branch: String,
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
    values.insert("workspace".into(), text_or_null(&setup.workspace));
    if setup.tracker == "plane" {
        browse::plane::address(setup.plane_url.as_deref())?;
    }
    values.insert("plane_url".into(), text_or_null(&setup.plane_url));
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
    values.insert("round_cap".into(), json!(setup.round_cap));
    values.insert("check_timeout_s".into(), json!(setup.check_timeout_s));
    values.insert("branch".into(), json!(setup.branch));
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

/// A factory repo's folder, refusing one that has no factory settings.
fn factory_repo(repo: &str) -> Result<&Path, String> {
    let root = Path::new(repo);
    match config::read_layers(root)? {
        Some(_) => Ok(root),
        None => Err(format!("{repo} has no factory yet: set it up first")),
    }
}

/// Who works each station, for the setup screen. A repo with no factory yet shows the defaults.
#[tauri::command]
pub async fn factory_line(repo: String) -> Result<line::LineView, String> {
    let root = Path::new(&repo);
    if !root.is_dir() {
        return Err(format!("{repo} isn't a folder"));
    }
    line::view(root)
}

#[tauri::command]
pub async fn factory_line_save(repo: String, line: line::Line) -> Result<(), String> {
    line::save(factory_repo(&repo)?, &line)
}

/// The open tickets at a place in a tracker, to pick from: the Tickets page browses by tracker,
/// not by the repo that works them.
#[tauri::command]
pub async fn tracker_tickets(
    spot: browse::Spot,
    query: browse::Query,
) -> Result<browse::Page, String> {
    browse::list_at(&spot, query).await
}

/// How many tickets are open at a place, for the sidebar's badges.
#[tauri::command]
pub async fn tracker_open_count(spot: browse::Spot) -> Result<browse::Count, String> {
    browse::count_at(&spot).await
}

/// One ticket's text from where it was listed, to read it, hand it in or put it in a chat.
#[tauri::command]
pub async fn tracker_ticket_text(spot: browse::Spot, key: String) -> Result<String, String> {
    browse::text_at(&spot, &key).await
}

/// The Linear teams the saved key can see, with their projects, to browse by.
#[tauri::command]
pub async fn tracker_linear_teams() -> Result<Vec<browse::linear::Team>, String> {
    browse::linear_teams().await
}

/// The projects in a Plane workspace a factory names, to browse by.
#[tauri::command]
pub async fn tracker_plane_projects(
    address: String,
    workspace: String,
) -> Result<Vec<browse::plane::Project>, String> {
    browse::plane_projects(&address, &workspace).await
}

#[tauri::command]
pub async fn factory_ticket_labels(
    repo: String,
    source: Option<String>,
) -> Result<Vec<browse::Label>, String> {
    let root = Path::new(&repo);
    browse::labels(root, &browse_config(root, source)?).await
}

/// Where the setup would read tickets from, before anything is saved.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrySource {
    tracker: String,
    project: Option<String>,
    workspace: Option<String>,
    plane_url: Option<String>,
}

/// What the setup's live check found: the open tickets it could list, and whether there are more.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Reached {
    count: usize,
    more: bool,
}

/// Lists a source's open tickets for a repo that has no factory yet, so setup can show it works.
#[tauri::command]
pub async fn factory_tickets_try(repo: String, source: TrySource) -> Result<Reached, String> {
    let root = Path::new(&repo);
    if !root.is_dir() {
        return Err(format!("{repo} isn't a folder"));
    }
    if source.tracker == "plane" {
        browse::plane::address(source.plane_url.as_deref())?;
    }
    let mut values = Map::new();
    values.insert("tracker".into(), json!(source.tracker));
    values.insert("project".into(), text_or_null(&source.project));
    values.insert("workspace".into(), text_or_null(&source.workspace));
    values.insert("plane_url".into(), text_or_null(&source.plane_url));
    let cfg = config::for_source(values)?;
    let page = browse::list(root, &cfg, browse::Query::default()).await?;
    Ok(Reached {
        count: page.tickets.len(),
        more: page.more,
    })
}

/// A folder's GitHub page, for the setup's repo list.
#[tauri::command]
pub async fn factory_repo_web(repo: String) -> Result<Option<String>, String> {
    let root = Path::new(&repo);
    if !root.is_dir() {
        return Err(format!("{repo} isn't a folder"));
    }
    Ok(web_page(root).await)
}

/// Where a repo's tickets are read from: its factory's settings, or for a repo with no factory
/// yet, only `source`, so its GitHub issues can be browsed before anything is set up.
fn browse_config(root: &Path, source: Option<String>) -> Result<Config, String> {
    if !root.is_dir() {
        return Err(format!("{} isn't a folder", root.display()));
    }
    if config::read_layers(root)?.is_some() {
        return from(config::load(root)?, source);
    }
    let Some(source) = source else {
        return Err(format!(
            "{} has no factory yet: set it up first",
            root.display()
        ));
    };
    let mut values = Map::new();
    values.insert("tracker".into(), json!(source));
    config::for_source(values)
}

/// The repo's settings, reading from `source` instead of its own tracker, for a source's labels.
fn from(mut cfg: Config, source: Option<String>) -> Result<Config, String> {
    if let Some(source) = source {
        if !browse::SOURCES.contains(&source.as_str()) {
            return Err(format!("unknown ticket source: {source}"));
        }
        if cfg.tracker != source {
            // The team, workspace and project name places in the factory's own tracker, not this one.
            cfg.project = None;
            cfg.workspace = None;
        }
        cfg.tracker = source;
    }
    Ok(cfg)
}

/// Which trackers have a key saved; never the keys.
#[tauri::command]
pub async fn tracker_keys() -> Result<Vec<&'static str>, String> {
    browse::saved_keys().await
}

/// Tries a tracker key, saves it in the system's secure store, and says whose it is.
#[tauri::command]
pub async fn tracker_key_save(
    tracker: browse::Keyed,
    key: String,
    plane_url: Option<String>,
) -> Result<String, String> {
    browse::save_key(tracker, key, plane_url).await
}

#[tauri::command]
pub async fn tracker_key_remove(tracker: browse::Keyed) -> Result<(), String> {
    browse::remove_key(tracker).await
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
    fn another_source_drops_the_factory_trackers_places() {
        let mut source = Map::new();
        source.insert("tracker".into(), json!("plane"));
        source.insert("project".into(), json!("p-1"));
        source.insert("workspace".into(), json!("ws"));
        let cfg = config::for_source(source).unwrap();
        let linear = from(cfg.clone(), Some("linear".into())).unwrap();
        assert_eq!((linear.project, linear.workspace), (None, None));
        assert_eq!(
            from(cfg, Some("plane".into())).unwrap().project.as_deref(),
            Some("p-1")
        );
    }

    #[test]
    fn a_repo_with_no_factory_is_browsed_only_by_a_named_source() {
        let root = temp("browse-no-factory");
        assert!(browse_config(&root, None).is_err());
        assert_eq!(
            browse_config(&root, Some("github".into())).unwrap().tracker,
            "github"
        );
        assert!(browse_config(&root, Some("jira".into())).is_err());
    }

    #[test]
    fn github_remotes_give_their_page() {
        let page = Some("https://github.com/CydoEntis/sweatshop".to_owned());
        assert_eq!(
            github_page("https://github.com/CydoEntis/sweatshop.git"),
            page
        );
        assert_eq!(
            github_page("git@github.com:CydoEntis/sweatshop.git\n"),
            page
        );
        assert_eq!(
            github_page("ssh://git@github.com/CydoEntis/sweatshop"),
            page
        );
        assert_eq!(github_page("https://gitlab.com/a/b.git"), None);
        assert_eq!(github_page("https://github.com/a/b/c"), None);
    }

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
