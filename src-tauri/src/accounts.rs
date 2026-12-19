//! What this computer can run, and who it is signed in as: Claude Code, Codex and the GitHub
//! command-line tool, plus a connection check for another machine over SSH. Read-only: nothing
//! here signs in, out, or changes a setting.

use std::path::Path;
use std::process::Stdio;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::programs;

/// A program that never answers must not leave Settings spinning.
const CHECK_TIMEOUT: Duration = Duration::from_secs(15);
/// ssh gives up on a dead host after this; the whole check after `CHECK_TIMEOUT`.
const SSH_CONNECT_SECS: &str = "8";
const MAX_HOST: usize = 255;

struct Ran {
    ok: bool,
    out: String,
    err: String,
}

/// Runs a program to completion and keeps both streams, whatever its exit code.
async fn capture(program: &Path, args: &[&str]) -> Result<Ran, String> {
    let mut cmd = programs::command(program);
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env("GH_PROMPT_DISABLED", "1")
        .kill_on_drop(true);
    let out = tokio::time::timeout(CHECK_TIMEOUT, cmd.output())
        .await
        .map_err(|_| format!("{} didn't answer in time", program.display()))?
        .map_err(|e| format!("couldn't run {}: {e}", program.display()))?;
    Ok(Ran {
        ok: out.status.success(),
        out: String::from_utf8_lossy(&out.stdout).trim().to_owned(),
        err: String::from_utf8_lossy(&out.stderr).trim().to_owned(),
    })
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    installed: bool,
    version: Option<String>,
    /// None when the program couldn't say.
    signed_in: Option<bool>,
    /// Who or how it is signed in, in a few words.
    who: Option<String>,
    /// Why a check failed.
    detail: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Accounts {
    claude: Account,
    codex: Account,
    github: Account,
}

fn first_line(text: &str) -> Option<String> {
    text.lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .map(str::to_owned)
}

async fn version(program: &Path) -> Option<String> {
    capture(program, &["--version"])
        .await
        .ok()
        .and_then(|r| first_line(&r.out))
}

/// Reads `claude auth status --json`.
fn claude_who(json: &Value) -> (Option<bool>, Option<String>) {
    let signed_in = json.get("loggedIn").and_then(Value::as_bool);
    let text = |key: &str| {
        json.get(key)
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
    };
    let who = match (text("email"), text("subscriptionType"), text("authMethod")) {
        (Some(email), Some(plan), _) => Some(format!("{email} · {plan} plan")),
        (Some(email), None, _) => Some(email.to_owned()),
        (None, _, Some(method)) => Some(format!("signed in with {method}")),
        _ => None,
    };
    (signed_in, who)
}

async fn claude() -> Account {
    let Some(program) = programs::find("claude") else {
        return Account::default();
    };
    let mut account = Account {
        installed: true,
        version: version(&program).await,
        ..Account::default()
    };
    match capture(&program, &["auth", "status", "--json"]).await {
        Ok(ran) => match serde_json::from_str::<Value>(&ran.out) {
            Ok(json) => (account.signed_in, account.who) = claude_who(&json),
            Err(_) => account.detail = first_line(&ran.err).or_else(|| first_line(&ran.out)),
        },
        Err(e) => account.detail = Some(e),
    }
    account
}

async fn codex() -> Account {
    let Some(program) = programs::find("codex") else {
        return Account::default();
    };
    let mut account = Account {
        installed: true,
        version: version(&program).await,
        ..Account::default()
    };
    match capture(&program, &["login", "status"]).await {
        // Codex prints the status on stderr in some versions and stdout in others.
        Ok(ran) => {
            let said = first_line(&ran.out).or_else(|| first_line(&ran.err));
            account.signed_in = Some(ran.ok);
            if ran.ok {
                account.who = said;
            } else {
                account.detail = said;
            }
        }
        Err(e) => account.detail = Some(e),
    }
    account
}

/// The account name in `gh auth status`: "Logged in to github.com account NAME (…)".
fn gh_account(status: &str) -> Option<String> {
    status
        .split_once(" account ")
        .and_then(|(_, rest)| rest.split_whitespace().next())
        .map(str::to_owned)
}

async fn github() -> Account {
    let Some(program) = programs::find("gh") else {
        return Account::default();
    };
    let mut account = Account {
        installed: true,
        version: version(&program).await,
        ..Account::default()
    };
    match capture(&program, &["auth", "status"]).await {
        Ok(ran) => {
            let text = format!("{}\n{}", ran.out, ran.err);
            account.signed_in = Some(ran.ok);
            if ran.ok {
                account.who = gh_account(&text);
            } else {
                account.detail = first_line(&text);
            }
        }
        Err(e) => account.detail = Some(e),
    }
    account
}

#[tauri::command]
pub async fn accounts() -> Accounts {
    let (claude, codex, github) = tokio::join!(claude(), codex(), github());
    Accounts {
        claude,
        codex,
        github,
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MachineCheck {
    host: String,
    port: Option<u16>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MachineStatus {
    reachable: bool,
    detail: Option<String>,
    claude: Option<String>,
    codex: Option<String>,
}

/// An ssh destination: a name from the user's ssh config, a host, or user@host. It goes on
/// ssh's command line, so anything that could read as an option is refused.
fn check_host(host: &str) -> Result<(), String> {
    let ok = !host.is_empty()
        && host.len() <= MAX_HOST
        && !host.starts_with('-')
        && host.matches('@').count() <= 1
        && host
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | '@'));
    if ok {
        Ok(())
    } else {
        Err(format!(
            "{host:?} isn't an ssh host: use a name from your ssh config, a host, or user@host"
        ))
    }
}

/// Splits the remote output at the marker and keeps a part only when it reads like a version.
fn remote_version(part: &str) -> Option<String> {
    let line = first_line(part)?;
    let lower = line.to_ascii_lowercase();
    let missing = lower.contains("not found")
        || lower.contains("not recognized")
        || lower.contains("no such");
    (!missing && line.chars().any(|c| c.is_ascii_digit())).then_some(line)
}

const MARKER: &str = "--sweatshop--";

/// Connects with the user's own keys (never a password prompt) and asks the machine which
/// agents it has.
#[tauri::command]
pub async fn machine_check(check: MachineCheck) -> Result<MachineStatus, String> {
    check_host(&check.host)?;
    let ssh = programs::find("ssh").ok_or("ssh isn't installed or isn't on PATH")?;
    let port = check.port.map(|p| p.to_string());
    let timeout = format!("ConnectTimeout={SSH_CONNECT_SECS}");
    let mut args: Vec<&str> = vec!["-o", "BatchMode=yes", "-o", &timeout];
    if let Some(port) = &port {
        args.extend(["-p", port]);
    }
    // A fixed command: nothing the user typed reaches the remote shell.
    let remote = format!("claude --version; echo {MARKER}; codex --version");
    args.extend(["--", &check.host, &remote]);
    let ran = capture(&ssh, &args).await?;
    let (claude_part, codex_part) = ran.out.split_once(MARKER).unwrap_or((&ran.out, ""));
    // ssh exits 255 for its own failures; any other exit means the commands ran.
    let reached = ran.out.contains(MARKER);
    Ok(MachineStatus {
        reachable: reached,
        detail: (!reached).then(|| programs::tail(&ran.err, 300)),
        claude: remote_version(claude_part),
        codex: remote_version(codex_part),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn claude_status_reads_the_account() {
        let json: Value =
            serde_json::json!({ "loggedIn": true, "email": "a@b.c", "subscriptionType": "max" });
        assert_eq!(
            claude_who(&json),
            (Some(true), Some("a@b.c · max plan".into()))
        );
        let out: Value = serde_json::json!({ "loggedIn": false });
        assert_eq!(claude_who(&out), (Some(false), None));
    }

    #[test]
    fn gh_status_names_the_account() {
        let text = "github.com\n  ✓ Logged in to github.com account cody (keyring)\n";
        assert_eq!(gh_account(text), Some("cody".into()));
    }

    #[test]
    fn hosts_that_could_be_options_are_refused() {
        assert!(check_host("pi").is_ok());
        assert!(check_host("cody@192.168.1.50").is_ok());
        assert!(check_host("build-box.local").is_ok());
        for bad in [
            "",
            "-oProxyCommand=x",
            "a b",
            "a;b",
            "a@b@c",
            "host:22",
            "$(x)",
        ] {
            assert!(check_host(bad).is_err(), "{bad} should be refused");
        }
    }

    #[test]
    fn remote_versions_skip_missing_programs() {
        assert_eq!(
            remote_version("2.1.3 (Claude Code)\n"),
            Some("2.1.3 (Claude Code)".into())
        );
        assert_eq!(remote_version("bash: codex: command not found"), None);
        assert_eq!(remote_version(""), None);
    }
}
