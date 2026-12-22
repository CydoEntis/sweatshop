//! Runs the user's own `claude` program as the foreman for one order and streams what it,
//! and the crew it hires, are doing.

use std::collections::HashSet;
use std::time::{Duration, Instant};

use serde::Deserialize;
use serde_json::{Value, json};

use crate::agents::events::{
    CrewOutcome, Finish, PermissionMode, Sink, Step, WorkEvent, diff_lines, output_tail, shorten,
    shorten_command,
};
use crate::agents::hold::{Hold, Verdict};
use crate::agents::images;
use crate::agents::run::{Control, Order, Program, Running, items};
use crate::agents::sandbox;
use crate::projects::place::Place;
use crate::remote::Machine;
use crate::remote::far::Input;
use crate::validate;

const CLAUDE: Program = Program {
    name: "claude",
    title: "Claude Code",
    install: "Install Claude Code from https://claude.com/claude-code and log in once in a terminal.",
};
const GAVE_UP: &str = "\n\nNothing came from Claude Code for 3 hours, so this order was closed.";
const IDLE_FOREVER: Duration = Duration::from_secs(24 * 60 * 60);
/// The model name on a message Claude Code wrote itself, without asking the model.
const SYNTHETIC: &str = "<synthetic>";
/// The tools Claude Code uses to hire a helper agent (the name changed between releases).
const HIRE_TOOLS: [&str; 2] = ["Agent", "Task"];

fn mode_flag(mode: PermissionMode) -> &'static str {
    match mode {
        PermissionMode::Guarded => "default",
        PermissionMode::AcceptEdits => "acceptEdits",
        PermissionMode::Auto => "auto",
        PermissionMode::Plan => "plan",
        PermissionMode::BypassPermissions => "bypassPermissions",
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClaudeRun {
    #[serde(flatten)]
    order: Order,
    session_id: Option<String>,
}

impl ClaudeRun {
    pub fn job_id(&self) -> &str {
        &self.order.job_id
    }
}

fn owned(args: &[&str]) -> Vec<String> {
    args.iter().map(|&a| a.to_owned()).collect()
}

fn args(run: &ClaudeRun, json_input: bool) -> Vec<String> {
    let order = &run.order;
    let mut args = vec![
        "-p",
        "--output-format",
        "stream-json",
        "--verbose",
        "--include-partial-messages",
        // Without it a helper's words between tool calls never reach the window.
        "--forward-subagent-text",
        "--permission-mode",
        mode_flag(order.permission_mode),
    ];
    if let Some(id) = &run.session_id {
        args.extend(["--resume", id.as_str()]);
        if order.side {
            args.push("--fork-session");
        }
    }
    if order.side {
        // No tools and no MCP servers: it answers from what the session already knows.
        args.extend([
            "--no-session-persistence",
            "--tools",
            "",
            "--strict-mcp-config",
        ]);
    } else {
        // It can't show its own question prompt without a terminal; Sweatshop's question
        // block (taught with the first order) is how it asks instead.
        args.extend(["--disallowedTools", "AskUserQuestion"]);
    }
    let tools;
    if let Some(guard) = &order.guard {
        tools = guard.tools.join(",");
        args.extend(["--tools", tools.as_str()]);
        if !guard.allow.is_empty() {
            args.push("--allowedTools");
            args.extend(guard.allow.iter().map(String::as_str));
        }
        if !guard.mcp {
            args.push("--strict-mcp-config");
        }
    }
    let sandbox;
    if order.sandbox == sandbox::Mode::Agent && order.machine.is_none() && !order.side {
        sandbox = sandbox::settings();
        args.extend(["--settings", sandbox.as_str()]);
    }
    if let Some(model) = &order.model {
        args.extend(["--model", model.as_str()]);
    }
    if let Some(effort) = order.effort {
        args.extend(["--effort", effort.flag()]);
    }
    // Pictures only travel inside a JSON message, and so does an order that keeps its input
    // open. Either way they go over stdin, so they reach another machine too.
    if json_input {
        args.extend(["--input-format", "stream-json"]);
    }
    owned(&args)
}

/// Checks the order and runs it to the end; its events go to `sink` as they happen.
pub async fn execute(
    run: &ClaudeRun,
    sink: &dyn Sink,
    control: &mut Control,
) -> Result<Finish, String> {
    let place = run.order.check(run.session_id.as_deref())?;
    let pictures = images::check(&run.order.images)?;
    // Here the order goes in as a message and the input stays open, so Claude Code keeps its
    // background helpers alive; on another machine it is handed over whole, as before.
    let live = matches!(place, Place::Here(_));
    let message = if live || !pictures.is_empty() {
        order_message(&run.order.prompt, &pictures)?
    } else {
        run.order.prompt.clone()
    };
    let args = args(run, live || !pictures.is_empty());
    let boxed = run.order.boxed(&place, CLAUDE.name, &[]).await?;
    let (input, hold) = if live {
        (Input::Lines, Some(Hold::new()))
    } else {
        // The prompt goes in on stdin so a prompt that starts with "-" is never read as a flag.
        (Input::Whole(message.clone().into_bytes()), None)
    };
    let mut agent = CLAUDE
        .start(&place, &run.order.job_id, &args, input, boxed)
        .await?;
    if hold.is_some() {
        agent.write_line(message.trim_end()).await?;
    }
    let Some(reported_error) = stream(&mut agent, sink, control, hold).await? else {
        return Ok(Finish::Cancelled);
    };
    match agent.failure().await? {
        Some(reason) if !reported_error => Err(reason),
        _ => Ok(Finish::Done),
    }
}

/// Passes the foreman's events on until its output ends, and says whether one was an error;
/// None when the boss stopped it first. With a `hold`, the input is closed once no helper is
/// left, which is what lets the process end.
async fn stream(
    agent: &mut Running,
    sink: &dyn Sink,
    control: &mut Control,
    mut hold: Option<Hold>,
) -> Result<Option<bool>, String> {
    let mut reported_error = false;
    let mut last_event = Instant::now();
    let mut fired: HashSet<String> = HashSet::new();
    let mut cost_so_far = 0.0;
    loop {
        let quiet = last_event.elapsed();
        let recheck = match &hold {
            Some(h) => match h.verdict(quiet) {
                Verdict::Wait => h.recheck_in(quiet),
                verdict => {
                    if verdict == Verdict::GiveUp {
                        sink.emit(WorkEvent::Text {
                            text: GAVE_UP.into(),
                        })?;
                    }
                    agent.close_input();
                    hold = None;
                    continue;
                }
            },
            None => IDLE_FOREVER,
        };
        tokio::select! {
            _ = &mut control.cancel => {
                agent.stop().await?;
                return Ok(None);
            }
            Some(helper) = control.fire.recv() => {
                let task = hold.as_ref().and_then(|h| h.task_of(&helper)).map(str::to_owned);
                if let Some(task) = task {
                    agent.write_line(&stop_request(&task)).await?;
                    fired.insert(helper);
                }
            }
            Some(said) = control.say.recv() => {
                // With the input closed the foreman is already being let go.
                if let Some(h) = &mut hold {
                    let pictures = images::check(&said.images)?;
                    agent.write_line(order_message(&said.text, &pictures)?.trim_end()).await?;
                    h.said();
                    last_event = Instant::now();
                    sink.emit(WorkEvent::Said { text: said.text, images: said.images })?;
                }
            }
            line = agent.next_line() => {
                let Some(line) = line? else { return Ok(Some(reported_error)) };
                last_event = Instant::now();
                if let (Some(h), Ok(value)) = (&mut hold, serde_json::from_str(&line)) {
                    h.feed(&value);
                }
                for event in fired_as_such(parse_line(&line), &fired) {
                    let event = new_cost_only(event, &mut cost_so_far);
                    reported_error |= matches!(event, WorkEvent::Error { .. });
                    sink.emit(event)?;
                }
            }
            () = tokio::time::sleep(recheck) => {}
        }
    }
}

/// Claude Code's `total_cost_usd` counts the whole process so far, and a foreman's process
/// answers many turns (helper wake-ups, messages from the boss), so each result reports only
/// what its own turn added.
fn new_cost_only(event: WorkEvent, so_far: &mut f64) -> WorkEvent {
    match event {
        WorkEvent::Usage {
            tokens,
            cost_usd: Some(total),
        } => {
            let added = (total - *so_far).max(0.0);
            *so_far = so_far.max(total);
            WorkEvent::Usage {
                tokens,
                cost_usd: Some(added),
            }
        }
        other => other,
    }
}

/// Claude Code's request to stop one background task (what its SDK calls `stopTask`); the
/// task's notification then says it stopped.
fn stop_request(task_id: &str) -> String {
    json!({
        "type": "control_request",
        "request_id": format!("sweatshop-stop-{task_id}"),
        "request": { "subtype": "stop_task", "task_id": task_id },
    })
    .to_string()
}

/// A helper the boss fired that Claude Code reports as stopped is a fired one, not one that
/// stopped on its own.
fn fired_as_such(events: Vec<WorkEvent>, fired: &HashSet<String>) -> Vec<WorkEvent> {
    events
        .into_iter()
        .map(|event| match event {
            WorkEvent::CrewDone {
                id,
                outcome: CrewOutcome::Stopped,
                summary,
                ..
            } if fired.contains(&id) => WorkEvent::CrewDone {
                id,
                outcome: CrewOutcome::Fired,
                summary,
                reason: None,
            },
            other => other,
        })
        .collect()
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
const COMMANDS_PROBE: &str = "claude-commands";
const MODELS_REQUEST: &str = "sweatshop-models";
const PROBE_TIMEOUT: Duration = Duration::from_secs(25);

/// Reads Claude Code's messages until `pick` finds the answer, within the probe's time limit.
async fn listen<T>(
    agent: &mut Running,
    ended: &str,
    late: &str,
    mut pick: impl FnMut(&Value) -> Option<Result<T, String>>,
) -> Result<T, String> {
    let answer = async {
        while let Some(value) = agent.next_json().await? {
            if let Some(found) = pick(&value) {
                return found;
            }
        }
        Err(ended.to_owned())
    };
    tokio::time::timeout(PROBE_TIMEOUT, answer)
        .await
        .map_err(|_| late.to_owned())?
}

/// The skills and commands Claude Code offers in this folder: the user's, the project's and
/// the plugins' skills, plus the built-ins that work here.
#[tauri::command]
pub async fn claude_commands(
    folder: String,
    machine: Option<Machine>,
) -> Result<Vec<String>, String> {
    let init = init_message(&folder, machine, "listing its commands").await?;
    Ok(commands_from_init(&init))
}

/// The MCP tools Claude Code offers in this folder, by their full names.
pub async fn mcp_tools(folder: &str) -> Result<Vec<String>, String> {
    let init = init_message(folder, None, "listing its tools").await?;
    Ok(strings(&init["tools"])
        .into_iter()
        .filter(|t| t.starts_with("mcp__"))
        .collect())
}

/// Claude Code's first message in a folder, which lists what it offers there.
async fn init_message(
    folder: &str,
    machine: Option<Machine>,
    doing: &str,
) -> Result<Value, String> {
    let place = Place::open(folder, machine)?;
    let args = owned(&[
        "-p",
        "--output-format",
        "stream-json",
        "--verbose",
        "--no-session-persistence",
    ]);
    let input = Input::Whole(PROBE.as_bytes().to_vec());
    let mut probe = CLAUDE
        .probe_in(&place, COMMANDS_PROBE, &args, input)
        .await?;
    let ended = format!("Claude Code ended without {doing}");
    let late = format!("Claude Code took too long {doing}");
    let found = listen(&mut probe.agent, &ended, &late, |value| {
        (value["type"] == "system" && value["subtype"] == "init").then(|| Ok(value.clone()))
    })
    .await;
    probe.end().await;
    found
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

/// Asks the user's Claude Code which models their login can use. Claude Code answers its
/// "initialize" control request with the same list its own /model menu shows; no order is sent,
/// so nothing is spent.
#[tauri::command]
pub async fn claude_models() -> Result<Vec<ClaudeModel>, String> {
    let args = owned(&[
        "-p",
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--verbose",
        "--no-session-persistence",
    ]);
    let mut probe = CLAUDE.probe_here(&args, Input::Lines).await?;
    let ask = json!({
        "type": "control_request",
        "request_id": MODELS_REQUEST,
        "request": { "subtype": "initialize" },
    });
    let found = async {
        probe.agent.write_line(&ask.to_string()).await?;
        listen(
            &mut probe.agent,
            "Claude Code ended without listing its models (it may be too old: update it)",
            "Claude Code took too long to list its models",
            models_reply,
        )
        .await
    }
    .await;
    probe.end().await;
    found
}

fn models_reply(value: &Value) -> Option<Result<Vec<ClaudeModel>, String>> {
    let reply = &value["response"];
    if value["type"] != "control_response" || reply["request_id"] != MODELS_REQUEST {
        return None;
    }
    Some(match reply["subtype"].as_str() {
        Some("success") => Ok(models_from_init(&reply["response"])),
        _ => Err(format!(
            "Claude Code wouldn't list its models: {}",
            reply["error"].as_str().unwrap_or("no reason given")
        )),
    })
}

/// The text items of a JSON list.
fn strings(list: &Value) -> Vec<String> {
    items(list)
        .filter_map(|v| v.as_str().map(str::to_owned))
        .collect()
}

fn models_from_init(init: &Value) -> Vec<ClaudeModel> {
    let text = |m: &Value, key: &str| m[key].as_str().unwrap_or_default().trim().to_owned();
    items(&init["models"])
        .filter_map(|m| {
            let id = m["value"].as_str()?;
            // "default" is Sweatshop's own Default entry: no --model at all.
            if id == "default" || validate::model(id).is_err() {
                return None;
            }
            let name = text(m, "displayName");
            Some(ClaudeModel {
                id: id.to_owned(),
                name: if name.is_empty() { id.to_owned() } else { name },
                desc: text(m, "description"),
                older: m["overflow"].as_bool() == Some(true),
                efforts: strings(&m["supportedEffortLevels"]),
            })
        })
        .collect()
}

fn commands_from_init(init: &Value) -> Vec<String> {
    let terminal_only = strings(&init["terminal_slash_commands"]);
    let builtins = strings(&init["slash_commands"])
        .into_iter()
        .filter(|n| HEADLESS_COMMANDS.contains(&n.as_str()));
    let mut out: Vec<String> = Vec::new();
    for name in strings(&init["skills"]).into_iter().chain(builtins) {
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
fn order_message(prompt: &str, pictures: &[images::Image]) -> Result<String, String> {
    let mut content = vec![json!({ "type": "text", "text": prompt })];
    for picture in pictures {
        content.push(json!({
            "type": "image",
            "source": {
                "type": "base64",
                "media_type": picture.media_type,
                "data": images::read_base64(picture)?,
            },
        }));
    }
    let message = json!({
        "type": "user",
        "message": { "role": "user", "content": content },
    });
    Ok(format!("{message}\n"))
}

/// The input fields that best say what a tool call is about, most telling first.
const DETAIL_FIELDS: [&str; 7] = [
    "description",
    "command",
    "file_path",
    "pattern",
    "url",
    "query",
    "prompt",
];

/// The most telling input field of a tool call, for a one-line work log entry.
fn tool_detail(name: &str, input: &Value) -> String {
    let detail = DETAIL_FIELDS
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

/// The old and new text of every edit in a MultiEdit, one after the other.
fn multi_edit(edits: &Value) -> (String, String) {
    let mut old = String::new();
    let mut new = String::new();
    for edit in items(edits) {
        old.push_str(edit["old_string"].as_str().unwrap_or_default());
        old.push('\n');
        new.push_str(edit["new_string"].as_str().unwrap_or_default());
        new.push('\n');
    }
    (old, new)
}

/// What a helper's tool call is, in the words the session panel uses, with the change for an edit.
fn step_of(name: &str, input: &Value) -> Step {
    let field = |k: &str| input.get(k).and_then(Value::as_str).unwrap_or_default();
    match name {
        "Read" | "NotebookRead" => ("Read", field("file_path").to_owned(), Vec::new()),
        "Edit" => (
            "Edit",
            field("file_path").to_owned(),
            diff_lines(field("old_string"), field("new_string")),
        ),
        "MultiEdit" => {
            let (old, new) = multi_edit(&input["edits"]);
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
        "Bash" | "PowerShell" => ("Run", shorten_command(field("command")), Vec::new()),
        "Grep" | "Glob" => ("Search", shorten(field("pattern")), Vec::new()),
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

fn content(v: &Value) -> impl Iterator<Item = &Value> {
    items(&v["message"]["content"])
}

/// A block of a helper's own message: its words, or a tool call it makes.
fn helper_block(block: &Value, id: &str) -> Option<WorkEvent> {
    match block["type"].as_str()? {
        "text" => {
            let said = block["text"].as_str()?.trim();
            (!said.is_empty()).then(|| WorkEvent::CrewThought {
                id: id.to_owned(),
                text: said.to_owned(),
            })
        }
        "tool_use" => {
            let name = block["name"].as_str().unwrap_or("tool");
            let (verb, target, diff) = step_of(name, &block["input"]);
            Some(WorkEvent::CrewStep {
                id: id.to_owned(),
                call_id: block["id"].as_str().unwrap_or_default().to_owned(),
                verb: verb.to_owned(),
                target,
                diff,
            })
        }
        _ => None,
    }
}

/// What a helper's own messages say: its words, the tool calls it makes, and their results.
fn helper_message(v: &Value, id: &str) -> Vec<WorkEvent> {
    match v["type"].as_str() {
        Some("assistant") => content(v)
            .filter_map(|block| helper_block(block, id))
            .collect(),
        Some("user") => content(v)
            .filter(|block| block["type"] == "tool_result")
            .map(|block| WorkEvent::CrewStepDone {
                id: id.to_owned(),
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
    let id = content(v).find_map(|b| b["tool_use_id"].as_str())?;
    Some(WorkEvent::CrewTokens {
        id: id.to_owned(),
        tokens,
    })
}

fn system_events(v: &Value) -> Vec<WorkEvent> {
    match v.get("subtype").and_then(Value::as_str) {
        Some("init") => text(v, "session_id")
            .map(|id| WorkEvent::Session { id })
            .into_iter()
            .collect(),
        Some("compact_boundary") => vec![WorkEvent::Compacted {
            before: v["compact_metadata"]["pre_tokens"].as_u64(),
            after: v["compact_metadata"]["post_tokens"].as_u64(),
        }],
        _ => task_event(v),
    }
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
            let status = v.get("status").and_then(Value::as_str);
            let outcome = match status {
                Some("completed") => CrewOutcome::Done,
                Some("failed" | "error") => CrewOutcome::Failed,
                _ => CrewOutcome::Stopped,
            };
            let summary = text(v, "summary");
            let reason = (outcome != CrewOutcome::Done).then(|| match (status, &summary) {
                (Some(s), Some(sum)) => format!("{s}: {sum}"),
                (Some(s), None) => s.to_owned(),
                (None, Some(sum)) => sum.clone(),
                (None, None) => "no status given".to_owned(),
            });
            Some(WorkEvent::CrewDone {
                id,
                outcome,
                summary,
                reason,
            })
        }
        _ => None,
    }
}

/// The foreman's reply as it streams: a new message, or more of its text.
fn stream_event(event: &Value) -> Option<WorkEvent> {
    match event.get("type").and_then(Value::as_str)? {
        "message_start" => Some(WorkEvent::Paragraph),
        "content_block_delta" if event["delta"]["type"] == "text_delta" => {
            let text = event["delta"].get("text").and_then(Value::as_str)?;
            Some(WorkEvent::Text {
                text: text.to_owned(),
            })
        }
        _ => None,
    }
}

/// A local command (/context, /usage, /compact) answers without the model, so nothing
/// streams: its whole answer arrives in one message.
fn synthetic_text(v: &Value) -> Vec<WorkEvent> {
    content(v)
        .filter_map(|block| block["text"].as_str())
        .map(|text| WorkEvent::Text {
            text: text.to_owned(),
        })
        .collect()
}

/// The foreman's own tool calls: its work log, and the helpers it hires.
fn foreman_tools(v: &Value) -> Vec<WorkEvent> {
    content(v)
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
        .collect()
}

/// What one request carried in: its prompt and cached prompt, which is the conversation so far.
fn context_tokens(usage: &Value) -> Option<u64> {
    let sum: u64 = [
        "input_tokens",
        "cache_creation_input_tokens",
        "cache_read_input_tokens",
    ]
    .iter()
    .filter_map(|k| usage.get(k).and_then(Value::as_u64))
    .sum();
    (sum > 0).then_some(sum)
}

fn context_window(v: &Value) -> Option<u64> {
    v["modelUsage"]
        .as_object()?
        .values()
        .filter_map(|m| m["contextWindow"].as_u64())
        .max()
}

fn result_events(v: &Value) -> Vec<WorkEvent> {
    let mut events = vec![WorkEvent::Usage {
        tokens: sum_tokens(&v["usage"]),
        cost_usd: v.get("total_cost_usd").and_then(Value::as_f64),
    }];
    if let Some(window) = context_window(v) {
        events.push(WorkEvent::Context {
            tokens: None,
            window: Some(window),
        });
    }
    if v.get("is_error").and_then(Value::as_bool) == Some(true) {
        let message = text(v, "result")
            .or_else(|| text(v, "subtype"))
            .unwrap_or_else(|| "Claude Code reported an error".into());
        events.push(WorkEvent::Error { message });
    }
    events
}

/// Turns one line of `claude --output-format stream-json` into window events.
fn parse_line(line: &str) -> Vec<WorkEvent> {
    // In stream-json mode every real message is one JSON object per line; anything else
    // (a blank line, a stray warning) carries nothing to show.
    let Ok(v) = serde_json::from_str::<Value>(line) else {
        return Vec::new();
    };
    match (v["type"].as_str(), parent(&v)) {
        (Some("system"), _) => system_events(&v),
        (Some("stream_event"), None) => stream_event(&v["event"]).into_iter().collect(),
        (Some("assistant" | "user"), Some(helper)) => helper_message(&v, helper),
        (Some("user"), None) => helper_tokens(&v).into_iter().collect(),
        (Some("assistant"), None) if v["message"]["model"] == SYNTHETIC => synthetic_text(&v),
        (Some("assistant"), None) => {
            let context = context_tokens(&v["message"]["usage"]).map(|tokens| WorkEvent::Context {
                tokens: Some(tokens),
                window: None,
            });
            context.into_iter().chain(foreman_tools(&v)).collect()
        }
        (Some("result"), _) => result_events(&v),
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
    fn a_sandboxed_order_runs_in_claude_codes_sandbox_here_only() {
        let order = |extra: serde_json::Value| -> ClaudeRun {
            let mut v = serde_json::json!({ "jobId": "r1", "folder": ".", "prompt": "q", "permissionMode": "acceptEdits", "sandbox": "agent" });
            v.as_object_mut()
                .unwrap()
                .extend(extra.as_object().unwrap().clone());
            serde_json::from_value(v).unwrap()
        };
        let here = args(&order(serde_json::json!({})), false);
        let at = here.iter().position(|a| a == "--settings").unwrap();
        assert!(here[at + 1].contains("\"failIfUnavailable\":true"));
        let far = order(serde_json::json!({ "machine": { "host": "pi" } }));
        assert!(!args_has(&far, "--settings"));
        assert!(!args_has(
            &order(serde_json::json!({ "sandbox": "off" })),
            "--settings"
        ));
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

    #[test]
    fn an_order_is_one_user_message_on_one_line() {
        let message = order_message("fix \"it\"\nnow", &[]).unwrap();
        assert!(message.ends_with('\n') && !message.trim_end().contains('\n'));
        let v: Value = serde_json::from_str(&message).unwrap();
        assert_eq!(v["type"], "user");
        assert_eq!(v["message"]["role"], "user");
        assert_eq!(
            v["message"]["content"],
            json!([{ "type": "text", "text": "fix \"it\"\nnow" }])
        );
    }

    #[test]
    fn an_order_that_stays_open_reads_json_from_stdin() {
        let run: ClaudeRun = serde_json::from_value(json!({
            "jobId": "r1", "folder": ".", "prompt": "q", "sessionId": "s1", "permissionMode": "acceptEdits",
        }))
        .unwrap();
        let plain = args(&run, false);
        assert!(!plain.contains(&"--input-format".to_owned()));
        let live = args(&run, true);
        let at = live.iter().position(|a| a == "--input-format").unwrap();
        assert_eq!(live[at + 1], "stream-json");
        assert!(live.contains(&"--resume".to_owned()));
    }

    /// Real runs against the installed `claude` (costs a few cents): `cargo test --offline
    /// real_claude -- --ignored --nocapture --test-threads=1`.
    mod real_claude {
        use super::*;
        use std::sync::Mutex;

        struct Log(Mutex<Vec<(Instant, WorkEvent)>>);

        impl Sink for Log {
            fn emit(&self, event: WorkEvent) -> Result<(), String> {
                self.0.lock().unwrap().push((Instant::now(), event));
                Ok(())
            }
        }

        fn run(prompt: &str) -> (ClaudeRun, tempfile_dir::Dir) {
            let dir = tempfile_dir::Dir::new();
            let run = serde_json::from_value(json!({
                "jobId": "e2e-1", "folder": dir.path(), "prompt": prompt,
                "model": "haiku", "permissionMode": "bypassPermissions",
            }))
            .unwrap();
            (run, dir)
        }

        mod tempfile_dir {
            pub struct Dir(std::path::PathBuf);
            impl Dir {
                pub fn new() -> Self {
                    let path =
                        std::env::temp_dir().join(format!("sweatshop-e2e-{}", std::process::id()));
                    std::fs::create_dir_all(&path).unwrap();
                    Dir(path)
                }
                pub fn path(&self) -> &str {
                    self.0.to_str().unwrap()
                }
            }
            impl Drop for Dir {
                fn drop(&mut self) {
                    let _ = std::fs::remove_dir_all(&self.0);
                }
            }
        }

        fn report(log: &Log, start: Instant) -> String {
            log.0
                .lock()
                .unwrap()
                .iter()
                .filter(|(_, e)| {
                    matches!(
                        e,
                        WorkEvent::Text { .. }
                            | WorkEvent::CrewDone { .. }
                            | WorkEvent::Hire { .. }
                    )
                })
                .map(|(at, e)| format!("{:>6.1}s {e:?}", at.duration_since(start).as_secs_f32()))
                .collect::<Vec<_>>()
                .join("\n")
        }

        #[tokio::test]
        #[ignore]
        async fn a_background_helper_finishes_and_the_foreman_answers_again() {
            let (run, _dir) = run(
                "Start ONE background helper using the Agent tool with run_in_background true; its job is to run the shell command \"sleep 25; echo helper-finished\" in the background and report the output. After starting it, give your reply \"started\" without waiting. When the helper reports back, tell me its output.",
            );
            let log = Log(Mutex::new(Vec::new()));
            let (mut control, _tx) = Control::detached();
            let start = Instant::now();
            let finish = execute(&run, &log, &mut control).await.unwrap();
            println!("ended after {:?}\n{}", start.elapsed(), report(&log, start));
            assert!(matches!(finish, Finish::Done));
            let events = log.0.lock().unwrap();
            let outcomes: Vec<_> = events
                .iter()
                .filter_map(|(_, e)| match e {
                    WorkEvent::CrewDone { outcome, .. } => Some(*outcome),
                    _ => None,
                })
                .collect();
            assert!(!outcomes.is_empty() && outcomes.iter().all(|o| *o == CrewOutcome::Done));
            let said: String = events
                .iter()
                .filter_map(|(_, e)| match e {
                    WorkEvent::Text { text } => Some(text.as_str()),
                    _ => None,
                })
                .collect();
            assert!(said.contains("helper-finished"), "{said}");
        }

        #[tokio::test]
        #[ignore]
        async fn firing_one_helper_leaves_the_other_and_the_order_to_finish() {
            let (run, _dir) = run(
                "Start TWO background helpers with the Agent tool, each with run_in_background true, both in one message. Helper one: run the shell command \"sleep 60; echo ONE-done\" and report. Helper two: run the shell command \"sleep 20; echo TWO-done\" and report. Then reply 'started' without waiting. When they report back, tell me both outputs, or that one was stopped.",
            );
            let log = std::sync::Arc::new(Log(Mutex::new(Vec::new())));
            let (_tx, cancel) = tokio::sync::oneshot::channel();
            let (fire_tx, fire) = tokio::sync::mpsc::unbounded_channel();
            let (_, say) = tokio::sync::mpsc::unbounded_channel();
            let mut control = Control { cancel, fire, say };
            let start = Instant::now();
            let watch = log.clone();
            let firing = tokio::spawn(async move {
                loop {
                    tokio::time::sleep(Duration::from_millis(200)).await;
                    let hired = watch.0.lock().unwrap().iter().find_map(|(_, e)| match e {
                        WorkEvent::Hire { id, task } if task.contains("60") => Some(id.clone()),
                        _ => None,
                    });
                    if let Some(id) = hired {
                        tokio::time::sleep(Duration::from_secs(4)).await;
                        let sent = Instant::now();
                        fire_tx.send(id).unwrap();
                        return sent;
                    }
                }
            });
            let finish = execute(&run, &*log, &mut control).await.unwrap();
            let sent = firing.await.unwrap();
            println!("ended after {:?}\n{}", start.elapsed(), report(&log, start));
            assert!(matches!(finish, Finish::Done));
            let events = log.0.lock().unwrap();
            let fired_at = events.iter().find_map(|(at, e)| match e {
                WorkEvent::CrewDone {
                    outcome: CrewOutcome::Fired,
                    ..
                } => Some(*at),
                _ => None,
            });
            println!(
                "fired helper reported {:?} after the fire",
                fired_at.map(|at| at.duration_since(sent))
            );
            assert!(fired_at.is_some_and(|at| at.duration_since(sent) < Duration::from_secs(5)));
            assert!(start.elapsed() < Duration::from_secs(55));
            let done = events
                .iter()
                .filter(|(_, e)| {
                    matches!(
                        e,
                        WorkEvent::CrewDone {
                            outcome: CrewOutcome::Done,
                            ..
                        }
                    )
                })
                .count();
            assert!(done >= 1, "the second helper should finish normally");
        }

        #[tokio::test]
        #[ignore]
        async fn the_foreman_answers_a_message_while_its_helper_still_works() {
            let (run, _dir) = run(
                "Start ONE background helper with the Agent tool, run_in_background true; its job is to run the shell command \"sleep 30; echo helper-finished\" in the background and report the output. Then reply \"started\" without waiting. When the helper reports back, tell me its output.",
            );
            let log = std::sync::Arc::new(Log(Mutex::new(Vec::new())));
            let (_tx, cancel) = tokio::sync::oneshot::channel();
            let (_, fire) = tokio::sync::mpsc::unbounded_channel();
            let (say_tx, say) = tokio::sync::mpsc::unbounded_channel();
            let mut control = Control { cancel, fire, say };
            let start = Instant::now();
            let watch = log.clone();
            let talking = tokio::spawn(async move {
                loop {
                    tokio::time::sleep(Duration::from_millis(200)).await;
                    if watch
                        .0
                        .lock()
                        .unwrap()
                        .iter()
                        .any(|(_, e)| matches!(e, WorkEvent::Hire { .. }))
                    {
                        break;
                    }
                }
                tokio::time::sleep(Duration::from_secs(5)).await;
                say_tx
                    .send(crate::agents::run::Say {
                        text: "what is the helper doing? answer in one short sentence".into(),
                        images: Vec::new(),
                    })
                    .unwrap();
                Instant::now()
            });
            let finish = execute(&run, &*log, &mut control).await.unwrap();
            let sent = talking.await.unwrap();
            println!("ended after {:?}\n{}", start.elapsed(), report(&log, start));
            assert!(matches!(finish, Finish::Done));
            let events = log.0.lock().unwrap();
            let at = |want: &dyn Fn(&WorkEvent) -> bool| events.iter().position(|(_, e)| want(e));
            let said =
                at(&|e| matches!(e, WorkEvent::Said { .. })).expect("the message was handed over");
            let helper_done = at(&|e| {
                matches!(
                    e,
                    WorkEvent::CrewDone {
                        outcome: CrewOutcome::Done,
                        ..
                    }
                )
            })
            .expect("the helper still completes");
            let answer = events[said..helper_done]
                .iter()
                .find(|(_, e)| matches!(e, WorkEvent::Text { .. }))
                .expect("the foreman answered before the helper finished");
            println!(
                "answered {:?} after the message, helper done {:?} after it",
                answer.0.duration_since(sent),
                events[helper_done].0.duration_since(sent)
            );
            let usages: Vec<f64> = events
                .iter()
                .filter_map(|(_, e)| match e {
                    WorkEvent::Usage { cost_usd, .. } => *cost_usd,
                    _ => None,
                })
                .collect();
            println!("one usage per result, each its own cost: {usages:?}");
            assert!(usages.len() >= 3);
            assert!(usages.iter().all(|c| *c >= 0.0));
        }

        #[tokio::test]
        #[ignore]
        async fn an_order_without_helpers_ends_at_once() {
            let (run, _dir) = run("Reply with the single word: pong");
            let log = Log(Mutex::new(Vec::new()));
            let (mut control, _tx) = Control::detached();
            let start = Instant::now();
            let finish = execute(&run, &log, &mut control).await.unwrap();
            let events = log.0.lock().unwrap();
            let result_at = events
                .iter()
                .find(|(_, e)| matches!(e, WorkEvent::Usage { .. }))
                .unwrap()
                .0;
            println!(
                "result at {:?}, ended {:?} later",
                result_at.duration_since(start),
                result_at.elapsed()
            );
            assert!(matches!(finish, Finish::Done));
        }

        #[tokio::test]
        #[ignore]
        async fn a_stopped_order_dies_at_once() {
            let (run, _dir) = run(
                "Start ONE background helper using the Agent tool with run_in_background true that runs the shell command \"sleep 60\" and reply \"started\".",
            );
            let log = Log(Mutex::new(Vec::new()));
            let (mut control, tx) = Control::detached();
            let stopper = tokio::spawn(async move {
                tokio::time::sleep(Duration::from_secs(12)).await;
                let _ = tx.send(());
                Instant::now()
            });
            let finish = execute(&run, &log, &mut control).await.unwrap();
            let returned = Instant::now();
            let sent = stopper.await.unwrap();
            println!(
                "stop sent, returned {:?} later",
                returned.duration_since(sent)
            );
            assert!(matches!(finish, Finish::Cancelled));
        }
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
                summary: Some("It says hello".into()),
                reason: None
            }]
        );
    }

    #[test]
    fn a_killed_task_keeps_the_status_it_reported() {
        let line = r#"{"type":"system","subtype":"task_notification","task_id":"a","tool_use_id":"toolu_A","status":"killed","summary":"Agent was stopped"}"#;
        assert_eq!(
            parse_line(line),
            vec![WorkEvent::CrewDone {
                id: "toolu_A".into(),
                outcome: CrewOutcome::Stopped,
                summary: Some("Agent was stopped".into()),
                reason: Some("killed: Agent was stopped".into())
            }]
        );
    }

    #[test]
    fn background_shell_tasks_are_not_crew() {
        let line = r#"{"type":"system","subtype":"task_started","tool_use_id":"toolu_B","description":"npm run dev","task_type":"local_bash"}"#;
        assert!(parse_line(line).is_empty());
    }

    #[test]
    fn compaction_and_context_are_reported() {
        let boundary = r#"{"type":"system","subtype":"compact_boundary","compact_metadata":{"trigger":"manual","pre_tokens":182000}}"#;
        assert_eq!(
            parse_line(boundary),
            vec![WorkEvent::Compacted {
                before: Some(182000),
                after: None
            }]
        );
        let reply = r#"{"type":"assistant","message":{"model":"claude-x","content":[],"usage":{"input_tokens":5,"cache_read_input_tokens":1000,"cache_creation_input_tokens":20,"output_tokens":9}},"parent_tool_use_id":null}"#;
        assert_eq!(
            parse_line(reply),
            vec![WorkEvent::Context {
                tokens: Some(1025),
                window: None
            }]
        );
        let result =
            r#"{"type":"result","usage":{},"modelUsage":{"claude-x":{"contextWindow":1000000}}}"#;
        assert!(parse_line(result).contains(&WorkEvent::Context {
            tokens: None,
            window: Some(1000000)
        }));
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
    fn each_result_reports_the_cost_its_own_turn_added() {
        let usage = |total| WorkEvent::Usage {
            tokens: 1,
            cost_usd: Some(total),
        };
        let mut so_far = 0.0;
        let costs: Vec<_> = [0.5, 0.75, 0.75]
            .into_iter()
            .map(|t| match new_cost_only(usage(t), &mut so_far) {
                WorkEvent::Usage { cost_usd, .. } => cost_usd.unwrap(),
                _ => unreachable!(),
            })
            .collect();
        assert_eq!(costs, [0.5, 0.25, 0.0]);
    }

    #[test]
    fn stopping_a_helper_is_claude_codes_stop_task_request() {
        let sent: Value = serde_json::from_str(&stop_request("a1b2")).unwrap();
        assert_eq!(sent["type"], "control_request");
        assert_eq!(sent["request"]["subtype"], "stop_task");
        assert_eq!(sent["request"]["task_id"], "a1b2");
        assert_eq!(sent["request_id"], "sweatshop-stop-a1b2");
    }

    #[test]
    fn only_a_fired_helper_that_stopped_counts_as_fired() {
        let stopped = |id: &str| WorkEvent::CrewDone {
            id: id.into(),
            outcome: CrewOutcome::Stopped,
            summary: Some("Agent stopped".into()),
            reason: Some("stopped: Agent stopped".into()),
        };
        let fired: HashSet<String> = ["toolu_A".to_owned()].into();
        let out = fired_as_such(vec![stopped("toolu_A"), stopped("toolu_B")], &fired);
        assert_eq!(
            out[0],
            WorkEvent::CrewDone {
                id: "toolu_A".into(),
                outcome: CrewOutcome::Fired,
                summary: Some("Agent stopped".into()),
                reason: None
            }
        );
        assert_eq!(out[1], stopped("toolu_B"));
    }

    #[test]
    fn noise_is_ignored() {
        assert!(parse_line("not json").is_empty());
        assert!(parse_line(r#"{"type":"rate_limit_event"}"#).is_empty());
    }
}
