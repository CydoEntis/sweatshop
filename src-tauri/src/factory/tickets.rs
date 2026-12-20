//! Tickets coming in. Sweatshop keeps no tracker login: GitHub issues come through the
//! user's `gh`, local tickets from `.factory/tickets/`, pasted text as it is, and a Linear or
//! Plane ticket is read by the agent through the user's own connection to that tracker.
//! Nothing is written back to the tracker.

use std::fs;
use std::path::{Path, PathBuf};

use serde::Deserialize;

use crate::factory::config::{Config, FOLDER};
use crate::factory::forge::Forge;
use crate::factory::git::jobs_dir;
use crate::factory::job::{self, Ticket};
use crate::factory::state;

const MAX_KEY: usize = 64;
/// A pasted ticket's title is its first line, cut to this.
const MAX_TITLE: usize = 120;
/// A picked ticket's text, with its comments, past which it's refused rather than cut.
const MAX_PICKED: usize = 1 << 20;
const MAX_URL: usize = 2048;
/// What the reader puts on its first line when it can't get the ticket.
pub const NOT_FOUND: &str = "missing";
pub const FOUND: &str = "found";
/// MCP tools whose names start with these only read.
const READ_VERBS: [&str; 7] = ["get", "list", "search", "read", "fetch", "retrieve", "view"];

#[derive(Debug, PartialEq)]
pub enum Source {
    Github,
    Linear,
    Plane,
    Files,
}

impl Source {
    pub fn name(&self) -> &'static str {
        match self {
            Source::Github => "github",
            Source::Linear => "linear",
            Source::Plane => "plane",
            Source::Files => "files",
        }
    }

    fn from_tracker(tracker: &str) -> Source {
        match tracker {
            "github" => Source::Github,
            "linear" => Source::Linear,
            "plane" => Source::Plane,
            _ => Source::Files,
        }
    }

    /// Read by the agent, through the user's own connection to the tracker.
    pub fn read_by_agent(source: &str) -> bool {
        matches!(source, "linear" | "plane")
    }
}

#[derive(Debug, PartialEq)]
pub struct Ref {
    pub source: Source,
    pub key: String,
    pub url: Option<String>,
}

pub fn key_ok(key: &str) -> bool {
    !key.is_empty()
        && key.len() <= MAX_KEY
        && !key.starts_with('-')
        && key
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
}

/// Where a pasted link points: GitHub, Linear or Plane, by the shape of the address.
fn from_link(link: &str) -> Result<Ref, String> {
    let path = link.split_once("://").map_or(link, |(_, rest)| rest);
    let (host, path) = path.split_once('/').unwrap_or((path, ""));
    let parts: Vec<&str> = path
        .split(['/', '?', '#'])
        .filter(|p| !p.is_empty())
        .collect();
    let after = |word: &str| {
        parts
            .iter()
            .position(|p| *p == word)
            .and_then(|i| parts.get(i + 1))
    };
    let found = if host.ends_with("github.com") {
        after("issues").map(|n| (Source::Github, (*n).to_owned()))
    } else if host.ends_with("linear.app") {
        after("issue").map(|k| (Source::Linear, k.to_uppercase()))
    } else {
        after("browse").map(|k| (Source::Plane, k.to_uppercase()))
    };
    match found {
        Some((source, key)) if key_ok(&key) => Ok(Ref {
            source,
            key,
            url: Some(link.to_owned()),
        }),
        _ => Err(format!(
            "can't tell which ticket {link} is: paste a GitHub issue, Linear or Plane link, or the ticket's id"
        )),
    }
}

/// One thing the user handed in: a link, `#123`, `123` or an id like `ENG-412`.
pub fn parse(text: &str, cfg: &Config) -> Result<Ref, String> {
    let text = text.trim();
    if text.starts_with("http://") || text.starts_with("https://") {
        return from_link(text);
    }
    if let Some(number) = text.strip_prefix('#') {
        return github_number(number);
    }
    if !key_ok(text) {
        return Err(format!("{text:?} isn't a ticket id"));
    }
    let source = Source::from_tracker(&cfg.tracker);
    if source == Source::Github {
        return github_number(text);
    }
    let key = if source == Source::Files {
        text.to_owned()
    } else {
        text.to_uppercase()
    };
    Ok(Ref {
        source,
        key,
        url: None,
    })
}

fn github_number(text: &str) -> Result<Ref, String> {
    match text.parse::<u64>() {
        Ok(n) if n > 0 => Ok(Ref {
            source: Source::Github,
            key: n.to_string(),
            url: None,
        }),
        _ => Err(format!("{text:?} isn't a GitHub issue number")),
    }
}

/// Everything the user pasted, split into the tickets it names.
pub fn split(text: &str) -> Vec<&str> {
    text.split(|c: char| c.is_whitespace() || c == ',')
        .filter(|s| !s.is_empty())
        .collect()
}

pub fn ticket_folder(repo: &Path) -> PathBuf {
    repo.join(FOLDER).join("tickets")
}

pub fn ticket_file(repo: &Path, key: &str) -> PathBuf {
    ticket_folder(repo).join(format!("{key}.md"))
}

/// The first `# ` heading of a ticket file, else its first line.
pub fn title_of(text: &str) -> String {
    let first = text
        .lines()
        .find_map(|l| l.strip_prefix("# "))
        .or_else(|| text.lines().map(str::trim).find(|l| !l.is_empty()))
        .unwrap_or("Untitled ticket");
    first.trim().chars().take(MAX_TITLE).collect()
}

fn create(repo: &Path, title: &str, r: &Ref, text: Option<&str>) -> Result<PathBuf, String> {
    let ticket = Ticket {
        source: r.source.name().to_owned(),
        key: r.key.clone(),
        url: r.url.clone(),
    };
    let dir = state::init(&jobs_dir(repo), title, ticket)?;
    if let Some(text) = text {
        write_issue(&dir, text)?;
    }
    Ok(dir)
}

pub fn write_issue(job_dir: &Path, text: &str) -> Result<(), String> {
    let path = job_dir.join(job::ISSUE);
    fs::write(&path, text).map_err(|e| format!("couldn't write {}: {e}", path.display()))
}

/// Makes a job for one ticket. GitHub and local tickets are copied in now; Linear and Plane
/// tickets are read by the agent when the job starts.
pub async fn hand_in(
    repo: &Path,
    cfg: &Config,
    forge: &impl Forge,
    text: &str,
) -> Result<PathBuf, String> {
    let r = parse(text, cfg)?;
    match r.source {
        Source::Github => {
            let issue = forge.issue(repo, r.key.parse().unwrap_or_default()).await?;
            let r = Ref {
                url: issue.url.clone().or(r.url),
                ..r
            };
            create(repo, &issue.title, &r, Some(&issue.text))
        }
        Source::Files => {
            let path = ticket_file(repo, &r.key);
            let body = fs::read_to_string(&path)
                .map_err(|_| format!("there's no ticket file {}", path.display()))?;
            create(repo, &title_of(&body), &r, Some(&body))
        }
        Source::Linear | Source::Plane => create(repo, &r.key, &r, None),
    }
}

/// A ticket picked from the list, with the text the window already read from its tracker.
#[derive(Debug, Deserialize)]
pub struct Picked {
    pub source: String,
    pub key: String,
    pub url: Option<String>,
    pub title: String,
    pub text: String,
}

pub fn hand_in_picked(repo: &Path, p: &Picked) -> Result<PathBuf, String> {
    let source = match p.source.as_str() {
        "github" => Source::Github,
        "linear" => Source::Linear,
        "plane" => Source::Plane,
        other => return Err(format!("{other:?} isn't a tracker the factory reads")),
    };
    if !key_ok(&p.key) {
        return Err(format!("{:?} isn't a ticket id", p.key));
    }
    let url = p.url.as_deref().map(str::trim).filter(|u| !u.is_empty());
    let url_ok = |u: &str| {
        (u.starts_with("https://") || u.starts_with("http://"))
            && u.len() <= MAX_URL
            && !u.chars().any(|c| c.is_whitespace() || c.is_control())
    };
    if url.is_some_and(|u| !url_ok(u)) {
        return Err("the ticket's address isn't a web address".into());
    }
    let title: String = p.title.trim().chars().take(MAX_TITLE).collect();
    let text = p.text.trim();
    if title.is_empty() || text.is_empty() {
        return Err("the ticket has no title or text".into());
    }
    if text.len() > MAX_PICKED {
        return Err("the ticket's text is too long to hand in".into());
    }
    let r = Ref {
        source,
        key: p.key.clone(),
        url: url.map(str::to_owned),
    };
    create(repo, &title, &r, Some(text))
}

/// A ticket the user pasted as text, with no tracker behind it.
pub fn hand_in_text(repo: &Path, text: &str) -> Result<PathBuf, String> {
    let text = text.trim();
    if text.is_empty() {
        return Err("the ticket is empty".into());
    }
    let key = format!("note-{}", unique_number());
    let r = Ref {
        source: Source::Files,
        key,
        url: None,
    };
    let dir = create(repo, &title_of(text), &r, Some(text))?;
    state::update(&dir, |j| j.ticket.source = "text".into())?;
    Ok(dir)
}

fn unique_number() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis())
}

/// The reader's answer: line 1 `found` or `missing`, line 2 the title, then the ticket.
pub fn read_answer(answer: &str) -> Result<(String, String), String> {
    let mut lines = answer.trim().lines();
    let first = lines
        .next()
        .unwrap_or("")
        .trim()
        .trim_matches('*')
        .to_lowercase();
    let rest: Vec<&str> = lines.collect();
    if first != FOUND {
        let why = rest.join(" ");
        let why = why.trim();
        return Err(if why.is_empty() {
            "the agent couldn't read the ticket".into()
        } else {
            why.to_owned()
        });
    }
    let title = rest
        .first()
        .map(|t| t.trim().trim_start_matches("# ").to_owned())
        .unwrap_or_default();
    let body = rest.get(1..).map(|l| l.join("\n")).unwrap_or_default();
    if title.is_empty() || body.trim().is_empty() {
        return Err("the agent's copy of the ticket was empty".into());
    }
    let title: String = title.chars().take(MAX_TITLE).collect();
    Ok((title.clone(), format!("# {title}\n\n{}\n", body.trim())))
}

/// The read tools of the user's connection to the tracker, such as `mcp__linear__get_issue`.
pub fn tracker_read_tools(tools: &[String], tracker: &str) -> Vec<String> {
    tools
        .iter()
        .filter(|t| {
            let lower = t.to_lowercase();
            let Some((server, tool)) = lower.trim_start_matches("mcp__").rsplit_once("__") else {
                return false;
            };
            server.contains(tracker) && READ_VERBS.iter().any(|v| tool.starts_with(v))
        })
        .cloned()
        .collect()
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    #[test]
    fn only_the_trackers_read_tools_are_picked() {
        let tools: Vec<String> = [
            "mcp__claude_ai_Linear__get_issue",
            "mcp__claude_ai_Linear__list_comments",
            "mcp__claude_ai_Linear__create_comment",
            "mcp__linear__update_issue",
            "mcp__plane__get_work_item",
            "mcp__maiker__maiker_list",
        ]
        .iter()
        .map(|s| (*s).to_owned())
        .collect();
        assert_eq!(
            tracker_read_tools(&tools, "linear"),
            [
                "mcp__claude_ai_Linear__get_issue",
                "mcp__claude_ai_Linear__list_comments"
            ]
        );
        assert_eq!(
            tracker_read_tools(&tools, "plane"),
            ["mcp__plane__get_work_item"]
        );
    }

    pub(crate) fn cfg(tracker: &str) -> Config {
        Config {
            tracker: tracker.into(),
            project: None,
            workspace: None,
            plane_url: None,
            concurrency: 1,
            round_cap: 2,
            pause_all: false,
            checks: vec![],
            base: None,
            prepare: vec![],
            branch: "factory/{id}-{slug}".into(),
            pr_footer: None,
            protected_paths: vec![],
            check_timeout_s: 60,
        }
    }

    #[test]
    fn links_say_where_they_are_from() {
        let linear = cfg("linear");
        let r = parse("https://linear.app/acme/issue/eng-412/fix-login", &linear).unwrap();
        assert_eq!((r.source, r.key.as_str()), (Source::Linear, "ENG-412"));
        let r = parse("https://github.com/o/r/issues/77", &linear).unwrap();
        assert_eq!((r.source, r.key.as_str()), (Source::Github, "77"));
        let r = parse("http://192.168.1.2/ws/browse/APP-3/", &linear).unwrap();
        assert_eq!((r.source, r.key.as_str()), (Source::Plane, "APP-3"));
        assert!(parse("https://example.com/whatever", &linear).is_err());
    }

    #[test]
    fn bare_ids_follow_the_tracker_setting() {
        assert_eq!(
            parse("eng-9", &cfg("linear")).unwrap().source,
            Source::Linear
        );
        assert_eq!(parse("APP-1", &cfg("plane")).unwrap().source, Source::Plane);
        assert_eq!(parse("#12", &cfg("linear")).unwrap().source, Source::Github);
        assert_eq!(parse("12", &cfg("github")).unwrap().key, "12");
        assert!(parse("ENG-1", &cfg("github")).is_err());
        assert!(parse("../x", &cfg("files")).is_err());
        assert_eq!(split("ENG-1, ENG-2\n#3"), ["ENG-1", "ENG-2", "#3"]);
    }

    #[test]
    fn the_readers_answer_becomes_the_ticket() {
        let (title, text) =
            read_answer("found\nFix login\nIt 500s on Safari.\n\nComment: also Firefox").unwrap();
        assert_eq!(title, "Fix login");
        assert!(text.starts_with("# Fix login\n\nIt 500s"));
        assert_eq!(
            read_answer("missing\nNo Linear tools here.").unwrap_err(),
            "No Linear tools here."
        );
        assert!(read_answer("found\nTitle only").is_err());
    }

    #[test]
    fn picked_tickets_keep_their_tracker_and_text() {
        let repo = crate::factory::state::tests::temp("picked");
        let picked = |source: &str, key: &str, url: Option<&str>| Picked {
            source: source.into(),
            key: key.into(),
            url: url.map(str::to_owned),
            title: " Export times out ".into(),
            text: "# Export times out\n\nIt hangs.".into(),
        };
        let dir = hand_in_picked(
            &repo,
            &picked(
                "linear",
                "ENG-412",
                Some("https://linear.app/a/issue/ENG-412"),
            ),
        )
        .unwrap();
        let job = job::load(&dir).unwrap();
        assert_eq!(
            (job.ticket.source.as_str(), job.ticket.key.as_str()),
            ("linear", "ENG-412")
        );
        assert_eq!(job.title, "Export times out");
        assert!(
            fs::read_to_string(dir.join(job::ISSUE))
                .unwrap()
                .contains("It hangs.")
        );
        assert!(hand_in_picked(&repo, &picked("text", "x", None)).is_err());
        assert!(hand_in_picked(&repo, &picked("plane", "../x", None)).is_err());
        assert!(hand_in_picked(&repo, &picked("plane", "ENG-1", Some("javascript:x"))).is_err());
        let _ = fs::remove_dir_all(&repo);
    }

    #[test]
    fn titles_come_from_the_heading() {
        assert_eq!(title_of("intro\n# Real title\nbody"), "Real title");
        assert_eq!(title_of("\n  First line\nmore"), "First line");
    }
}
