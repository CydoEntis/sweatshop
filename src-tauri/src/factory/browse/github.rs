//! GitHub issues, through the person's own `gh`.

use std::path::Path;
use std::time::Duration;

use serde_json::Value;

use super::{Count, Label, Listed, PAGE, Page, Query, color};
use crate::factory::forge::{Forge, Gh};
use crate::factory::shell;

/// A listing waits this long for GitHub before giving up.
const LIST_LIMIT: Duration = Duration::from_secs(30);
const MAX_LABELS: &str = "200";

/// The `gh issue list` arguments for a checked query.
fn list_args(q: &Query) -> Vec<String> {
    let mut args: Vec<String> = [
        "issue",
        "list",
        "--state",
        "open",
        "--limit",
        &(PAGE + 1).to_string(),
        "--json",
        "number,title,labels,assignees,author,comments,updatedAt,url",
    ]
    .map(str::to_owned)
    .to_vec();
    if let Some(search) = &q.search {
        args.extend(["--search".into(), search.clone()]);
    }
    if q.mine {
        args.extend(["--assignee".into(), "@me".into()]);
    }
    if let Some(label) = &q.label {
        args.extend(["--label".into(), label.clone()]);
    }
    args
}

fn label_of(v: &Value) -> Option<Label> {
    Some(Label {
        name: v["name"].as_str()?.to_owned(),
        color: color(v["color"].as_str()),
    })
}

fn listed_of(v: &Value) -> Option<Listed> {
    Some(Listed {
        source: "github",
        key: v["number"].as_u64()?.to_string(),
        title: v["title"].as_str()?.to_owned(),
        labels: v["labels"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(label_of)
            .collect(),
        assignees: v["assignees"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|a| a["login"].as_str().map(str::to_owned))
            .collect(),
        author: v["author"]["login"].as_str().map(str::to_owned),
        comments: Some(v["comments"].as_array().map_or(0, |c| c.len() as u64)),
        updated: v["updatedAt"].as_str().map(str::to_owned),
        url: v["url"].as_str().map(str::to_owned),
        ..Listed::default()
    })
}

/// A page from what `gh issue list --json` printed.
fn page_of(printed: &str) -> Result<Page, String> {
    let all: Vec<Value> = serde_json::from_str(printed)
        .map_err(|e| format!("couldn't read gh's list of issues: {e}"))?;
    Ok(Page::of(
        all.iter().filter_map(listed_of).collect(),
        all.len() > PAGE,
    ))
}

pub async fn list(repo: &Path, q: &Query) -> Result<Page, String> {
    let args = list_args(q);
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    page_of(&shell::tool_ok("gh", &args, repo, LIST_LIMIT).await?)
}

/// GitHub's own total for the repo's open issues (the search API, one request, no listing).
/// `gh` fills `{owner}/{repo}` from the folder's remote.
pub async fn count(repo: &Path) -> Result<Count, String> {
    let printed = shell::tool_ok(
        "gh",
        &[
            "api",
            "search/issues?q=is:issue+is:open+repo:{owner}/{repo}&per_page=1",
            "--jq",
            ".total_count",
        ],
        repo,
        LIST_LIMIT,
    )
    .await?;
    let count = printed
        .trim()
        .parse()
        .map_err(|_| format!("couldn't read gh's issue count: {printed}"))?;
    Ok(Count { count, more: false })
}

pub async fn labels(repo: &Path) -> Result<Vec<Label>, String> {
    let printed = shell::tool_ok(
        "gh",
        &[
            "label",
            "list",
            "--limit",
            MAX_LABELS,
            "--json",
            "name,color",
        ],
        repo,
        LIST_LIMIT,
    )
    .await?;
    let all: Vec<Value> = serde_json::from_str(&printed)
        .map_err(|e| format!("couldn't read gh's list of labels: {e}"))?;
    Ok(all.iter().filter_map(label_of).collect())
}

pub async fn text(repo: &Path, key: &str) -> Result<String, String> {
    let number: u64 = key
        .trim_start_matches('#')
        .parse()
        .map_err(|_| format!("{key:?} isn't a GitHub issue number"))?;
    Ok(Gh.issue(repo, number).await?.text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn queries_become_gh_arguments() {
        let q = Query {
            search: Some("export timeout".into()),
            mine: true,
            label: Some("bug".into()),
        };
        let args = list_args(&q);
        assert!(args.windows(2).any(|w| w == ["--search", "export timeout"]));
        assert!(args.windows(2).any(|w| w == ["--assignee", "@me"]));
        assert!(args.windows(2).any(|w| w == ["--label", "bug"]));
        assert!(args.windows(2).any(|w| w == ["--limit", "51"]));
        let plain = list_args(&Query::default());
        assert!(!plain.iter().any(|a| a == "--search" || a == "--assignee"));
    }

    #[test]
    fn gh_output_becomes_a_page() {
        let printed = r#"[{"number":93,"title":"Cache the map","labels":[{"name":"perf","color":"d73a4a"},{"name":"odd","color":"red; x"}],
            "assignees":[{"login":"cydo"}],"author":{"login":"sam"},"comments":[{},{}],"updatedAt":"2026-12-20T10:00:00Z","url":"https://github.com/a/r/issues/93"},
            {"title":"no number"}]"#;
        let page = page_of(printed).unwrap();
        assert!(!page.more);
        assert_eq!(page.tickets.len(), 1);
        let t = &page.tickets[0];
        assert_eq!(t.key, "93");
        assert_eq!(t.labels[0].color.as_deref(), Some("d73a4a"));
        assert_eq!(t.labels[1].color, None);
        assert_eq!(t.assignees, ["cydo"]);
        assert_eq!(t.comments, Some(2));
        let many = format!(
            "[{}]",
            vec![r#"{"number":1,"title":"t"}"#; PAGE + 1].join(",")
        );
        let page = page_of(&many).unwrap();
        assert!(page.more);
        assert_eq!(page.tickets.len(), PAGE);
    }
}
