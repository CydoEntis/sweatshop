//! A repository's factory settings, in Maiker Factory's files so either can run the repo:
//! the person's `defaults.json` in the factory home folder, the team's `.factory/config.json`,
//! then the person's `.factory/local.json`; later wins. An unknown key is an error, so a typo
//! never silently does nothing.

use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{Map, Value, json};

use crate::agents::programs;
use crate::factory::job::Job;

pub const FOLDER: &str = ".factory";
pub const SHARED_FILE: &str = "config.json";
pub const LOCAL_FILE: &str = "local.json";
const DEFAULTS_FILE: &str = "defaults.json";
const TRACKERS: [&str; 4] = ["files", "github", "linear", "plane"];
const MERGE_METHODS: [&str; 3] = ["squash", "merge", "rebase"];
const BRANCH_FIELDS: [&str; 5] = ["id", "slug", "key", "team", "number"];
const FOOTER_FIELDS: [&str; 3] = ["key", "id", "url"];
const WORKFLOW_STATES: [&str; 6] = [
    "running",
    "needs-human",
    "ready",
    "merged",
    "rejected",
    "closed",
];

fn defaults() -> Map<String, Value> {
    let Value::Object(map) = json!({
        "concurrency": 2, "round_cap": 2, "pause": "high", "protected_paths": [], "base": null,
        "merge_method": "squash", "check_timeout_s": 1800, "project": null, "workspace": null,
        "plane_url": null, "linked_repos": [], "workflow_states": {}, "merge_label": null,
        "skills": {}, "prepare": [], "branch": "factory/{id}-{slug}", "pr_footer": null,
    }) else {
        unreachable!()
    };
    map
}

#[derive(Clone, Debug, PartialEq)]
pub struct Config {
    pub tracker: String,
    pub project: Option<String>,
    /// Plane's workspace and address, for listing its tickets.
    pub workspace: Option<String>,
    pub plane_url: Option<String>,
    pub concurrency: usize,
    pub round_cap: u32,
    pub pause_all: bool,
    pub checks: Vec<String>,
    pub base: Option<String>,
    pub prepare: Vec<String>,
    pub branch: String,
    pub pr_footer: Option<String>,
    pub protected_paths: Vec<String>,
    pub check_timeout_s: u64,
}

/// The factory home folder: `$FACTORY_HOME`, else `~/.config/factory`.
pub fn home() -> Option<PathBuf> {
    std::env::var_os("FACTORY_HOME")
        .map(PathBuf::from)
        .or_else(|| programs::home().map(|h| h.join(".config").join("factory")))
}

fn read_object(path: &Path) -> Result<Option<Map<String, Value>>, String> {
    let Ok(text) = fs::read_to_string(path) else {
        return Ok(None);
    };
    match serde_json::from_str(&text) {
        Ok(Value::Object(map)) => Ok(Some(map)),
        Ok(_) => Err(format!("{} must hold a JSON object", path.display())),
        Err(e) => Err(format!("{} isn't valid JSON: {e}", path.display())),
    }
}

/// The repo's settings with the defaults under them; None when the repo has no factory files.
pub fn read_layers(repo: &Path) -> Result<Option<Map<String, Value>>, String> {
    let folder = repo.join(FOLDER);
    let shared = read_object(&folder.join(SHARED_FILE))?;
    let local = read_object(&folder.join(LOCAL_FILE))?;
    if shared.is_none() && local.is_none() {
        return Ok(None);
    }
    let mut merged = defaults();
    let mine = match home() {
        Some(dir) => read_object(&dir.join(DEFAULTS_FILE))?,
        None => None,
    };
    for layer in [mine, shared, local].into_iter().flatten() {
        merged.extend(layer);
    }
    Ok(Some(merged))
}

/// Settings that only read tickets, for a repo not set up yet: the defaults, with this source.
pub fn for_source(source: Map<String, Value>) -> Result<Config, String> {
    let mut cfg = defaults();
    cfg.insert("checks".into(), json!([]));
    cfg.extend(source);
    parse(&cfg).map_err(|problems| problems.join("; "))
}

pub fn load(repo: &Path) -> Result<Config, String> {
    let Some(merged) = read_layers(repo)? else {
        return Err(format!(
            "{} has no factory settings yet: set the factory up first",
            repo.display()
        ));
    };
    parse(&merged).map_err(|problems| {
        format!(
            "the factory settings in {} have problems: {}",
            repo.join(FOLDER).display(),
            problems.join("; ")
        )
    })
}

fn text_list(value: &Value) -> Option<Vec<String>> {
    value
        .as_array()?
        .iter()
        .map(|v| {
            v.as_str()
                .filter(|s| !s.trim().is_empty())
                .map(str::to_owned)
        })
        .collect()
}

fn optional_text(value: &Value) -> Result<Option<String>, ()> {
    match value {
        Value::Null => Ok(None),
        Value::String(s) if !s.is_empty() => Ok(Some(s.clone())),
        _ => Err(()),
    }
}

/// `{name}` placeholders in a pattern.
fn placeholders(pattern: &str) -> Vec<&str> {
    pattern
        .split('{')
        .skip(1)
        .filter_map(|part| part.split_once('}').map(|(name, _)| name))
        .collect()
}

fn placeholder_problems(setting: &str, pattern: &str, allowed: &[&str]) -> Vec<String> {
    placeholders(pattern)
        .into_iter()
        .filter(|name| !allowed.contains(name))
        .map(|name| format!("{setting} has an unknown field {{{name}}}"))
        .collect()
}

fn parse(cfg: &Map<String, Value>) -> Result<Config, Vec<String>> {
    let mut problems = Vec::new();
    let known = defaults();
    let mut unknown: Vec<&str> = cfg
        .keys()
        .map(String::as_str)
        .filter(|k| !known.contains_key(*k) && !matches!(*k, "tracker" | "checks"))
        .collect();
    unknown.sort_unstable();
    if !unknown.is_empty() {
        problems.push(format!("unknown settings: {}", unknown.join(", ")));
    }
    let tracker = cfg.get("tracker").and_then(Value::as_str).unwrap_or("");
    if !TRACKERS.contains(&tracker) {
        problems.push(format!("tracker must be one of {}", TRACKERS.join(", ")));
    }
    let checks = cfg.get("checks").and_then(text_list);
    if checks.is_none() {
        problems.push("checks must be a list of shell commands (use [] to run none)".into());
    }
    let prepare = text_list(&cfg["prepare"]);
    if prepare.is_none() {
        problems.push("prepare must be a list of shell commands".into());
    }
    let whole = |key: &str, min: u64| cfg[key].as_u64().filter(|n| *n >= min);
    let concurrency = whole("concurrency", 1);
    if concurrency.is_none() {
        problems.push("concurrency must be a whole number, 1 or more".into());
    }
    let round_cap = whole("round_cap", 0);
    if round_cap.is_none() {
        problems.push("round_cap must be a whole number, 0 or more".into());
    }
    let check_timeout_s = whole("check_timeout_s", 1);
    if check_timeout_s.is_none() {
        problems.push("check_timeout_s must be a whole number of seconds".into());
    }
    let pause = cfg["pause"].as_str().unwrap_or("");
    if !matches!(pause, "high" | "all") {
        problems.push("pause must be high or all".into());
    }
    let protected = text_list(&cfg["protected_paths"]);
    if protected.is_none() {
        problems.push("protected_paths must be a list of glob patterns".into());
    }
    if !MERGE_METHODS.contains(&cfg["merge_method"].as_str().unwrap_or("")) {
        problems.push(format!(
            "merge_method must be one of {}",
            MERGE_METHODS.join(", ")
        ));
    }
    for key in ["workspace", "plane_url", "merge_label"] {
        if optional_text(&cfg[key]).is_err() {
            problems.push(format!("{key} must be text"));
        }
    }
    if cfg["merge_label"]
        .as_str()
        .is_some_and(|l| l.starts_with("factory"))
    {
        problems.push("merge_label can't be one of the factory's own labels".into());
    }
    if text_list(&cfg["linked_repos"]).is_none() {
        problems.push("linked_repos must be a list of folders".into());
    }
    match cfg["workflow_states"].as_object() {
        Some(moves)
            if moves
                .values()
                .all(|v| v.as_str().is_some_and(|s| !s.is_empty())) =>
        {
            let mut bad: Vec<&str> = moves
                .keys()
                .map(String::as_str)
                .filter(|k| !WORKFLOW_STATES.contains(k))
                .collect();
            bad.sort_unstable();
            if !bad.is_empty() {
                problems.push(format!(
                    "workflow_states names unknown states: {}",
                    bad.join(", ")
                ));
            }
        }
        _ => problems.push("workflow_states must map a factory state to a tracker status".into()),
    }
    if !cfg["skills"].is_object() {
        problems.push("skills must map a stage to a list of skill names".into());
    }
    let project = optional_text(&cfg["project"]).unwrap_or_else(|()| {
        problems.push("project must be text".into());
        None
    });
    let workspace = optional_text(&cfg["workspace"]).unwrap_or_else(|()| {
        problems.push("workspace must be text".into());
        None
    });
    let plane_url = optional_text(&cfg["plane_url"]).unwrap_or_else(|()| {
        problems.push("plane_url must be a web address".into());
        None
    });
    let base = optional_text(&cfg["base"]).unwrap_or_else(|()| {
        problems.push("base must be a branch name".into());
        None
    });
    let branch = cfg["branch"].as_str().unwrap_or("").to_owned();
    if branch.is_empty() {
        problems.push("branch must be a pattern such as factory/{id}-{slug}".into());
    } else {
        let found = placeholder_problems("branch", &branch, &BRANCH_FIELDS);
        let names = placeholders(&branch);
        let unique = names.contains(&"id")
            || names.contains(&"key")
            || (names.contains(&"team") && names.contains(&"number"));
        if found.is_empty() && !unique {
            problems.push(
                "branch must contain {id}, {key}, or both {team} and {number}, so two tickets never share a branch"
                    .into(),
            );
        }
        problems.extend(found);
    }
    let pr_footer = match optional_text(&cfg["pr_footer"]) {
        Ok(footer) => {
            if let Some(f) = &footer {
                problems.extend(placeholder_problems("pr_footer", f, &FOOTER_FIELDS));
            }
            footer
        }
        Err(()) => {
            problems.push("pr_footer must be text such as Closes {key}".into());
            None
        }
    };
    if !problems.is_empty() {
        return Err(problems);
    }
    Ok(Config {
        tracker: tracker.to_owned(),
        project,
        workspace,
        plane_url,
        concurrency: concurrency.unwrap_or(1) as usize,
        round_cap: round_cap.unwrap_or(2) as u32,
        pause_all: pause == "all",
        checks: checks.unwrap_or_default(),
        base,
        prepare: prepare.unwrap_or_default(),
        branch,
        pr_footer,
        protected_paths: protected.unwrap_or_default(),
        check_timeout_s: check_timeout_s.unwrap_or(1800),
    })
}

/// Fills `{name}` fields; a field with no value becomes empty.
pub fn fill(template: &str, values: &[(&str, &str)]) -> String {
    let mut out = String::new();
    let mut rest = template;
    while let Some(start) = rest.find('{') {
        out.push_str(&rest[..start]);
        let after = &rest[start + 1..];
        match after.find('}') {
            Some(end) => {
                let name = &after[..end];
                let value = values
                    .iter()
                    .find(|(k, _)| *k == name)
                    .map_or("", |(_, v)| *v);
                out.push_str(value);
                rest = &after[end + 1..];
            }
            None => {
                out.push_str(&rest[start..]);
                rest = "";
            }
        }
    }
    out.push_str(rest);
    out
}

fn branch_part(value: &str) -> String {
    let mut out = String::new();
    for c in value.to_lowercase().chars() {
        if c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-') {
            out.push(c);
        } else if !out.ends_with('-') {
            out.push('-');
        }
    }
    out.trim_matches('-').to_owned()
}

/// A branch name git takes, checked by git's own rules for the parts a pattern can produce.
fn branch_ok(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with(['-', '/', '.'])
        && !name.ends_with(['/', '.'])
        && !name.ends_with(".lock")
        && !name.contains("..")
        && !name.contains("//")
        && !name.contains("/.")
        && !name.contains("@{")
        && name
            .chars()
            .all(|c| !c.is_control() && !" ~^:?*[\\".contains(c))
}

/// The job's branch, from the `branch` pattern. `{team}` and `{number}` split a key like
/// ENG-412.
pub fn branch_name(cfg: &Config, job: &Job) -> Result<String, String> {
    let key = job.ticket.key.as_str();
    let (team, number) = match key.rsplit_once('-') {
        Some((team, number)) if !team.is_empty() && number.chars().all(|c| c.is_ascii_digit()) => {
            (team, number)
        }
        _ => ("", key),
    };
    let values: Vec<(&str, String)> = [
        ("id", job.id.as_str()),
        ("slug", job.slug.as_str()),
        ("key", key),
        ("team", team),
        ("number", number),
    ]
    .into_iter()
    .map(|(k, v)| (k, branch_part(v)))
    .collect();
    let empty: Vec<&str> = placeholders(&cfg.branch)
        .into_iter()
        .filter(|name| values.iter().any(|(k, v)| k == name && v.is_empty()))
        .collect();
    let pairs: Vec<(&str, &str)> = values.iter().map(|(k, v)| (*k, v.as_str())).collect();
    let name = fill(&cfg.branch, &pairs);
    if !empty.is_empty() || !branch_ok(&name) {
        return Err(format!(
            "the branch pattern {:?} gives {name:?} for ticket {key}, which can't be used; change the branch setting",
            cfg.branch
        ));
    }
    Ok(name)
}

/// The settings Sweatshop's setup writes: everything in the person's own `local.json`, which
/// is never committed.
pub fn write_local(repo: &Path, values: &Map<String, Value>) -> Result<(), String> {
    let mut merged = read_layers(repo)?.unwrap_or_else(defaults);
    merged.extend(values.clone());
    parse(&merged).map_err(|p| p.join("; "))?;
    let folder = repo.join(FOLDER);
    fs::create_dir_all(&folder).map_err(|e| format!("couldn't make {}: {e}", folder.display()))?;
    let mut local = read_object(&folder.join(LOCAL_FILE))?.unwrap_or_default();
    local.extend(values.clone());
    let text = serde_json::to_string_pretty(&Value::Object(local)).map_err(|e| e.to_string())?;
    let path = folder.join(LOCAL_FILE);
    fs::write(&path, text + "\n").map_err(|e| format!("couldn't write {}: {e}", path.display()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::factory::state::tests::{temp, ticket, write};

    #[test]
    fn a_source_alone_makes_settings_that_read_tickets() {
        let Value::Object(source) = json!({"tracker": "linear", "project": "ENG"}) else {
            unreachable!()
        };
        let cfg = for_source(source).unwrap();
        assert_eq!(cfg.tracker, "linear");
        assert_eq!(cfg.project.as_deref(), Some("ENG"));
        assert!(cfg.checks.is_empty());
        let Value::Object(odd) = json!({"tracker": "jira"}) else {
            unreachable!()
        };
        assert!(for_source(odd).is_err());
    }

    fn job_with(key: &str) -> Job {
        let jobs = temp(&format!("cfg-{key}"));
        let dir = crate::factory::state::init(&jobs, "Fix Login", ticket(key)).unwrap();
        crate::factory::job::load(&dir).unwrap()
    }

    fn cfg(extra: Value) -> Result<Config, Vec<String>> {
        let mut map = defaults();
        map.insert("tracker".into(), json!("linear"));
        map.insert("checks".into(), json!(["cargo test"]));
        if let Value::Object(extra) = extra {
            map.extend(extra);
        }
        parse(&map)
    }

    #[test]
    fn layers_merge_and_local_wins() {
        let repo = temp("layers");
        write(
            &repo,
            ".factory/config.json",
            r#"{"tracker":"github","checks":["make"],"concurrency":3}"#,
        );
        write(
            &repo,
            ".factory/local.json",
            r#"{"tracker":"linear","project":"ENG"}"#,
        );
        let loaded = load(&repo).unwrap();
        assert_eq!(loaded.tracker, "linear");
        assert_eq!(loaded.concurrency, 3);
        assert_eq!(loaded.checks, vec!["make"]);
        assert!(
            load(&temp("none"))
                .unwrap_err()
                .contains("no factory settings")
        );
    }

    #[test]
    fn problems_are_named() {
        let problems = cfg(json!({"tracker": "jira", "colour": 1, "pause": "never"})).unwrap_err();
        assert!(
            problems
                .iter()
                .any(|p| p.contains("unknown settings: colour"))
        );
        assert!(problems.iter().any(|p| p.starts_with("tracker")));
        assert!(problems.iter().any(|p| p.starts_with("pause")));
        assert!(cfg(json!({"branch": "factory/{slug}"})).is_err());
        assert!(cfg(json!({"pr_footer": "Closes {ticket}"})).is_err());
        assert!(cfg(json!({"merge_label": "factory-ok"})).is_err());
        assert!(cfg(json!({"pause": "all"})).unwrap().pause_all);
    }

    #[test]
    fn branches_come_from_the_pattern() {
        let job = job_with("ENG-412");
        let mut c = cfg(json!({})).unwrap();
        assert_eq!(branch_name(&c, &job).unwrap(), "factory/001-fix-login");
        c.branch = "{team}/{number}-{slug}".into();
        assert_eq!(branch_name(&c, &job).unwrap(), "eng/412-fix-login");
        let plain = job_with("412");
        assert!(
            branch_name(&c, &plain)
                .unwrap_err()
                .contains("can't be used")
        );
    }

    #[test]
    fn fields_fill_in() {
        assert_eq!(
            fill("Closes {key} ({url})", &[("key", "ENG-1")]),
            "Closes ENG-1 ()"
        );
        assert_eq!(fill("no {end", &[]), "no {end");
    }

    #[test]
    fn setup_writes_only_the_local_file() {
        let repo = temp("setup");
        let mut values = Map::new();
        values.insert("tracker".into(), json!("github"));
        values.insert("checks".into(), json!(["pnpm test"]));
        write_local(&repo, &values).unwrap();
        assert!(repo.join(".factory/local.json").is_file());
        assert!(!repo.join(".factory/config.json").exists());
        values.insert("concurrency".into(), json!(0));
        assert!(write_local(&repo, &values).is_err());
    }
}
