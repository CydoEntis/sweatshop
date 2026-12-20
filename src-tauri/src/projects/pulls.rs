//! A project's open pull requests on GitHub, read through the person's own `gh`. Read only:
//! nothing here merges, approves, comments or closes. The project's `origin` names the repo, so
//! a project on another machine lists the same way, with this computer's `gh` login.

use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::factory::shell;
use crate::projects::git;
use crate::remote::Machine;
use crate::validate;

const LIST_LIMIT: Duration = Duration::from_secs(30);
/// A page shows this many; one more is asked for to know there are more.
const PAGE: usize = 50;
const MAX_SEARCH: usize = 200;
const FIELDS: &str = "number,title,headRefName,baseRefName,author,isDraft,statusCheckRollup,reviewDecision,updatedAt,url,labels,additions,deletions,changedFiles";

/// `owner/name` from a GitHub remote, in any of the forms git writes it.
pub fn github_repo(remote: &str) -> Option<String> {
    let remote = remote.trim();
    let rest = remote
        .strip_prefix("https://github.com/")
        .or_else(|| remote.strip_prefix("git@github.com:"))
        .or_else(|| remote.strip_prefix("ssh://git@github.com/"))?;
    let path = rest.trim_end_matches('/').trim_end_matches(".git");
    let mut parts = path.split('/');
    let (owner, name) = (parts.next()?, parts.next()?);
    let ok = |s: &str| {
        !s.is_empty()
            && s.chars()
                .all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c))
    };
    (ok(owner) && ok(name) && parts.next().is_none()).then(|| format!("{owner}/{name}"))
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Query {
    pub search: Option<String>,
    /// Only pull requests the signed-in person opened.
    pub mine: bool,
}

#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Checks {
    pub passed: u32,
    pub failed: u32,
    pub running: u32,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Label {
    pub name: String,
    pub color: Option<String>,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Pull {
    pub number: u64,
    pub title: String,
    pub branch: String,
    pub base: String,
    pub author: Option<String>,
    pub bot: bool,
    pub draft: bool,
    pub checks: Checks,
    /// "approved", "changes" or "required"; None when the repo asks for no review.
    pub review: Option<&'static str>,
    pub updated: Option<String>,
    pub url: Option<String>,
    pub labels: Vec<Label>,
    pub additions: u64,
    pub deletions: u64,
    pub files: u64,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Page {
    /// `owner/name`, for links and the header.
    pub repo: String,
    pub pulls: Vec<Pull>,
    pub more: bool,
}

/// One check's result, whether GitHub sent it as a check run or an older status.
fn tally(checks: &mut Checks, c: &Value) {
    let word = |k: &str| c[k].as_str().unwrap_or("").to_ascii_uppercase();
    let outcome = if c["__typename"] == "StatusContext" {
        word("state")
    } else if word("status") != "COMPLETED" {
        "PENDING".into()
    } else {
        word("conclusion")
    };
    match outcome.as_str() {
        "SUCCESS" | "NEUTRAL" | "SKIPPED" => checks.passed += 1,
        "PENDING" | "EXPECTED" | "QUEUED" | "IN_PROGRESS" | "" => checks.running += 1,
        _ => checks.failed += 1,
    }
}

fn review_of(decision: &str) -> Option<&'static str> {
    match decision {
        "APPROVED" => Some("approved"),
        "CHANGES_REQUESTED" => Some("changes"),
        "REVIEW_REQUIRED" => Some("required"),
        _ => None,
    }
}

fn pull_of(v: &Value) -> Option<Pull> {
    let mut checks = Checks::default();
    for c in v["statusCheckRollup"].as_array().into_iter().flatten() {
        tally(&mut checks, c);
    }
    let color = |raw: Option<&str>| {
        raw.filter(|h| h.len() == 6 && h.chars().all(|c| c.is_ascii_hexdigit()))
            .map(str::to_owned)
    };
    Some(Pull {
        number: v["number"].as_u64()?,
        title: v["title"].as_str()?.to_owned(),
        branch: v["headRefName"].as_str().unwrap_or("").to_owned(),
        base: v["baseRefName"].as_str().unwrap_or("").to_owned(),
        author: v["author"]["login"]
            .as_str()
            .map(|a| a.trim_start_matches("app/").to_owned()),
        bot: v["author"]["is_bot"].as_bool().unwrap_or(false),
        draft: v["isDraft"].as_bool().unwrap_or(false),
        checks,
        review: review_of(v["reviewDecision"].as_str().unwrap_or("")),
        updated: v["updatedAt"].as_str().map(str::to_owned),
        url: v["url"].as_str().map(str::to_owned),
        labels: v["labels"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|l| {
                Some(Label {
                    name: l["name"].as_str()?.to_owned(),
                    color: color(l["color"].as_str()),
                })
            })
            .collect(),
        additions: v["additions"].as_u64().unwrap_or(0),
        deletions: v["deletions"].as_u64().unwrap_or(0),
        files: v["changedFiles"].as_u64().unwrap_or(0),
    })
}

fn list_args(repo: &str, q: &Query) -> Result<Vec<String>, String> {
    let mut args: Vec<String> = [
        "pr",
        "list",
        "-R",
        repo,
        "--state",
        "open",
        "--limit",
        &(PAGE + 1).to_string(),
        "--json",
        FIELDS,
    ]
    .map(str::to_owned)
    .to_vec();
    if let Some(search) = q.search.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        validate::check(
            validate::plain(search, MAX_SEARCH, |c| !c.is_control()),
            || "that search is too long or holds odd characters".into(),
        )?;
        args.extend(["--search".into(), search.to_owned()]);
    }
    if q.mine {
        args.extend(["--author".into(), "@me".into()]);
    }
    Ok(args)
}

fn page_of(repo: String, printed: &str) -> Result<Page, String> {
    let all: Vec<Value> = serde_json::from_str(printed)
        .map_err(|e| format!("couldn't read gh's list of pull requests: {e}"))?;
    let more = all.len() > PAGE;
    Ok(Page {
        repo,
        pulls: all.iter().take(PAGE).filter_map(pull_of).collect(),
        more,
    })
}

/// The project's open pull requests that match.
#[tauri::command]
pub async fn pull_requests(
    folder: String,
    machine: Option<Machine>,
    query: Query,
) -> Result<Page, String> {
    let origin = git::origin(&folder, machine).await?;
    let repo = github_repo(&origin)
        .ok_or("this project's origin isn't on GitHub, so it has no pull requests to list")?;
    let args = list_args(&repo, &query)?;
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    // `-R` names the repo, so gh can run from anywhere on this computer.
    let printed = shell::tool_ok("gh", &args, &std::env::temp_dir(), LIST_LIMIT).await?;
    page_of(repo, &printed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn github_remotes_name_their_repo() {
        let want = Some("CydoEntis/sweatshop".to_owned());
        assert_eq!(
            github_repo("https://github.com/CydoEntis/sweatshop.git"),
            want
        );
        assert_eq!(
            github_repo("git@github.com:CydoEntis/sweatshop.git\n"),
            want
        );
        assert_eq!(
            github_repo("ssh://git@github.com/CydoEntis/sweatshop"),
            want
        );
        assert_eq!(github_repo("https://gitlab.com/a/b.git"), None);
        assert_eq!(github_repo("https://github.com/a/b/c"), None);
        assert_eq!(github_repo("https://github.com/a/b;rm"), None);
    }

    #[test]
    fn queries_become_gh_arguments() {
        let args = list_args(
            "a/b",
            &Query {
                search: Some(" fix ".into()),
                mine: true,
            },
        )
        .unwrap();
        assert!(args.windows(2).any(|w| w == ["-R", "a/b"]));
        assert!(args.windows(2).any(|w| w == ["--search", "fix"]));
        assert!(args.windows(2).any(|w| w == ["--author", "@me"]));
        assert!(
            list_args(
                "a/b",
                &Query {
                    search: Some("x\ny".into()),
                    mine: false
                }
            )
            .is_err()
        );
    }

    #[test]
    fn checks_and_reviews_are_summed_up() {
        let v = json!({ "number": 93, "title": "Cache the map", "headRefName": "factory/ENG-437-cache", "baseRefName": "main",
            "author": { "login": "app/dependabot", "is_bot": true }, "isDraft": true, "reviewDecision": "CHANGES_REQUESTED",
            "labels": [{ "name": "perf", "color": "d73a4a" }], "additions": 40, "deletions": 3, "changedFiles": 2,
            "statusCheckRollup": [
                { "__typename": "CheckRun", "status": "COMPLETED", "conclusion": "SUCCESS" },
                { "__typename": "CheckRun", "status": "COMPLETED", "conclusion": "SKIPPED" },
                { "__typename": "CheckRun", "status": "COMPLETED", "conclusion": "FAILURE" },
                { "__typename": "CheckRun", "status": "IN_PROGRESS", "conclusion": "" },
                { "__typename": "StatusContext", "state": "PENDING" },
                { "__typename": "StatusContext", "state": "ERROR" }
            ] });
        let p = pull_of(&v).unwrap();
        assert_eq!(
            p.checks,
            Checks {
                passed: 2,
                failed: 2,
                running: 2
            }
        );
        assert_eq!(
            (p.review, p.draft, p.bot, p.author.as_deref()),
            (Some("changes"), true, true, Some("dependabot"))
        );
        assert_eq!((p.branch.as_str(), p.files), ("factory/ENG-437-cache", 2));
        assert_eq!(
            pull_of(&json!({ "number": 1, "title": "t", "reviewDecision": "" }))
                .unwrap()
                .review,
            None
        );
    }

    #[test]
    fn pages_stop_at_their_size() {
        let many = format!(
            "[{}]",
            vec![r#"{"number":1,"title":"t"}"#; PAGE + 1].join(",")
        );
        let page = page_of("a/b".into(), &many).unwrap();
        assert!(page.more);
        assert_eq!(page.pulls.len(), PAGE);
    }
}
