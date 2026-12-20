//! Listing a repo's tickets to pick from, before any of them is handed in. Read only: nothing
//! here changes a ticket, and nothing is kept. GitHub issues come through the user's own `gh`.

use std::path::Path;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::factory::forge::{Forge, Gh};
use crate::factory::shell;

/// A listing waits this long for GitHub before giving up.
const LIST_LIMIT: Duration = Duration::from_secs(30);
/// A page shows this many tickets; one more is asked for to know there are more.
const PAGE: usize = 50;
const MAX_SEARCH: usize = 200;
const MAX_LABEL: usize = 100;
const MAX_LABELS: &str = "200";

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Query {
    /// Words to search for, in GitHub's search syntax.
    pub search: Option<String>,
    /// Only tickets assigned to the signed-in user.
    pub mine: bool,
    pub label: Option<String>,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Label {
    pub name: String,
    /// Six hex digits, without the `#`.
    pub color: Option<String>,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listed {
    pub source: &'static str,
    pub key: String,
    pub title: String,
    pub labels: Vec<Label>,
    pub assignees: Vec<String>,
    pub author: Option<String>,
    pub comments: u64,
    /// When it last changed, as GitHub gives it (RFC 3339).
    pub updated: Option<String>,
    pub url: Option<String>,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Page {
    pub tickets: Vec<Listed>,
    /// More tickets match than are shown: search or filter to narrow them.
    pub more: bool,
}

fn text_ok(text: &str, max: usize) -> bool {
    !text.trim().is_empty() && text.len() <= max && !text.chars().any(char::is_control)
}

/// The `gh issue list` arguments for a query, refusing input it shouldn't pass on.
fn list_args(q: &Query) -> Result<Vec<String>, String> {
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
    if let Some(search) = q.search.as_deref().filter(|s| !s.trim().is_empty()) {
        if !text_ok(search, MAX_SEARCH) {
            return Err("that search is too long or holds odd characters".into());
        }
        args.extend(["--search".into(), search.trim().to_owned()]);
    }
    if q.mine {
        args.extend(["--assignee".into(), "@me".into()]);
    }
    if let Some(label) = q.label.as_deref().filter(|l| !l.trim().is_empty()) {
        if !text_ok(label, MAX_LABEL) {
            return Err("that label is too long or holds odd characters".into());
        }
        args.extend(["--label".into(), label.to_owned()]);
    }
    Ok(args)
}

fn label_of(v: &Value) -> Option<Label> {
    Some(Label {
        name: v["name"].as_str()?.to_owned(),
        color: v["color"]
            .as_str()
            .filter(|c| c.len() == 6 && c.chars().all(|ch| ch.is_ascii_hexdigit()))
            .map(str::to_owned),
    })
}

fn listed_of(v: &Value) -> Option<Listed> {
    let logins = |field: &str| -> Vec<String> {
        v[field]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|a| a["login"].as_str().map(str::to_owned))
            .collect()
    };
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
        assignees: logins("assignees"),
        author: v["author"]["login"].as_str().map(str::to_owned),
        comments: v["comments"].as_array().map_or(0, |c| c.len() as u64),
        updated: v["updatedAt"].as_str().map(str::to_owned),
        url: v["url"].as_str().map(str::to_owned),
    })
}

/// A page from what `gh issue list --json` printed.
fn page_of(printed: &str) -> Result<Page, String> {
    let all: Vec<Value> = serde_json::from_str(printed)
        .map_err(|e| format!("couldn't read gh's list of issues: {e}"))?;
    let more = all.len() > PAGE;
    Ok(Page {
        tickets: all.iter().take(PAGE).filter_map(listed_of).collect(),
        more,
    })
}

/// The repo's open GitHub issues that match.
pub async fn github(repo: &Path, q: &Query) -> Result<Page, String> {
    let args = list_args(q)?;
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    page_of(&shell::tool_ok("gh", &args, repo, LIST_LIMIT).await?)
}

/// The repo's labels, for the filter.
pub async fn github_labels(repo: &Path) -> Result<Vec<Label>, String> {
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

/// One issue's text and comments, to read before handing it in.
pub async fn github_text(repo: &Path, key: &str) -> Result<String, String> {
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
            search: Some(" export timeout ".into()),
            mine: true,
            label: Some("bug".into()),
        };
        let args = list_args(&q).unwrap();
        assert!(args.windows(2).any(|w| w == ["--search", "export timeout"]));
        assert!(args.windows(2).any(|w| w == ["--assignee", "@me"]));
        assert!(args.windows(2).any(|w| w == ["--label", "bug"]));
        assert!(args.windows(2).any(|w| w == ["--limit", "51"]));
        let plain = list_args(&Query::default()).unwrap();
        assert!(!plain.iter().any(|a| a == "--search" || a == "--assignee"));
    }

    #[test]
    fn odd_input_is_refused() {
        let long = Query {
            search: Some("x".repeat(MAX_SEARCH + 1)),
            ..Query::default()
        };
        assert!(list_args(&long).is_err());
        let control = Query {
            label: Some("bug\nrm".into()),
            ..Query::default()
        };
        assert!(list_args(&control).is_err());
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
        assert_eq!(t.comments, 2);
        let many = format!(
            "[{}]",
            vec![r#"{"number":1,"title":"t"}"#; PAGE + 1].join(",")
        );
        let page = page_of(&many).unwrap();
        assert!(page.more);
        assert_eq!(page.tickets.len(), PAGE);
    }
}
