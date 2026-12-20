//! Bringing a project in from somewhere else: the user's GitHub repositories through the
//! GitHub command-line tool (`gh`), and cloning a repository into a folder on this computer.
//! Sweatshop never stores a GitHub token: `gh` and git use the sign-in the user already has.

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::agents::programs;
use crate::projects::git::git_program;
use crate::projects::place::check_folder;
use crate::remote::{self, Machine, Ran, quote};
use crate::validate;

/// A clone on another machine can take a while on a slow link.
const REMOTE_CLONE_LIMIT: Duration = Duration::from_secs(900);

/// GitHub's largest page. The list is sorted by last push, so these are the repos in use.
const REPOS_LISTED: &str = "100";
const MAX_SOURCE: usize = 300;
const MAX_REPO_NAME: usize = 100;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GhRepo {
    /// `owner/name`, which is also what gets cloned.
    full_name: String,
    description: Option<String>,
    private: bool,
    /// When anyone last pushed to it, as GitHub writes it (ISO 8601).
    pushed_at: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase", tag = "state")]
pub enum GhRepos {
    Ok {
        repos: Vec<GhRepo>,
    },
    /// `gh` is not installed, or not where a desktop launch can find it.
    Missing,
    /// `gh` is there but said no, usually because nobody ran `gh auth login`.
    SignedOut {
        detail: String,
    },
}

/// The fields of GitHub's repository object this needs.
#[derive(Deserialize)]
struct ApiRepo {
    full_name: String,
    description: Option<String>,
    private: bool,
    pushed_at: Option<String>,
}

/// Runs `gh` or git here with nothing able to stop for a password, returning what it printed.
async fn run(program: &Path, args: &[&str]) -> Result<String, String> {
    let mut cmd = programs::command(program);
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        // There is no terminal to answer a password or passphrase prompt, so fail instead of hanging.
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GH_PROMPT_DISABLED", "1");
    if std::env::var_os("GIT_SSH_COMMAND").is_none() {
        cmd.env("GIT_SSH_COMMAND", "ssh -o BatchMode=yes");
    }
    let out = cmd
        .output()
        .await
        .map_err(|e| format!("couldn't run {}: {e}", program.display()))?;
    Ran::from(out).into_stdout()
}

/// The repositories the signed-in GitHub user owns, collaborates on or reaches through an
/// organization, most recently pushed first.
#[tauri::command]
pub async fn github_repos() -> Result<GhRepos, String> {
    let Some(gh) = programs::find("gh") else {
        return Ok(GhRepos::Missing);
    };
    let args = [
        "api",
        "-X",
        "GET",
        "user/repos",
        "-f",
        &format!("per_page={REPOS_LISTED}"),
        "-f",
        "sort=pushed",
        "-f",
        "affiliation=owner,collaborator,organization_member",
    ];
    let json = match run(&gh, &args).await {
        Ok(json) => json,
        Err(detail) => return Ok(GhRepos::SignedOut { detail }),
    };
    let repos: Vec<ApiRepo> = serde_json::from_str(&json)
        .map_err(|e| format!("GitHub sent a repository list Sweatshop can't read: {e}"))?;
    Ok(GhRepos::Ok {
        repos: repos.into_iter().map(GhRepo::from).collect(),
    })
}

impl From<ApiRepo> for GhRepo {
    fn from(r: ApiRepo) -> GhRepo {
        GhRepo {
            full_name: r.full_name,
            description: r.description,
            private: r.private,
            pushed_at: r.pushed_at,
        }
    }
}

/// Where a clone can come from.
#[derive(Debug, PartialEq)]
enum Source {
    /// `owner/name` on GitHub.
    GitHub(String),
    /// An https, ssh or `git@host:path` address.
    Url(String),
}

impl Source {
    /// The text the boss gave: `owner/name` or the address.
    fn text(&self) -> &str {
        match self {
            Source::GitHub(s) | Source::Url(s) => s,
        }
    }

    /// The address git clones from.
    fn url(&self) -> String {
        match self {
            Source::GitHub(repo) => format!("https://github.com/{repo}.git"),
            Source::Url(url) => url.clone(),
        }
    }
}

fn plain_name(name: &str) -> bool {
    name != "."
        && name != ".."
        && validate::plain(name, MAX_REPO_NAME, |c| {
            c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.')
        })
}

/// Accepts only addresses git reaches over the network, so nothing here can name a local
/// file, a helper program (`ext::`) or a flag.
fn parse_source(text: &str) -> Result<Source, String> {
    let text = text.trim();
    let bad = text.is_empty()
        || text.len() > MAX_SOURCE
        || text.starts_with('-')
        || text.chars().any(|c| c.is_whitespace() || c.is_control());
    if bad {
        return Err("that isn't a repository address".into());
    }
    if let Some((owner, name)) = text.split_once('/')
        && !text.contains(':')
        && plain_name(owner)
        && plain_name(name)
    {
        return Ok(Source::GitHub(text.to_owned()));
    }
    let lower = text.to_ascii_lowercase();
    let network = lower.starts_with("https://") || lower.starts_with("ssh://");
    let scp_like = text.split_once(':').is_some_and(|(host, path)| {
        host.contains('@') && !host.contains('/') && !path.is_empty() && !path.starts_with('/')
    });
    if network || scp_like {
        Ok(Source::Url(text.to_owned()))
    } else {
        Err("paste an https or ssh address, or owner/name for GitHub".into())
    }
}

/// The folder name a clone gets: the last part of the address, without `.git`.
fn folder_name(source: &Source) -> Result<String, String> {
    let text = source.text();
    let last = text
        .trim_end_matches('/')
        .rsplit(['/', ':'])
        .next()
        .unwrap_or_default();
    let name = last.strip_suffix(".git").unwrap_or(last);
    if plain_name(name) {
        Ok(name.to_owned())
    } else {
        Err(format!("can't tell what to call the folder for {text}"))
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Cloned {
    path: String,
    /// The folder was already a clone, so nothing was downloaded.
    already: bool,
}

/// Clones `source` into a new folder inside `parent` and returns its path.
#[tauri::command]
pub async fn git_clone(
    source: String,
    parent: String,
    machine: Option<Machine>,
) -> Result<Cloned, String> {
    let source = parse_source(&source)?;
    let name = folder_name(&source)?;
    match machine {
        Some(machine) => clone_there(&machine, &source, &name, &parent).await,
        None => clone_here(&source, &name, &parent).await,
    }
}

async fn clone_here(source: &Source, name: &str, parent: &str) -> Result<Cloned, String> {
    check_folder(parent)?;
    // Built from what the user picked rather than the canonical path, which on Windows reads \\?\C:\…
    let dest: PathBuf = Path::new(parent).join(name);
    let shown = dest.display().to_string();
    if dest.exists() {
        if dest.join(".git").exists() {
            return Ok(Cloned {
                path: shown,
                already: true,
            });
        }
        return Err(format!("{shown} already exists and isn't a git repository"));
    }
    let dest_arg = dest.to_string_lossy();
    let result = match (source, programs::find("gh")) {
        // gh clones private repositories with its own sign-in, even when git has none.
        (Source::GitHub(repo), Some(gh)) => run(&gh, &["repo", "clone", repo, &dest_arg]).await,
        _ => run(&git_program()?, &["clone", "--", &source.url(), &dest_arg]).await,
    };
    result.map_err(|e| format!("couldn't clone: {e}"))?;
    Ok(Cloned {
        path: shown,
        already: false,
    })
}

/// The same clone, run on another machine with its own git (and gh, when it has it).
async fn clone_there(
    machine: &Machine,
    source: &Source,
    name: &str,
    parent: &str,
) -> Result<Cloned, String> {
    remote::check_path(parent)?;
    let ran = remote::run_ok(
        machine,
        &clone_script(source, name, parent),
        None,
        REMOTE_CLONE_LIMIT,
    )
    .await
    .map_err(|e| format!("couldn't clone on {}: {e}", machine.host))?;
    Ok(Cloned {
        path: remote::join(parent, name),
        already: ran.text().trim() == "already",
    })
}

fn clone_script(source: &Source, name: &str, parent: &str) -> String {
    // `./name` keeps a folder name from ever being read as an option.
    let into = quote(&format!("./{name}"));
    let git_clone = format!("git clone -- {} {into}", quote(&source.url()));
    let clone = match source {
        Source::GitHub(repo) => format!(
            "if command -v gh >/dev/null 2>&1; then gh repo clone {} {into}; else {git_clone}; fi",
            quote(repo),
        ),
        Source::Url(_) => git_clone,
    };
    format!(
        "mkdir -p {p} && cd {p} || exit 3; if [ -e {into} ]; then [ -d {into}/.git ] && {{ echo already; exit 0; }}; echo \"That folder already exists there and isn't a git repository\" >&2; exit 4; fi; export GIT_TERMINAL_PROMPT=0 GH_PROMPT_DISABLED=1; [ -n \"$GIT_SSH_COMMAND\" ] || export GIT_SSH_COMMAND='ssh -o BatchMode=yes'; {clone} >&2 && echo cloned",
        p = quote(parent),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn github_shorthand_and_network_addresses_are_accepted() {
        assert_eq!(
            parse_source("cydo/sweatshop"),
            Ok(Source::GitHub("cydo/sweatshop".into()))
        );
        assert!(matches!(
            parse_source("https://github.com/a/b.git"),
            Ok(Source::Url(_))
        ));
        assert!(matches!(
            parse_source("git@github.com:a/b.git"),
            Ok(Source::Url(_))
        ));
        assert!(matches!(
            parse_source("ssh://git@host/a/b"),
            Ok(Source::Url(_))
        ));
    }

    #[test]
    fn local_paths_helpers_and_flags_are_refused() {
        for bad in [
            "",
            "--upload-pack=evil",
            "ext::sh -c touch",
            "file:///etc",
            "/home/me/repo",
            "C:\\code\\repo",
            "../x/y",
            "a b/c",
            "http://plain.example/repo",
        ] {
            assert!(parse_source(bad).is_err(), "{bad} should be refused");
        }
    }

    #[test]
    fn a_far_github_clone_falls_back_to_git_into_a_dot_slash_folder() {
        let script = clone_script(&Source::GitHub("a/b".into()), "b", "/srv");
        assert!(script.starts_with("mkdir -p '/srv' && cd '/srv' || exit 3;"));
        assert!(script.contains(
            "then gh repo clone 'a/b' './b'; else git clone -- 'https://github.com/a/b.git' './b'; fi"
        ));
    }

    #[test]
    fn the_folder_is_named_after_the_repository() {
        let name = |s: &str| folder_name(&parse_source(s).unwrap());
        assert_eq!(name("cydo/sweatshop"), Ok("sweatshop".into()));
        assert_eq!(name("https://github.com/a/b.git"), Ok("b".into()));
        assert_eq!(
            name("git@github.com:a/road-map.git/"),
            Ok("road-map".into())
        );
        assert!(name("https://github.com/a/..").is_err());
    }
}
