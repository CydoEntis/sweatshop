//! Listing a repo's tickets to pick from, before any of them is handed in. Read only: nothing
//! here changes a ticket, and nothing is kept but the person's tracker keys, which live in the
//! system's secure store. GitHub issues come through the person's own `gh`; Linear and Plane
//! through their APIs with the person's key; local tickets from `.factory/tickets/`.

mod files;
pub mod github;
mod http;
pub mod linear;
pub mod plane;

use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::factory::config::Config;
use crate::secrets;

/// A page shows this many tickets; one more is asked for to know there are more.
pub const PAGE: usize = 50;
const MAX_SEARCH: usize = 200;
const MAX_LABEL: usize = 100;
const MAX_KEY: usize = 512;

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Query {
    pub search: Option<String>,
    /// Only tickets assigned to the signed-in person.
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

#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listed {
    pub source: &'static str,
    /// The id the factory hands in: `93` for a GitHub issue, `ENG-412` for the rest.
    pub key: String,
    pub title: String,
    /// The tracker's own state name, where it has more than open.
    pub status: Option<String>,
    pub priority: Option<String>,
    pub labels: Vec<Label>,
    pub assignees: Vec<String>,
    pub author: Option<String>,
    /// None where the tracker doesn't say without another request per ticket.
    pub comments: Option<u64>,
    /// When it last changed (RFC 3339).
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

impl Page {
    fn of(mut tickets: Vec<Listed>, more: bool) -> Page {
        let more = more || tickets.len() > PAGE;
        tickets.truncate(PAGE);
        Page { tickets, more }
    }
}

fn text_ok(text: &str, max: usize) -> bool {
    !text.trim().is_empty() && text.len() <= max && !text.chars().any(char::is_control)
}

/// The query with blank parts dropped, refusing input it shouldn't pass on.
fn checked(q: Query) -> Result<Query, String> {
    let keep = |v: Option<String>, max: usize, what: &str| -> Result<Option<String>, String> {
        match v.map(|s| s.trim().to_owned()).filter(|s| !s.is_empty()) {
            Some(s) if !text_ok(&s, max) => {
                Err(format!("that {what} is too long or holds odd characters"))
            }
            kept => Ok(kept),
        }
    };
    Ok(Query {
        search: keep(q.search, MAX_SEARCH, "search")?,
        mine: q.mine,
        label: keep(q.label, MAX_LABEL, "label")?,
    })
}

/// A tracker's colour as six hex digits, or None for anything else.
fn color(raw: Option<&str>) -> Option<String> {
    let hex = raw?.trim_start_matches('#');
    (hex.len() == 6 && hex.chars().all(|c| c.is_ascii_hexdigit())).then(|| hex.to_owned())
}

/// The factory's copy of a ticket: its title, text and comments, as GitHub issues are copied.
fn ticket_text(title: &str, body: &str, comments: &[(String, String)]) -> String {
    let mut text = format!("# {title}\n\n{}\n", body.trim());
    for (who, said) in comments {
        text.push_str(&format!("\n## Comment from {who}\n\n{}\n", said.trim()));
    }
    text
}

/// Rich text from a tracker as plain lines: tags dropped, the common entities read.
fn plain_text(html: &str) -> String {
    let mut out = String::new();
    let mut rest = html;
    while let Some(open) = rest.find('<') {
        out.push_str(&rest[..open]);
        let Some(close) = rest[open..].find('>') else {
            rest = "";
            break;
        };
        let tag = rest[open + 1..open + close].to_ascii_lowercase();
        let closing = tag.starts_with('/');
        let name = tag
            .trim_start_matches('/')
            .split(|c: char| !c.is_ascii_alphanumeric())
            .next()
            .unwrap_or("")
            .to_owned();
        // A block ends at its closing tag; paragraphs and lists leave a blank line after.
        match (closing, name.as_str()) {
            (_, "br") | (true, "li" | "div" | "tr") => out.push('\n'),
            (true, "p" | "ul" | "ol" | "pre" | "blockquote" | "h1" | "h2" | "h3" | "h4") => {
                out.push_str("\n\n")
            }
            _ => {}
        }
        rest = &rest[open + close + 1..];
    }
    out.push_str(rest);
    let out = out
        .replace("&nbsp;", " ")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&amp;", "&");
    let mut lines: Vec<&str> = out.lines().map(str::trim_end).collect();
    lines.dedup_by(|a, b| a.is_empty() && b.is_empty());
    lines.join("\n").trim().to_owned()
}

/// The trackers whose key lives in the secure store, by the name it's saved under.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Keyed {
    Linear,
    Plane,
}

impl Keyed {
    fn name(self) -> &'static str {
        match self {
            Keyed::Linear => "linear",
            Keyed::Plane => "plane",
        }
    }

    fn title(self) -> &'static str {
        match self {
            Keyed::Linear => "Linear",
            Keyed::Plane => "Plane",
        }
    }
}

async fn key(tracker: Keyed) -> Result<String, String> {
    secrets::get(tracker.name()).await?.ok_or_else(|| {
        format!(
            "add your {} key in Settings to list its tickets here",
            tracker.title()
        )
    })
}

/// Which trackers have a key saved. Only whether: the key itself never leaves this side.
pub async fn saved_keys() -> Result<Vec<&'static str>, String> {
    let mut saved = Vec::new();
    for t in [Keyed::Linear, Keyed::Plane] {
        if secrets::get(t.name()).await?.is_some() {
            saved.push(t.name());
        }
    }
    Ok(saved)
}

/// Saves a key once the tracker has taken it, and answers with whose it is. A Plane key is
/// tried against the Plane address given, since Plane runs wherever the team put it.
pub async fn save_key(
    tracker: Keyed,
    key: String,
    plane_url: Option<String>,
) -> Result<String, String> {
    let key = key.trim().to_owned();
    if key.is_empty()
        || key.len() > MAX_KEY
        || key.chars().any(|c| c.is_whitespace() || c.is_control())
    {
        return Err("that doesn't look like a key: paste it again, with nothing around it".into());
    }
    let who = match tracker {
        Keyed::Linear => linear::me(&key).await?,
        Keyed::Plane => plane::me(&key, &plane::address(plane_url.as_deref())?).await?,
    };
    secrets::set(tracker.name(), key).await?;
    Ok(who)
}

pub async fn remove_key(tracker: Keyed) -> Result<(), String> {
    secrets::remove(tracker.name()).await
}

/// The repo's open tickets that match, from its tracker.
/// Where tickets can be listed from.
pub const SOURCES: [&str; 4] = ["github", "linear", "plane", "files"];

pub async fn list(repo: &Path, cfg: &Config, q: Query) -> Result<Page, String> {
    let q = checked(q)?;
    match cfg.tracker.as_str() {
        "github" => github::list(repo, &q).await,
        "linear" => linear::list(&key(Keyed::Linear).await?, cfg.project.as_deref(), &q).await,
        "plane" => plane::list(&key(Keyed::Plane).await?, &plane::Place::of(cfg)?, &q).await,
        _ => files::list(repo, &q),
    }
}

/// The labels to filter by.
pub async fn labels(repo: &Path, cfg: &Config) -> Result<Vec<Label>, String> {
    match cfg.tracker.as_str() {
        "github" => github::labels(repo).await,
        "linear" => linear::labels(&key(Keyed::Linear).await?, cfg.project.as_deref()).await,
        "plane" => plane::labels(&key(Keyed::Plane).await?, &plane::Place::of(cfg)?).await,
        _ => Ok(Vec::new()),
    }
}

/// One ticket's text and comments, to read before handing it in.
pub async fn text(repo: &Path, cfg: &Config, ticket: &str) -> Result<String, String> {
    match cfg.tracker.as_str() {
        "github" => github::text(repo, ticket).await,
        "linear" => linear::text(&key(Keyed::Linear).await?, ticket).await,
        "plane" => plane::text(&key(Keyed::Plane).await?, &plane::Place::of(cfg)?, ticket).await,
        _ => files::text(repo, ticket),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn queries_drop_blanks_and_refuse_odd_input() {
        let q = checked(Query {
            search: Some("  ".into()),
            mine: true,
            label: Some(" bug ".into()),
        })
        .unwrap();
        assert_eq!((q.search, q.label.as_deref()), (None, Some("bug")));
        assert!(
            checked(Query {
                search: Some("x".repeat(MAX_SEARCH + 1)),
                ..Query::default()
            })
            .is_err()
        );
        assert!(
            checked(Query {
                label: Some("bug\nrm".into()),
                ..Query::default()
            })
            .is_err()
        );
    }

    #[test]
    fn colours_are_six_hex_digits() {
        assert_eq!(color(Some("#D73A4A")).as_deref(), Some("D73A4A"));
        assert_eq!(color(Some("d73a4a")).as_deref(), Some("d73a4a"));
        assert_eq!(color(Some("red; x")), None);
        assert_eq!(color(None), None);
    }

    #[test]
    fn rich_text_reads_as_lines() {
        let html = "<p>Fix the <strong>export</strong> &amp; import</p><p></p><p></p><ul><li>one</li><li>two &lt;3</li></ul><p>end<br/>line</p>";
        assert_eq!(
            plain_text(html),
            "Fix the export & import\n\none\ntwo <3\n\nend\nline"
        );
        assert_eq!(plain_text("plain"), "plain");
    }

    #[test]
    fn tickets_read_like_copied_issues() {
        let text = ticket_text("Cache it", " body \n", &[("sam".into(), "yes".into())]);
        assert_eq!(text, "# Cache it\n\nbody\n\n## Comment from sam\n\nyes\n");
    }

    #[test]
    fn pages_stop_at_their_size() {
        let many: Vec<Listed> = (0..=PAGE)
            .map(|n| Listed {
                key: n.to_string(),
                ..Listed::default()
            })
            .collect();
        let page = Page::of(many, false);
        assert!(page.more);
        assert_eq!(page.tickets.len(), PAGE);
        assert!(!Page::of(Vec::new(), false).more);
    }
}
