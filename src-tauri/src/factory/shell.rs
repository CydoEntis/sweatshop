//! Running git, gh and the repository's own commands for the factory, with no terminal to
//! answer a prompt and a time limit on anything that could hang.

use std::path::Path;
use std::process::Stdio;
use std::time::Duration;

use crate::agents::programs;

/// git and gh calls that talk to GitHub get this long.
pub const NETWORK_LIMIT: Duration = Duration::from_secs(300);
const NO_PROMPTS: [(&str, &str); 3] = [
    ("GIT_TERMINAL_PROMPT", "0"),
    ("GIT_EDITOR", "true"),
    ("GH_PROMPT_DISABLED", "1"),
];
/// A failed command's message keeps this much of its output.
const DETAIL_CHARS: usize = 1500;

pub struct Ran {
    /// None when it was stopped for taking too long.
    pub code: Option<i32>,
    pub output: String,
    pub stdout: String,
}

impl Ran {
    pub fn ok(&self) -> bool {
        self.code == Some(0)
    }
}

async fn run(mut cmd: tokio::process::Command, dir: &Path, limit: Duration) -> Result<Ran, String> {
    cmd.current_dir(dir)
        .envs(NO_PROMPTS)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let child = cmd.spawn().map_err(|e| e.to_string())?;
    match tokio::time::timeout(limit, child.wait_with_output()).await {
        Ok(Ok(out)) => {
            let stdout = String::from_utf8_lossy(&out.stdout).into_owned();
            let stderr = String::from_utf8_lossy(&out.stderr);
            Ok(Ran {
                code: Some(out.status.code().unwrap_or(-1)),
                output: format!("{stdout}{stderr}"),
                stdout,
            })
        }
        Ok(Err(e)) => Err(e.to_string()),
        Err(_) => Ok(Ran {
            code: None,
            output: format!("Stopped after {} seconds.", limit.as_secs()),
            stdout: String::new(),
        }),
    }
}

/// One of the tools the factory needs, by name on PATH.
pub async fn tool(name: &str, args: &[&str], dir: &Path, limit: Duration) -> Result<Ran, String> {
    let path =
        programs::find(name).ok_or_else(|| format!("{name} isn't installed or isn't on PATH"))?;
    let mut cmd = programs::command(&path);
    cmd.args(args);
    run(cmd, dir, limit)
        .await
        .map_err(|e| format!("couldn't run {name}: {e}"))
}

/// Runs the tool and returns its trimmed output, or an error that says what failed and why.
pub async fn tool_ok(
    name: &str,
    args: &[&str],
    dir: &Path,
    limit: Duration,
) -> Result<String, String> {
    let ran = tool(name, args, dir, limit).await?;
    if ran.ok() {
        return Ok(ran.stdout.trim().to_owned());
    }
    let detail = programs::tail(ran.output.trim(), DETAIL_CHARS);
    Err(format!("`{name} {}` failed: {detail}", args.join(" ")))
}

pub async fn git(dir: &Path, args: &[&str]) -> Result<String, String> {
    tool_ok("git", args, dir, NETWORK_LIMIT).await
}

/// A command line from the repository's settings, through the system's shell.
pub async fn shell(command: &str, dir: &Path, limit: Duration) -> Result<Ran, String> {
    let mut cmd = if cfg!(windows) {
        let mut c = programs::command(Path::new("cmd"));
        c.args(["/C", command]);
        c
    } else {
        let mut c = programs::scoped_command(Path::new("sh"), "factory command");
        c.args(["-c", command]);
        c
    };
    cmd.env("CI", "1");
    run(cmd, dir, limit)
        .await
        .map_err(|e| format!("couldn't run `{command}`: {e}"))
}

/// The last lines of a command's output, for a report.
pub fn last_lines(text: &str, count: usize) -> String {
    let lines: Vec<&str> = text.trim_end().lines().collect();
    lines[lines.len().saturating_sub(count)..].join("\n")
}
