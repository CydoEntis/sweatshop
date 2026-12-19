//! Runs the user's own `claude` program for one prompt and streams what it does to the window.

use std::path::{Path, PathBuf};
use std::process::Stdio;

use serde::Deserialize;
use serde_json::Value;
use tauri::State;
use tauri::ipc::Channel;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;

use crate::events::WorkEvent;
use crate::jobs::Jobs;
use crate::validate;

const DETAIL_MAX_CHARS: usize = 90;
const STDERR_TAIL_CHARS: usize = 600;

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PermissionMode {
    AcceptEdits,
    Plan,
    BypassPermissions,
}

impl PermissionMode {
    fn flag(self) -> &'static str {
        match self {
            Self::AcceptEdits => "acceptEdits",
            Self::Plan => "plan",
            Self::BypassPermissions => "bypassPermissions",
        }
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
    permission_mode: PermissionMode,
}

struct CheckedRun {
    folder: PathBuf,
    run: ClaudeRun,
}

fn check(run: ClaudeRun) -> Result<CheckedRun, String> {
    validate::job_id(&run.job_id)?;
    validate::prompt(&run.prompt)?;
    if let Some(id) = &run.session_id {
        validate::session_id(id)?;
    }
    if let Some(model) = &run.model {
        validate::model(model)?;
    }
    let folder = Path::new(&run.folder)
        .canonicalize()
        .map_err(|e| format!("can't open the folder {}: {e}", run.folder))?;
    if !folder.is_dir() {
        return Err(format!("{} is not a folder", folder.display()));
    }
    Ok(CheckedRun { folder, run })
}

#[tauri::command]
pub async fn claude_run(
    jobs: State<'_, Jobs>,
    run: ClaudeRun,
    on_event: Channel<WorkEvent>,
) -> Result<(), String> {
    let CheckedRun { folder, run } = check(run)?;
    let mut cancel = jobs.register(&run.job_id)?;
    let outcome = drive(&folder, &run, &on_event, &mut cancel).await;
    jobs.finish(&run.job_id);
    let last = match outcome {
        Ok(Finish::Done) => WorkEvent::Done,
        Ok(Finish::Cancelled) => WorkEvent::Cancelled,
        Err(message) => {
            send(&on_event, WorkEvent::Error { message })?;
            WorkEvent::Done
        }
    };
    send(&on_event, last)
}

enum Finish {
    Done,
    Cancelled,
}

fn send(channel: &Channel<WorkEvent>, event: WorkEvent) -> Result<(), String> {
    channel
        .send(event)
        .map_err(|e| format!("the window stopped listening: {e}"))
}

async fn drive(
    folder: &Path,
    run: &ClaudeRun,
    on_event: &Channel<WorkEvent>,
    cancel: &mut tokio::sync::oneshot::Receiver<()>,
) -> Result<Finish, String> {
    let program = claude_program();
    let mut cmd = Command::new(&program);
    cmd.current_dir(folder)
        .args([
            "-p",
            "--output-format",
            "stream-json",
            "--verbose",
            "--include-partial-messages",
        ])
        .args(["--permission-mode", run.permission_mode.flag()]);
    if let Some(id) = &run.session_id {
        cmd.args(["--resume", id]);
    }
    if let Some(model) = &run.model {
        cmd.args(["--model", model]);
    }
    // The prompt goes in on stdin so a prompt that starts with "-" is never read as a flag.
    cmd.stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("couldn't start Claude Code ({}): {e}", program.display()))?;

    let mut stdin = child.stdin.take().ok_or("claude has no stdin")?;
    stdin
        .write_all(run.prompt.as_bytes())
        .await
        .map_err(|e| format!("couldn't hand the prompt to claude: {e}"))?;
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
            tail(stderr_text.trim(), STDERR_TAIL_CHARS)
        ));
    }
    Ok(Finish::Done)
}

/// A desktop launch often lacks the shell's PATH, so the installer's usual places are tried first.
fn claude_program() -> PathBuf {
    let exe = if cfg!(windows) {
        "claude.exe"
    } else {
        "claude"
    };
    let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE"));
    if let Some(home) = home {
        let home = PathBuf::from(home);
        for candidate in [
            home.join(".local/bin").join(exe),
            home.join(".claude/local").join(exe),
        ] {
            if candidate.is_file() {
                return candidate;
            }
        }
    }
    PathBuf::from(exe)
}

fn tail(text: &str, max_chars: usize) -> String {
    let count = text.chars().count();
    if count <= max_chars {
        return text.to_owned();
    }
    let skipped: String = text.chars().skip(count - max_chars).collect();
    format!("…{skipped}")
}

fn shorten(text: &str, max_chars: usize) -> String {
    let one_line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if one_line.chars().count() <= max_chars {
        return one_line;
    }
    let cut: String = one_line.chars().take(max_chars).collect();
    format!("{cut}…")
}

/// The most telling input field of a tool call, for a one-line work log entry.
fn tool_detail(input: &Value) -> String {
    const FIELDS: [&str; 7] = [
        "description",
        "command",
        "file_path",
        "pattern",
        "url",
        "query",
        "prompt",
    ];
    FIELDS
        .iter()
        .find_map(|field| input.get(field).and_then(Value::as_str))
        .map(|text| shorten(text, DETAIL_MAX_CHARS))
        .unwrap_or_default()
}

fn top_level(v: &Value) -> bool {
    v.get("parent_tool_use_id").is_none_or(Value::is_null)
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

/// Turns one line of `claude --output-format stream-json` into window events.
pub fn parse_line(line: &str) -> Vec<WorkEvent> {
    // In stream-json mode every real message is one JSON object per line; anything else
    // (a blank line, a stray warning) carries nothing to show.
    let Ok(v) = serde_json::from_str::<Value>(line) else {
        return Vec::new();
    };
    match v.get("type").and_then(Value::as_str) {
        Some("system") if v.get("subtype").and_then(Value::as_str) == Some("init") => v
            .get("session_id")
            .and_then(Value::as_str)
            .map(|id| vec![WorkEvent::Session { id: id.to_owned() }])
            .unwrap_or_default(),
        Some("stream_event") if top_level(&v) => {
            let event = &v["event"];
            match event.get("type").and_then(Value::as_str) {
                Some("message_start") => vec![WorkEvent::Paragraph],
                Some("content_block_delta") => event["delta"]
                    .get("text")
                    .and_then(Value::as_str)
                    .filter(|_| event["delta"]["type"] == "text_delta")
                    .map(|text| {
                        vec![WorkEvent::Text {
                            text: text.to_owned(),
                        }]
                    })
                    .unwrap_or_default(),
                _ => Vec::new(),
            }
        }
        Some("assistant") => {
            let subagent = !top_level(&v);
            v["message"]["content"]
                .as_array()
                .into_iter()
                .flatten()
                .filter(|block| block["type"] == "tool_use")
                .map(|block| WorkEvent::Tool {
                    name: block["name"].as_str().unwrap_or("tool").to_owned(),
                    detail: tool_detail(&block["input"]),
                    subagent,
                })
                .collect()
        }
        Some("result") => {
            let mut events = vec![WorkEvent::Usage {
                tokens: sum_tokens(&v["usage"]),
                cost_usd: v.get("total_cost_usd").and_then(Value::as_f64),
            }];
            if v.get("is_error").and_then(Value::as_bool) == Some(true) {
                let message = v
                    .get("result")
                    .and_then(Value::as_str)
                    .or_else(|| v.get("subtype").and_then(Value::as_str))
                    .unwrap_or("Claude Code reported an error")
                    .to_owned();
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
    fn subagent_text_stays_out_of_the_reply() {
        let line = r#"{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"x"}},"parent_tool_use_id":"toolu_1"}"#;
        assert!(parse_line(line).is_empty());
    }

    #[test]
    fn thinking_deltas_are_not_text() {
        let line = r#"{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"hmm"}},"parent_tool_use_id":null}"#;
        assert!(parse_line(line).is_empty());
    }

    #[test]
    fn tool_calls_become_work_log_lines() {
        let line = r#"{"type":"assistant","message":{"content":[{"type":"text","text":"hi"},{"type":"tool_use","name":"Task","input":{"description":"Build   the map","prompt":"long"}}]},"parent_tool_use_id":"toolu_9"}"#;
        assert_eq!(
            parse_line(line),
            vec![WorkEvent::Tool {
                name: "Task".into(),
                detail: "Build the map".into(),
                subagent: true
            }]
        );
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
                },
            ]
        );
    }

    #[test]
    fn noise_is_ignored() {
        assert!(parse_line("not json").is_empty());
        assert!(parse_line(r#"{"type":"rate_limit_event"}"#).is_empty());
    }

    #[test]
    fn long_details_are_cut_on_characters() {
        let long = "é".repeat(200);
        let short = shorten(&long, 10);
        assert_eq!(short.chars().count(), 11);
    }
}
