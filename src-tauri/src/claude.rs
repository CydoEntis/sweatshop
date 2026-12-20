//! Runs the user's own `claude` program as the foreman for one order and streams what it,
//! and the crew it hires, are doing.

use std::path::{Path, PathBuf};
use std::process::Stdio;

use serde::Deserialize;
use serde_json::Value;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};

use crate::events::{
    CrewOutcome, Effort, Finish, PermissionMode, Sink, WorkEvent, diff_lines, output_tail, send,
    shorten,
};
use crate::far;
use crate::place::Place;
use crate::remote::{self, Machine};
use crate::{images, programs, validate};

const STDERR_TAIL_CHARS: usize = 600;
const INSTALL_HINT: &str =
    "Install Claude Code from https://claude.com/claude-code and log in once in a terminal.";
/// The model name on a message Claude Code wrote itself, without asking the model.
const SYNTHETIC: &str = "<synthetic>";
/// The tools Claude Code uses to hire a helper agent (the name changed between releases).
const HIRE_TOOLS: [&str; 2] = ["Agent", "Task"];

fn mode_flag(mode: PermissionMode) -> &'static str {
    match mode {
        PermissionMode::AcceptEdits => "acceptEdits",
        PermissionMode::Plan => "plan",
        PermissionMode::BypassPermissions => "bypassPermissions",
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClaudeRun {
    job_id: String,
    folder: String,
    prompt: String,
    session_id: Option<String>,
    model: Option<String>,
    effort: Option<Effort>,
    permission_mode: PermissionMode,
    /// Pictures to send with the order.
    #[serde(default)]
    images: Vec<String>,
    /// Another computer to run on, over ssh; None runs here.
    #[serde(default)]
    machine: Option<Machine>,
    /// A side question (/btw): a throwaway copy of the session, with no tools, that leaves
    /// the foreman's own session as it was.
    #[serde(default)]
    side: bool,
}

pub fn check_folder(folder: &str) -> Result<PathBuf, String> {
    let path = Path::new(folder)
        .canonicalize()
        .map_err(|e| format!("can't open the folder {folder}: {e}"))?;
    if !path.is_dir() {
        return Err(format!("{} is not a folder", path.display()));
    }
    Ok(path)
}

fn check(run: &ClaudeRun) -> Result<Place, String> {
    validate::job_id(&run.job_id)?;
    validate::prompt(&run.prompt)?;
    if let Some(id) = &run.session_id {
        validate::session_id(id)?;
    }
    if let Some(model) = &run.model {
        validate::model(model)?;
    }
    Place::open(&run.folder, run.machine.clone())
}

impl ClaudeRun {
    pub fn job_id(&self) -> &str {
        &self.job_id
    }
}

/// Checks the order and runs it to the end; its events go to `sink` as they happen.
pub async fn execute(
    run: &ClaudeRun,
    sink: &dyn Sink,
    cancel: &mut tokio::sync::oneshot::Receiver<()>,
) -> Result<Finish, String> {
    let folder = check(run)?;
    drive(&folder, run, sink, cancel).await
}

fn args(run: &ClaudeRun, with_pictures: bool) -> Vec<String> {
    let mut args: Vec<String> = [
        "-p",
        "--output-format",
        "stream-json",
        "--verbose",
        "--include-partial-messages",
        // Without it a helper's words between tool calls never reach the window.
        "--forward-subagent-text",
        "--permission-mode",
        mode_flag(run.permission_mode),
    ]
    .map(str::to_owned)
    .to_vec();
    if let Some(id) = &run.session_id {
        args.extend(["--resume".to_owned(), id.clone()]);
        if run.side {
            args.push("--fork-session".to_owned());
        }
    }
    if run.side {
        // No tools and no MCP servers: it answers from what the session already knows.
        args.extend(
            [
                "--no-session-persistence",
                "--tools",
                "",
                "--strict-mcp-config",
            ]
            .map(str::to_owned),
        );
    }
    if !run.side {
        // It can't show its own question prompt without a terminal; Sweatshop's question
        // block (taught with the first order) is how it asks instead.
        args.extend(["--disallowedTools".to_owned(), "AskUserQuestion".to_owned()]);
    }
    if let Some(model) = &run.model {
        args.extend(["--model".to_owned(), model.clone()]);
    }
    if let Some(effort) = run.effort {
        args.extend(["--effort".to_owned(), effort.flag().to_owned()]);
    }
    // Pictures only travel inside a JSON message; a plain order stays plain text. Either way
    // they go over stdin, so they reach another machine too.
    if with_pictures {
        args.extend(["--input-format".to_owned(), "stream-json".to_owned()]);
    }
    args
}

async fn drive(
    folder: &Place,
    run: &ClaudeRun,
    on_event: &dyn Sink,
    cancel: &mut tokio::sync::oneshot::Receiver<()>,
) -> Result<Finish, String> {
    let pictures = images::check(&run.images)?;
    let args = args(run, !pictures.is_empty());
    let input = if pictures.is_empty() {
        run.prompt.clone()
    } else {
        order_with_images(&run.prompt, &pictures)?
    };
    let dir = match folder {
        Place::Here(dir) => dir,
        Place::There(machine, dir) => {
            return drive_far(machine, dir, run, &args, input, on_event, cancel).await;
        }
    };
    let program =
        programs::find("claude").ok_or_else(|| programs::not_found("claude", INSTALL_HINT))?;
    let shown = program.display().to_string();
    let mut cmd = programs::command(&program);
    cmd.current_dir(dir).args(&args);
    // The prompt goes in on stdin so a prompt that starts with "-" is never read as a flag.
    cmd.stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("couldn't start Claude Code ({shown}): {e}"))?;

    let mut stdin = child.stdin.take().ok_or("claude has no stdin")?;
    stdin
        .write_all(input.as_bytes())
        .await
        .map_err(|e| format!("couldn't hand the order to claude: {e}"))?;
    drop(stdin);

    let stdout = child.stdout.take().ok_or("claude has no stdout")?;
    let mut stderr = child.stderr.take().ok_or("claude has no stderr")?;
    let stderr_task = tokio::spawn(async move {
        let mut buf = String::new();
        // Only the tail is shown; a read error leaves whatever was read so far.
        let _ = stderr.read_to_string(&mut buf).await;
        buf
    });

    let mut lines = BufReader::new(stdout).lines();
    let mut reported_error = false;
    loop {
        tokio::select! {
            _ = &mut *cancel => {
                child.kill().await.map_err(|e| format!("couldn't stop claude: {e}"))?;
                return Ok(Finish::Cancelled);
            }
            line = lines.next_line() => {
                let line = line.map_err(|e| format!("couldn't read claude's output: {e}"))?;
                let Some(line) = line else { break };
                for event in parse_line(&line) {
                    reported_error |= matches!(event, WorkEvent::Error { .. });
                    send(on_event, event)?;
                }
            }
        }
    }

    let status = child
        .wait()
        .await
        .map_err(|e| format!("claude didn't exit cleanly: {e}"))?;
    let stderr_text = stderr_task.await.unwrap_or_default();
    if !status.success() && !reported_error {
        return Err(format!(
            "claude exited with {status}: {}",
            programs::tail(stderr_text.trim(), STDERR_TAIL_CHARS)
        ));
    }
    Ok(Finish::Done)
}

/// The same on another machine, where the order runs on even when the connection drops.
async fn drive_far(
    machine: &Machine,
    dir: &str,
    run: &ClaudeRun,
    args: &[String],
    input: String,
    on_event: &dyn Sink,
    cancel: &mut tokio::sync::oneshot::Receiver<()>,
) -> Result<Finish, String> {
    let mut job = far::start(
        machine,
        dir,
        &run.job_id,
        "claude",
        args,
        far::Input::Whole(input.into_bytes()),
    )
    .await?;
    let mut reported_error = false;
    loop {
        tokio::select! {
            _ = &mut *cancel => {
                job.stop().await;
                return Ok(Finish::Cancelled);
            }
            line = job.next_line() => {
                let Some(line) = line? else { break };
                for event in parse_line(&line) {
                    reported_error |= matches!(event, WorkEvent::Error { .. });
                    send(on_event, event)?;
                }
            }
        }
    }
    let ended = job.ended().await?;
    if ended.code != Some(0) && !reported_error {
        let code = ended
            .code
            .map_or_else(|| "no exit code".to_owned(), |c| c.to_string());
        return Err(format!(
            "claude on {} exited with {code}: {}",
            machine.host,
            programs::tail(ended.stderr.trim(), STDERR_TAIL_CHARS)
        ));
    }
    Ok(Finish::Done)
}

/// Built-in commands that do something useful without a terminal; the rest (model, config,
/// clear and the like) belong to Claude Code's own screen.
const HEADLESS_COMMANDS: [&str; 6] = [
    "compact",
    "context",
    "usage",
    "init",
    "recap",
    "security-review",
];
/// A local command, answered without asking the model, so listing the commands costs nothing.
const PROBE: &str = "/context";
const PROBE_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(25);

/// The skills and commands Claude Code offers in this folder: the user's, the project's and
/// the plugins' skills, plus the built-ins that work here.
#[tauri::command]
pub async fn claude_commands(
    folder: String,
    machine: Option<Machine>,
) -> Result<Vec<String>, String> {
    let place = Place::open(&folder, machine)?;
    let args: Vec<String> = [
        "-p",
        "--output-format",
        "stream-json",
        "--verbose",
        "--no-session-persistence",
    ]
    .map(str::to_owned)
    .to_vec();
    let mut cmd = match &place {
        Place::Here(dir) => {
            let program = programs::find("claude")
                .ok_or_else(|| programs::not_found("claude", INSTALL_HINT))?;
            let mut cmd = programs::command(&program);
            cmd.current_dir(dir).args(&args);
            cmd
        }
        Place::There(machine, dir) => {
            remote::agent(machine, dir, "claude-commands", "claude", &args)?
        }
    };
    let mut child = cmd
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| format!("couldn't start Claude Code: {e}"))?;
    let mut stdin = child.stdin.take().ok_or("claude has no stdin")?;
    stdin
        .write_all(PROBE.as_bytes())
        .await
        .map_err(|e| format!("couldn't ask claude for its commands: {e}"))?;
    drop(stdin);
    let mut lines = BufReader::new(child.stdout.take().ok_or("claude has no stdout")?).lines();
    let found = tokio::time::timeout(PROBE_TIMEOUT, async {
        while let Some(line) = lines
            .next_line()
            .await
            .map_err(|e| format!("couldn't read claude's output: {e}"))?
        {
            let Ok(value) = serde_json::from_str::<Value>(&line) else {
                continue;
            };
            if value["type"] == "system" && value["subtype"] == "init" {
                return Ok(commands_from_init(&value));
            }
        }
        Err("Claude Code ended without listing its commands".to_owned())
    })
    .await
    .map_err(|_| "Claude Code took too long to list its commands".to_owned());
    // The answer is in; the probe itself is of no use.
    let _ = child.kill().await;
    if let Some(machine) = place.machine() {
        remote::stop_agent(machine, "claude-commands").await;
    }
    found?
}

/// A model the user's Claude Code offers, as its own model menu lists it.
#[derive(Debug, serde::Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ClaudeModel {
    /// What `--model` takes: an alias like "opus" or a full name like "claude-opus-4-8".
    id: String,
    name: String,
    desc: String,
    /// Older models, which Claude Code lists under "more".
    older: bool,
    efforts: Vec<String>,
}

const MODELS_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(25);

/// Asks the user's Claude Code which models their login can use. Claude Code answers its
/// "initialize" control request with the same list its own /model menu shows; no order is sent,
/// so nothing is spent.
#[tauri::command]
pub async fn claude_models() -> Result<Vec<ClaudeModel>, String> {
    let program =
        programs::find("claude").ok_or_else(|| programs::not_found("claude", INSTALL_HINT))?;
    let mut child = programs::command(&program)
        .args([
            "-p",
            "--input-format",
            "stream-json",
            "--output-format",
            "stream-json",
            "--verbose",
            "--no-session-persistence",
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| format!("couldn't start Claude Code ({}): {e}", program.display()))?;
    let mut stdin = child.stdin.take().ok_or("claude has no stdin")?;
    let ask = serde_json::json!({
        "type": "control_request",
        "request_id": "sweatshop-models",
        "request": { "subtype": "initialize" },
    });
    stdin
        .write_all(format!("{ask}\n").as_bytes())
        .await
        .map_err(|e| format!("couldn't ask Claude Code for its models: {e}"))?;
    let mut lines = BufReader::new(child.stdout.take().ok_or("claude has no stdout")?).lines();
    let found = tokio::time::timeout(MODELS_TIMEOUT, async {
        while let Some(line) = lines
            .next_line()
            .await
            .map_err(|e| format!("couldn't read Claude Code's output: {e}"))?
        {
            let Ok(value) = serde_json::from_str::<Value>(&line) else {
                continue;
            };
            let reply = &value["response"];
            if value["type"] == "control_response" && reply["request_id"] == "sweatshop-models" {
                return match reply["subtype"].as_str() {
                    Some("success") => Ok(models_from_init(&reply["response"])),
                    _ => Err(format!(
                        "Claude Code wouldn't list its models: {}",
                        reply["error"].as_str().unwrap_or("no reason given")
                    )),
                };
            }
        }
        Err(
            "Claude Code ended without listing its models (it may be too old: update it)"
                .to_owned(),
        )
    })
    .await
    .map_err(|_| "Claude Code took too long to list its models".to_owned());
    drop(stdin);
    let _ = child.kill().await;
    found?
}

fn models_from_init(init: &Value) -> Vec<ClaudeModel> {
    let text = |m: &Value, key: &str| m[key].as_str().unwrap_or_default().trim().to_owned();
    init["models"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|m| {
            let id = m["value"].as_str()?;
            // "default" is Sweatshop's own Default entry: no --model at all.
            if id == "default" || validate::model(id).is_err() {
                return None;
            }
            Some(ClaudeModel {
                id: id.to_owned(),
                name: Some(text(m, "displayName"))
                    .filter(|n| !n.is_empty())
                    .unwrap_or_else(|| id.to_owned()),
                desc: text(m, "description"),
                older: m["overflow"].as_bool() == Some(true),
                efforts: m["supportedEffortLevels"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(|e| e.as_str().map(str::to_owned))
                    .collect(),
            })
        })
        .collect()
}

fn commands_from_init(init: &Value) -> Vec<String> {
    let names = |key: &str| -> Vec<String> {
        init[key]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|v| v.as_str().map(str::to_owned))
            .collect()
    };
    let terminal_only = names("terminal_slash_commands");
    let all = names("slash_commands");
    let mut out: Vec<String> = Vec::new();
    let builtins = all
        .iter()
        .filter(|n| HEADLESS_COMMANDS.contains(&n.as_str()))
        .cloned();
    for name in names("skills").into_iter().chain(builtins) {
        if validate::skill_name(&name).is_ok()
            && !name.starts_with("__")
            && !terminal_only.contains(&name)
            && !out.contains(&name)
        {
            out.push(name);
        }
    }
    out
}

/// One user message for `--input-format stream-json`: the order's text, then its pictures.
fn order_with_images(prompt: &str, pictures: &[images::Image]) -> Result<String, String> {
    let mut content = vec![serde_json::json!({ "type": "text", "text": prompt })];
    for picture in pictures {
        content.push(serde_json::json!({
            "type": "image",
            "source": {
                "type": "base64",
                "media_type": picture.media_type,
                "data": images::read_base64(picture)?,
            },
        }));
    }
    let message = serde_json::json!({
        "type": "user",
        "message": { "role": "user", "content": content },
    });
    Ok(format!("{message}\n"))
}

/// The most telling input field of a tool call, for a one-line work log entry.
fn tool_detail(name: &str, input: &Value) -> String {
    const FIELDS: [&str; 7] = [
        "description",
        "command",
        "file_path",
        "pattern",
        "url",
        "query",
        "prompt",
    ];
    let detail = FIELDS
        .iter()
        .find_map(|field| input.get(field).and_then(Value::as_str))
        .map(shorten)
        .unwrap_or_default();
    if detail.is_empty() {
        name.to_owned()
    } else {
        format!("{name} · {detail}")
    }
}

fn parent(v: &Value) -> Option<&str> {
    v.get("parent_tool_use_id").and_then(Value::as_str)
}

fn sum_tokens(usage: &Value) -> u64 {
    [
        "input_tokens",
        "output_tokens",
        "cache_creation_input_tokens",
        "cache_read_input_tokens",
    ]
    .iter()
    .filter_map(|k| usage.get(k).and_then(Value::as_u64))
    .sum()
}

fn text(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(Value::as_str).map(str::to_owned)
}

/// What a helper's tool call is, in the words the session panel uses, with the change for an edit.
fn step_of(name: &str, input: &Value) -> (&'static str, String, Vec<String>) {
    let field = |k: &str| input.get(k).and_then(Value::as_str).unwrap_or_default();
    match name {
        "Read" | "NotebookRead" => ("Read", field("file_path").to_owned(), Vec::new()),
        "Edit" => (
            "Edit",
            field("file_path").to_owned(),
            diff_lines(field("old_string"), field("new_string")),
        ),
        "MultiEdit" => {
            let (old, new) = input["edits"].as_array().into_iter().flatten().fold(
                (String::new(), String::new()),
                |(mut o, mut n), e| {
                    o.push_str(e["old_string"].as_str().unwrap_or_default());
                    o.push('\n');
                    n.push_str(e["new_string"].as_str().unwrap_or_default());
                    n.push('\n');
                    (o, n)
                },
            );
            (
                "Edit",
                field("file_path").to_owned(),
                diff_lines(&old, &new),
            )
        }
        "NotebookEdit" => ("Edit", field("notebook_path").to_owned(), Vec::new()),
        "Write" => (
            "Write",
            field("file_path").to_owned(),
            diff_lines("", field("content")),
        ),
        "Bash" | "PowerShell" => ("Run", shorten(field("command")), Vec::new()),
        "Grep" => ("Search", shorten(field("pattern")), Vec::new()),
        "Glob" => ("Search", shorten(field("pattern")), Vec::new()),
        "WebSearch" => ("Search", shorten(field("query")), Vec::new()),
        "WebFetch" => ("Fetch", shorten(field("url")), Vec::new()),
        _ => ("Tool", tool_detail(name, input), Vec::new()),
    }
}

/// A tool result's text, whether it came as a string or as a list of text blocks.
fn result_text(content: &Value) -> String {
    match content {
        Value::String(s) => s.clone(),
        Value::Array(blocks) => blocks
            .iter()
            .filter_map(|b| b.get("text").and_then(Value::as_str))
            .collect::<Vec<_>>()
            .join("\n"),
        _ => String::new(),
    }
}

/// What a helper's own messages say: its words, the tool calls it makes, and their results.
fn helper_message(v: &Value, boss: &str) -> Vec<WorkEvent> {
    let blocks = v["message"]["content"].as_array().into_iter().flatten();
    let id = boss.to_owned();
    match v["type"].as_str() {
        Some("assistant") => blocks
            .filter_map(|block| match block["type"].as_str()? {
                "text" => {
                    let said = block["text"].as_str()?.trim();
                    (!said.is_empty()).then(|| WorkEvent::CrewThought {
                        id: id.clone(),
                        text: said.to_owned(),
                    })
                }
                "tool_use" => {
                    let name = block["name"].as_str().unwrap_or("tool");
                    let (verb, target, diff) = step_of(name, &block["input"]);
                    Some(WorkEvent::CrewStep {
                        id: id.clone(),
                        call_id: block["id"].as_str().unwrap_or_default().to_owned(),
                        verb: verb.to_owned(),
                        target,
                        diff,
                    })
                }
                _ => None,
            })
            .collect(),
        Some("user") => blocks
            .filter(|block| block["type"] == "tool_result")
            .map(|block| WorkEvent::CrewStepDone {
                id: id.clone(),
                call_id: block["tool_use_id"].as_str().unwrap_or_default().to_owned(),
                output: output_tail(&result_text(&block["content"])),
                failed: block["is_error"].as_bool() == Some(true),
            })
            .collect(),
        _ => Vec::new(),
    }
}

/// The foreman hears back from a helper: the result carries every token the helper used.
fn helper_tokens(v: &Value) -> Option<WorkEvent> {
    let tokens = v["tool_use_result"]["totalTokens"].as_u64()?;
    let id = v["message"]["content"]
        .as_array()?
        .iter()
        .find_map(|b| b["tool_use_id"].as_str())?;
    Some(WorkEvent::CrewTokens {
        id: id.to_owned(),
        tokens,
    })
}

/// Claude Code's own messages about the helpers it runs ("tasks").
fn task_event(v: &Value) -> Vec<WorkEvent> {
    let Some(id) = text(v, "tool_use_id") else {
        return Vec::new();
    };
    let mut events: Vec<WorkEvent> = task_change(v, &id).into_iter().collect();
    if let Some(tokens) = v["usage"]["total_tokens"].as_u64() {
        events.push(WorkEvent::CrewTokens { id, tokens });
    }
    events
}

fn task_change(v: &Value, id: &str) -> Option<WorkEvent> {
    let id = id.to_owned();
    match v.get("subtype").and_then(Value::as_str)? {
        // Background shell commands are tasks too; only helper agents count as crew.
        "task_started" if text(v, "task_type").is_none_or(|t| t.contains("agent")) => {
            Some(WorkEvent::Hire {
                id,
                task: shorten(&text(v, "description").unwrap_or_default()),
            })
        }
        "task_progress" => Some(WorkEvent::CrewAction {
            id,
            detail: shorten(&text(v, "description")?),
        }),
        "task_notification" => {
            let outcome = match v.get("status").and_then(Value::as_str) {
                Some("completed") => CrewOutcome::Done,
                Some("failed" | "error") => CrewOutcome::Failed,
                _ => CrewOutcome::Stopped,
            };
            Some(WorkEvent::CrewDone {
                id,
                outcome,
                summary: text(v, "summary"),
            })
        }
        _ => None,
    }
}

/// Turns one line of `claude --output-format stream-json` into window events.
pub fn parse_line(line: &str) -> Vec<WorkEvent> {
    // In stream-json mode every real message is one JSON object per line; anything else
    // (a blank line, a stray warning) carries nothing to show.
    let Ok(v) = serde_json::from_str::<Value>(line) else {
        return Vec::new();
    };
    match v.get("type").and_then(Value::as_str) {
        Some("system") => match v.get("subtype").and_then(Value::as_str) {
            Some("init") => text(&v, "session_id")
                .map(|id| vec![WorkEvent::Session { id }])
                .unwrap_or_default(),
            _ => task_event(&v),
        },
        Some("stream_event") if parent(&v).is_none() => {
            let event = &v["event"];
            match event.get("type").and_then(Value::as_str) {
                Some("message_start") => vec![WorkEvent::Paragraph],
                Some("content_block_delta") if event["delta"]["type"] == "text_delta" => {
                    event["delta"]
                        .get("text")
                        .and_then(Value::as_str)
                        .map(|text| {
                            vec![WorkEvent::Text {
                                text: text.to_owned(),
                            }]
                        })
                        .unwrap_or_default()
                }
                _ => Vec::new(),
            }
        }
        Some("assistant" | "user") if parent(&v).is_some() => {
            helper_message(&v, parent(&v).unwrap_or_default())
        }
        Some("user") => helper_tokens(&v).into_iter().collect(),
        // A local command (/context, /usage, /compact) answers without the model, so nothing
        // streams: its whole answer arrives in one message.
        Some("assistant") if v["message"]["model"] == SYNTHETIC => v["message"]["content"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|block| block["text"].as_str())
            .map(|text| WorkEvent::Text {
                text: text.to_owned(),
            })
            .collect(),
        Some("assistant") => v["message"]["content"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|block| block["type"] == "tool_use")
            .map(|block| {
                let name = block["name"].as_str().unwrap_or("tool");
                let input = &block["input"];
                if HIRE_TOOLS.contains(&name) {
                    WorkEvent::Hire {
                        id: block["id"].as_str().unwrap_or_default().to_owned(),
                        task: shorten(input["description"].as_str().unwrap_or("Helping out")),
                    }
                } else {
                    WorkEvent::Tool {
                        name: name.to_owned(),
                        detail: tool_detail(name, input),
                    }
                }
            })
            .collect(),
        Some("result") => {
            let mut events = vec![WorkEvent::Usage {
                tokens: sum_tokens(&v["usage"]),
                cost_usd: v.get("total_cost_usd").and_then(Value::as_f64),
            }];
            if v.get("is_error").and_then(Value::as_bool) == Some(true) {
                let message = text(&v, "result")
                    .or_else(|| text(&v, "subtype"))
                    .unwrap_or_else(|| "Claude Code reported an error".into());
                events.push(WorkEvent::Error { message });
            }
            events
        }
        _ => Vec::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn models_come_from_the_initialize_answer() {
        let init = serde_json::json!({ "models": [
            { "value": "default", "displayName": "Default (recommended)" },
            { "value": "fable", "displayName": "Fable 5.2", "description": "For your toughest challenges", "supportedEffortLevels": ["low", "xhigh"] },
            { "value": "claude-opus-4-8", "displayName": "Opus 4.8", "overflow": true },
            { "value": "--dangerous", "displayName": "Bad" },
        ]});
        let models = models_from_init(&init);
        assert_eq!(models.len(), 2);
        assert_eq!(
            models[0],
            ClaudeModel {
                id: "fable".into(),
                name: "Fable 5.2".into(),
                desc: "For your toughest challenges".into(),
                older: false,
                efforts: vec!["low".into(), "xhigh".into()]
            }
        );
        assert!(models[1].older);
        assert!(models[1].efforts.is_empty());
    }

    #[test]
    fn commands_are_skills_plus_the_builtins_that_work_without_a_terminal() {
        let init = serde_json::json!({
            "type": "system", "subtype": "init",
            "slash_commands": ["clear", "compact", "model", "code-review", "doctor", "__secret", "plan-pull"],
            "skills": ["code-review", "plan-pull", "anthropic-skills:pdf", "bad name", "doctor"],
            "terminal_slash_commands": ["doctor"],
        });
        assert_eq!(
            commands_from_init(&init),
            [
                "code-review",
                "plan-pull",
                "anthropic-skills:pdf",
                "compact"
            ]
        );
    }

    #[test]
    fn a_side_question_forks_the_session_and_has_no_tools() {
        let run: ClaudeRun = serde_json::from_value(serde_json::json!({
            "jobId": "btw-1", "folder": ".", "prompt": "q", "sessionId": "s1",
            "permissionMode": "acceptEdits", "side": true,
        }))
        .unwrap();
        let args = args(&run, false);
        let at = |flag: &str| args.iter().position(|a| a == flag);
        assert!(at("--fork-session").is_some());
        assert!(at("--no-session-persistence").is_some());
        assert_eq!(args[at("--tools").unwrap() + 1], "");
        let plain: ClaudeRun = serde_json::from_value(serde_json::json!({
            "jobId": "r1", "folder": ".", "prompt": "q", "sessionId": "s1", "permissionMode": "acceptEdits",
        }))
        .unwrap();
        assert!(!args_has(&plain, "--fork-session") && !args_has(&plain, "--tools"));
    }

    #[test]
    fn a_local_commands_answer_comes_through_whole() {
        let line = r#"{"type":"assistant","message":{"model":"<synthetic>","content":[{"type":"text","text":"Context usage: 5%"}]},"parent_tool_use_id":null}"#;
        assert_eq!(
            parse_line(line),
            vec![WorkEvent::Text {
                text: "Context usage: 5%".into()
            }]
        );
    }

    fn args_has(run: &ClaudeRun, flag: &str) -> bool {
        args(run, false).iter().any(|a| a == flag)
    }

    #[test]
    fn init_reports_the_session() {
        let line = r#"{"type":"system","subtype":"init","session_id":"abc-1"}"#;
        assert_eq!(
            parse_line(line),
            vec![WorkEvent::Session { id: "abc-1".into() }]
        );
    }

    #[test]
    fn hook_messages_are_not_the_session_start() {
        let line = r#"{"type":"system","subtype":"hook_started","session_id":"abc-1"}"#;
        assert!(parse_line(line).is_empty());
    }

    #[test]
    fn top_level_text_deltas_stream_through() {
        let line = r#"{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"ok"}},"parent_tool_use_id":null}"#;
        assert_eq!(
            parse_line(line),
            vec![WorkEvent::Text { text: "ok".into() }]
        );
    }

    #[test]
    fn crew_text_stays_out_of_the_foremans_reply() {
        let line = r#"{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"x"}},"parent_tool_use_id":"toolu_1"}"#;
        assert!(parse_line(line).is_empty());
    }

    #[test]
    fn thinking_deltas_are_not_text() {
        let line = r#"{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"hmm"}},"parent_tool_use_id":null}"#;
        assert!(parse_line(line).is_empty());
    }

    #[test]
    fn the_agent_tool_hires_a_crew_member() {
        let line = r#"{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_A","name":"Agent","input":{"description":"Read note.txt contents","prompt":"long"}}]},"parent_tool_use_id":null}"#;
        assert_eq!(
            parse_line(line),
            vec![WorkEvent::Hire {
                id: "toolu_A".into(),
                task: "Read note.txt contents".into()
            }]
        );
    }

    #[test]
    fn a_crew_members_tool_call_is_a_step_in_their_session() {
        let line = r#"{"type":"assistant","message":{"content":[{"type":"text","text":"Reading it first."},{"type":"tool_use","id":"toolu_R","name":"Read","input":{"file_path":"/x/note.txt"}}]},"parent_tool_use_id":"toolu_A"}"#;
        assert_eq!(
            parse_line(line),
            vec![
                WorkEvent::CrewThought {
                    id: "toolu_A".into(),
                    text: "Reading it first.".into()
                },
                WorkEvent::CrewStep {
                    id: "toolu_A".into(),
                    call_id: "toolu_R".into(),
                    verb: "Read".into(),
                    target: "/x/note.txt".into(),
                    diff: Vec::new()
                }
            ]
        );
    }

    #[test]
    fn a_crew_members_edit_carries_its_diff() {
        let line = r#"{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_E","name":"Edit","input":{"file_path":"/x/a.ts","old_string":"a","new_string":"b\nc"}}]},"parent_tool_use_id":"toolu_A"}"#;
        let events = parse_line(line);
        let [WorkEvent::CrewStep { verb, diff, .. }] = events.as_slice() else {
            panic!("expected one step, got {events:?}");
        };
        assert_eq!(verb, "Edit");
        assert_eq!(diff, &vec!["- a", "+ b", "+ c"]);
    }

    #[test]
    fn a_crew_members_tool_result_ends_the_step() {
        let line = r#"{"type":"user","message":{"content":[{"tool_use_id":"toolu_R","type":"tool_result","content":"boom","is_error":true}]},"parent_tool_use_id":"toolu_A"}"#;
        assert_eq!(
            parse_line(line),
            vec![WorkEvent::CrewStepDone {
                id: "toolu_A".into(),
                call_id: "toolu_R".into(),
                output: Some("boom".into()),
                failed: true
            }]
        );
    }

    #[test]
    fn crew_tokens_come_from_progress_and_the_final_result() {
        let progress = r#"{"type":"system","subtype":"task_progress","tool_use_id":"toolu_A","description":"Reading","usage":{"total_tokens":19018}}"#;
        assert_eq!(
            parse_line(progress)[1],
            WorkEvent::CrewTokens {
                id: "toolu_A".into(),
                tokens: 19018
            }
        );
        let result = r#"{"type":"user","message":{"content":[{"tool_use_id":"toolu_A","type":"tool_result","content":[]}]},"parent_tool_use_id":null,"tool_use_result":{"status":"completed","totalTokens":21874}}"#;
        assert_eq!(
            parse_line(result),
            vec![WorkEvent::CrewTokens {
                id: "toolu_A".into(),
                tokens: 21874
            }]
        );
    }

    #[test]
    fn the_foremans_own_tools_are_its_work_log() {
        let line = r#"{"type":"assistant","message":{"content":[{"type":"tool_use","id":"t","name":"Bash","input":{"command":"npm   test"}}]},"parent_tool_use_id":null}"#;
        assert_eq!(
            parse_line(line),
            vec![WorkEvent::Tool {
                name: "Bash".into(),
                detail: "Bash · npm test".into()
            }]
        );
    }

    #[test]
    fn task_messages_report_progress_and_the_end() {
        let progress = r#"{"type":"system","subtype":"task_progress","task_id":"a","tool_use_id":"toolu_A","description":"Reading note.txt"}"#;
        assert_eq!(
            parse_line(progress),
            vec![WorkEvent::CrewAction {
                id: "toolu_A".into(),
                detail: "Reading note.txt".into()
            }]
        );
        let done = r#"{"type":"system","subtype":"task_notification","task_id":"a","tool_use_id":"toolu_A","status":"completed","summary":"It says hello"}"#;
        assert_eq!(
            parse_line(done),
            vec![WorkEvent::CrewDone {
                id: "toolu_A".into(),
                outcome: CrewOutcome::Done,
                summary: Some("It says hello".into())
            }]
        );
    }

    #[test]
    fn background_shell_tasks_are_not_crew() {
        let line = r#"{"type":"system","subtype":"task_started","tool_use_id":"toolu_B","description":"npm run dev","task_type":"local_bash"}"#;
        assert!(parse_line(line).is_empty());
    }

    #[test]
    fn result_reports_usage_and_errors() {
        let line = r#"{"type":"result","subtype":"error_during_execution","is_error":true,"result":"boom","total_cost_usd":0.5,"usage":{"input_tokens":2,"output_tokens":4,"cache_read_input_tokens":10}}"#;
        assert_eq!(
            parse_line(line),
            vec![
                WorkEvent::Usage {
                    tokens: 16,
                    cost_usd: Some(0.5)
                },
                WorkEvent::Error {
                    message: "boom".into()
                }
            ]
        );
    }

    #[test]
    fn noise_is_ignored() {
        assert!(parse_line("not json").is_empty());
        assert!(parse_line(r#"{"type":"rate_limit_event"}"#).is_empty());
    }
}
