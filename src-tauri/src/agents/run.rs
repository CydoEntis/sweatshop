//! Starting an agent's program, here or on another machine, and talking to it line by line.
//! What both providers' orders carry, and how they are checked, lives here too.

use std::path::{Path, PathBuf};
use std::process::Stdio;

use serde::Deserialize;
use serde_json::Value;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader, Lines};
use tokio::process::{Child, ChildStdin, ChildStdout, Command};
use tokio::task::JoinHandle;

use crate::agents::container::{self, Boxed, Engine};
use crate::agents::events::{Effort, PermissionMode};
use crate::agents::programs;
use crate::agents::sandbox::Mode;
use crate::projects::place::Place;
use crate::remote::far::{self, FarJob, Input};
use crate::remote::{self, Machine};
use crate::validate;

const STDERR_TAIL_CHARS: usize = 600;

/// A message the boss sends the foreman while it works.
#[derive(Debug)]
pub struct Say {
    pub text: String,
    pub images: Vec<String>,
}

/// What the boss can tell a running job: stop it, fire one helper of it, or say something.
pub struct Control {
    pub cancel: tokio::sync::oneshot::Receiver<()>,
    /// Ids of helpers to fire, as the events named them.
    pub fire: tokio::sync::mpsc::UnboundedReceiver<String>,
    /// Messages for the foreman, sent as they come.
    pub say: tokio::sync::mpsc::UnboundedReceiver<Say>,
}

impl Control {
    /// A job nobody will ever stop, for tests and one-off runs.
    #[cfg(test)]
    pub fn detached() -> (Self, tokio::sync::oneshot::Sender<()>) {
        let (tx, cancel) = tokio::sync::oneshot::channel();
        let (_, fire) = tokio::sync::mpsc::unbounded_channel();
        let (_, say) = tokio::sync::mpsc::unbounded_channel();
        (Control { cancel, fire, say }, tx)
    }
}

/// What every order carries, whichever provider runs it.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Order {
    pub job_id: String,
    pub folder: String,
    pub prompt: String,
    pub model: Option<String>,
    pub effort: Option<Effort>,
    pub permission_mode: PermissionMode,
    /// Pictures to send with the order.
    #[serde(default)]
    pub images: Vec<String>,
    /// Another computer to run on, over ssh; None runs here.
    #[serde(default)]
    pub machine: Option<Machine>,
    /// A side question (/btw): a throwaway copy of the session that leaves the foreman's own
    /// session as it was.
    #[serde(default)]
    pub side: bool,
    /// A factory station's limits; None for an order from the boss.
    #[serde(default)]
    pub guard: Option<Guard>,
    /// How the agent is fenced in; see `sandbox::Mode`.
    #[serde(default)]
    pub sandbox: Mode,
}

/// What a factory station may use. Nobody is watching to approve anything, so the run gets
/// only these tools and runs on its own only these commands; Claude Code refuses the rest.
#[derive(Debug, Default, Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Guard {
    /// Claude Code's built-in tools it may use; empty means none.
    pub tools: Vec<String>,
    /// Permission rules it may use without asking, like `Bash(git diff:*)`.
    pub allow: Vec<String>,
    /// Keeps the user's MCP servers, to read a ticket through them.
    pub mcp: bool,
}

const MAX_GUARD_ENTRY: usize = 400;

impl Guard {
    fn check(&self) -> Result<(), String> {
        let bad = self.tools.iter().chain(&self.allow).find(|e| {
            e.is_empty()
                || e.starts_with('-')
                || e.len() > MAX_GUARD_ENTRY
                || e.chars().any(char::is_control)
        });
        match bad {
            Some(entry) => Err(format!("invalid tool rule: {entry:?}")),
            None => Ok(()),
        }
    }
}

impl Order {
    /// Checks what came from the window and opens the folder the order runs in.
    pub fn check(&self, session_id: Option<&str>) -> Result<Place, String> {
        validate::job_id(&self.job_id)?;
        validate::prompt(&self.prompt)?;
        if let Some(id) = session_id {
            validate::session_id(id)?;
        }
        if let Some(model) = &self.model {
            validate::model(model)?;
        }
        if let Some(guard) = &self.guard {
            guard.check()?;
        }
        Place::open(&self.folder, self.machine.clone())
    }

    /// The Docker box the order runs in, when its session has one. Side questions go in too:
    /// on Windows the box sees the project at another path, so only the box finds the session.
    pub async fn boxed(
        &self,
        place: &Place,
        program: &str,
        pictures: &[PathBuf],
    ) -> Result<Option<Boxed>, String> {
        if self.sandbox != Mode::Docker {
            return Ok(None);
        }
        match place {
            Place::Here(dir) => container::prepare(&self.job_id, dir, program, pictures)
                .await
                .map(Some),
            Place::There(..) => {
                Err("Docker sandboxes run on this computer only, not over ssh".into())
            }
        }
    }
}

/// The end of a program's error output, where the reason usually is.
pub fn stderr_tail(text: &str) -> String {
    programs::tail(text.trim(), STDERR_TAIL_CHARS)
}

fn program_title(name: &str) -> &str {
    match name {
        "claude" => "Claude Code",
        "codex" => "Codex",
        other => other,
    }
}

/// The name of a signal that usually ends a program, as a shell would show it.
pub fn signal_name(signal: i32) -> Option<&'static str> {
    Some(match signal {
        1 => "SIGHUP",
        2 => "SIGINT",
        6 => "SIGABRT",
        9 => "SIGKILL",
        11 => "SIGSEGV",
        13 => "SIGPIPE",
        15 => "SIGTERM",
        _ => return None,
    })
}

fn with_errors(what: String, errors: &str) -> String {
    let tail = stderr_tail(errors);
    if tail.is_empty() {
        what
    } else {
        format!("{what}: {tail}")
    }
}

#[cfg(unix)]
fn exit_signal(status: &std::process::ExitStatus) -> Option<i32> {
    std::os::unix::process::ExitStatusExt::signal(status)
}

#[cfg(not(unix))]
fn exit_signal(_: &std::process::ExitStatus) -> Option<i32> {
    None
}

/// Why a program that failed stopped, in words the boss can read: a code, or the signal that
/// ended it.
pub fn why_it_stopped(name: &str, status: &std::process::ExitStatus, errors: &str) -> String {
    let title = program_title(name);
    let what = match (exit_signal(status), status.code()) {
        (Some(signal), _) => {
            let label = signal_name(signal).map_or_else(
                || format!("signal {signal}"),
                |n| format!("signal {signal} / {n}"),
            );
            // A kill from outside is often the kernel or systemd freeing memory, but nothing
            // here proves it, so it is only offered as a guess.
            let hint = if signal == 9 {
                ", often the system killing it when memory runs out"
            } else {
                ""
            };
            format!("{title} was stopped by the system ({label}){hint}")
        }
        (None, Some(code)) => format!("{title} exited with code {code}"),
        (None, None) => format!("{title} stopped: {status}"),
    };
    with_errors(what, errors)
}

/// The items of a JSON list; anything else has none.
pub fn items(value: &Value) -> impl Iterator<Item = &Value> {
    value.as_array().into_iter().flatten()
}

/// One of the agents' own programs, with the names its messages use.
pub struct Program {
    /// The file name, as on PATH.
    pub name: &'static str,
    /// The name the boss knows it by.
    pub title: &'static str,
    /// How to get it, for when it can't be found.
    pub install: &'static str,
}

impl Program {
    fn find(&self) -> Result<PathBuf, String> {
        programs::find(self.name).ok_or_else(|| programs::not_found(self.name, self.install))
    }

    fn here(&self, dir: Option<&Path>, args: &[String]) -> Result<(Command, PathBuf), String> {
        let path = self.find()?;
        let mut cmd = programs::scoped_command(&path, self.name);
        if let Some(dir) = dir {
            cmd.current_dir(dir);
        }
        cmd.args(args);
        Ok((cmd, path))
    }

    /// Starts the program with its input and output piped, and its errors too when kept.
    fn launch(&self, mut cmd: Command, keep_stderr: bool) -> std::io::Result<Child> {
        let stderr = if keep_stderr {
            Stdio::piped()
        } else {
            Stdio::null()
        };
        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(stderr)
            .kill_on_drop(true)
            .spawn()
    }

    fn launch_here(
        &self,
        dir: Option<&Path>,
        args: &[String],
        keep_stderr: bool,
    ) -> Result<Child, String> {
        let (cmd, path) = self.here(dir, args)?;
        self.launch(cmd, keep_stderr)
            .map_err(|e| format!("couldn't start {} ({}): {e}", self.title, path.display()))
    }

    /// Starts an order's run in the place: the program here, in its box when it has one, or a
    /// job on the machine that runs on when the connection drops.
    pub async fn start(
        &self,
        place: &Place,
        job_id: &str,
        args: &[String],
        input: Input,
        boxed: Option<Boxed>,
    ) -> Result<Running, String> {
        if let Some(b) = boxed {
            return self.start_boxed(b, args, input).await;
        }
        match place {
            Place::Here(dir) => {
                let child = self.launch_here(Some(dir), args, true)?;
                Ok(Running::Here(Box::new(
                    Local::new(self.name, child, input).await?,
                )))
            }
            Place::There(machine, dir) => {
                let job = far::start(machine, dir, job_id, self.name, args, input).await?;
                Ok(Running::There {
                    name: self.name,
                    host: machine.host.clone(),
                    job: Box::new(job),
                })
            }
        }
    }

    async fn start_boxed(
        &self,
        b: Boxed,
        args: &[String],
        input: Input,
    ) -> Result<Running, String> {
        let mut cmd = b.engine.command();
        cmd.args(&b.args).arg(self.name).args(args);
        let child = self
            .launch(cmd, true)
            .map_err(|e| format!("couldn't start {} in {}: {e}", self.title, b.engine.title()))?;
        let mut local = Local::new(self.name, child, input).await?;
        local.boxed = Some((b.engine, b.name));
        Ok(Running::Here(Box::new(local)))
    }

    /// A quick question to the program on this computer, outside any folder.
    pub async fn probe_here(&self, args: &[String], input: Input) -> Result<Probe, String> {
        let child = self.launch_here(None, args, false)?;
        Ok(Probe {
            agent: Running::Here(Box::new(Local::new(self.name, child, input).await?)),
            far: None,
        })
    }

    /// A quick question to the program in a folder; over ssh it runs as `probe_id`, so it can
    /// be stopped there too.
    pub async fn probe_in(
        &self,
        place: &Place,
        probe_id: &'static str,
        args: &[String],
        input: Input,
    ) -> Result<Probe, String> {
        let cmd = match place {
            Place::Here(dir) => self.here(Some(dir), args)?.0,
            Place::There(machine, dir) => remote::agent(machine, dir, probe_id, self.name, args)?,
        };
        let child = self
            .launch(cmd, false)
            .map_err(|e| format!("couldn't start {}: {e}", self.title))?;
        Ok(Probe {
            agent: Running::Here(Box::new(Local::new(self.name, child, input).await?)),
            far: place.machine().map(|machine| (machine.clone(), probe_id)),
        })
    }
}

/// A program running on this computer, with its pipes.
pub struct Local {
    name: &'static str,
    child: Child,
    /// None once the whole input went in and was closed.
    stdin: Option<ChildStdin>,
    lines: Lines<BufReader<ChildStdout>>,
    /// The error output, read in the background so the program never blocks on it.
    stderr: Option<JoinHandle<String>>,
    /// The Docker box it runs in. Killing the engine's client leaves the box running, so the
    /// box itself is removed when this goes.
    boxed: Option<(Engine, String)>,
}

impl Drop for Local {
    fn drop(&mut self) {
        if let (Some((engine, name)), Ok(rt)) =
            (self.boxed.take(), tokio::runtime::Handle::try_current())
        {
            rt.spawn(async move { engine.remove(&name).await });
        }
    }
}

impl Local {
    async fn new(name: &'static str, mut child: Child, input: Input) -> Result<Self, String> {
        let mut stdin = child
            .stdin
            .take()
            .ok_or_else(|| format!("{name} has no stdin"))?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| format!("{name} has no stdout"))?;
        let stderr = child.stderr.take().map(|mut stderr| {
            tokio::spawn(async move {
                let mut buf = String::new();
                // Only the tail is shown; a read error leaves whatever was read so far.
                let _ = stderr.read_to_string(&mut buf).await;
                buf
            })
        });
        let stdin = match input {
            Input::Lines => Some(stdin),
            Input::Whole(bytes) => {
                stdin
                    .write_all(&bytes)
                    .await
                    .map_err(|e| format!("couldn't hand the order to {name}: {e}"))?;
                None
            }
        };
        Ok(Local {
            name,
            child,
            stdin,
            lines: BufReader::new(stdout).lines(),
            stderr,
            boxed: None,
        })
    }

    async fn error_output(&mut self) -> String {
        match self.stderr.take() {
            Some(task) => task.await.unwrap_or_default(),
            None => String::new(),
        }
    }
}

/// A running agent: its own process here, or a job on another machine whose input and output
/// are files that outlive the connection.
pub enum Running {
    Here(Box<Local>),
    There {
        name: &'static str,
        host: String,
        job: Box<FarJob>,
    },
}

impl Running {
    pub async fn write_line(&mut self, line: &str) -> Result<(), String> {
        match self {
            Running::Here(local) => {
                let name = local.name;
                let stdin = local
                    .stdin
                    .as_mut()
                    .ok_or_else(|| format!("{name} has no stdin"))?;
                stdin
                    .write_all(format!("{line}\n").as_bytes())
                    .await
                    .map_err(|e| format!("couldn't talk to {name}: {e}"))
            }
            Running::There { job, .. } => job.write_line(line).await,
        }
    }

    /// Closes the program's input, which tells it nothing more is coming. Over ssh the input
    /// is a file the job already read whole, so there is nothing to close.
    pub fn close_input(&mut self) {
        if let Running::Here(local) = self {
            local.stdin = None;
        }
    }

    pub async fn next_line(&mut self) -> Result<Option<String>, String> {
        match self {
            Running::Here(local) => local
                .lines
                .next_line()
                .await
                .map_err(|e| format!("couldn't read {}'s output: {e}", local.name)),
            Running::There { job, .. } => job.next_line().await,
        }
    }

    /// The next JSON message. These programs speak one JSON object per line; anything else
    /// (a blank line, a stray warning) carries nothing.
    pub async fn next_json(&mut self) -> Result<Option<Value>, String> {
        while let Some(line) = self.next_line().await? {
            if let Ok(value) = serde_json::from_str(&line) {
                return Ok(Some(value));
            }
        }
        Ok(None)
    }

    pub async fn stop(&mut self) -> Result<(), String> {
        match self {
            Running::Here(local) => local
                .child
                .kill()
                .await
                .map_err(|e| format!("couldn't stop {}: {e}", local.name)),
            Running::There { job, .. } => {
                job.stop().await;
                Ok(())
            }
        }
    }

    /// Waits for the program to exit on its own; a failure comes back as the reason, with the
    /// end of its error output.
    pub async fn failure(self) -> Result<Option<String>, String> {
        match self {
            Running::Here(mut local) => {
                let status = local
                    .child
                    .wait()
                    .await
                    .map_err(|e| format!("{} didn't exit cleanly: {e}", local.name))?;
                let errors = local.error_output().await;
                Ok((!status.success()).then(|| why_it_stopped(local.name, &status, &errors)))
            }
            Running::There { name, host, job } => {
                let ended = job.ended().await?;
                Ok((ended.code != Some(0)).then(|| {
                    let title = program_title(name);
                    let what = match ended.code {
                        Some(code) => format!("{title} on {host} exited with code {code}"),
                        None => format!("{title} on {host} stopped without an exit code"),
                    };
                    with_errors(what, &ended.stderr)
                }))
            }
        }
    }

    /// Stops a program that keeps running after its work (an app server) and returns its error
    /// output. On another machine that output is only fetched when it's wanted, since that
    /// costs a round trip.
    pub async fn close(self, want_errors: bool) -> String {
        match self {
            Running::Here(mut local) => {
                // It is going either way; a kill that fails means it already went.
                let _ = local.child.kill().await;
                local.error_output().await
            }
            Running::There { mut job, .. } => {
                let errors = if want_errors {
                    job.ended().await.map(|e| e.stderr).unwrap_or_default()
                } else {
                    String::new()
                };
                job.stop().await;
                errors
            }
        }
    }
}

/// A quick question to a program (its models, skills or commands), stopped once answered.
pub struct Probe {
    pub agent: Running,
    far: Option<(Machine, &'static str)>,
}

impl Probe {
    pub async fn end(mut self) {
        // The answer is in, or never will be; the probe itself is of no further use.
        let _ = self.agent.stop().await;
        if let Some((machine, probe_id)) = &self.far {
            remote::stop_agent(machine, probe_id).await;
        }
    }
}

#[cfg(all(test, unix))]
mod stop_tests {
    use super::*;
    use std::os::unix::process::ExitStatusExt;
    use std::process::ExitStatus;

    #[test]
    fn signals_have_names() {
        assert_eq!(signal_name(9), Some("SIGKILL"));
        assert_eq!(signal_name(15), Some("SIGTERM"));
        assert_eq!(signal_name(1), Some("SIGHUP"));
        assert_eq!(signal_name(11), Some("SIGSEGV"));
        assert_eq!(signal_name(40), None);
    }

    #[test]
    fn a_kill_says_who_and_only_guesses_why() {
        let text = why_it_stopped("claude", &ExitStatus::from_raw(9), "");
        assert_eq!(
            text,
            "Claude Code was stopped by the system (signal 9 / SIGKILL), often the system killing it when memory runs out"
        );
        let term = why_it_stopped("claude", &ExitStatus::from_raw(15), "");
        assert_eq!(
            term,
            "Claude Code was stopped by the system (signal 15 / SIGTERM)"
        );
        assert!(!term.contains("memory"));
    }

    #[test]
    fn an_exit_code_comes_with_the_end_of_stderr() {
        let status = ExitStatus::from_raw(1 << 8);
        assert_eq!(
            why_it_stopped("codex", &status, "boom\n"),
            "Codex exited with code 1: boom"
        );
        assert_eq!(
            why_it_stopped("codex", &status, ""),
            "Codex exited with code 1"
        );
    }
}
