//! Runs the user's own `codex` program as the foreman for one order, through its app server,
//! which (unlike `codex exec`) reports every helper agent the foreman hires and what each does.

use std::collections::{HashMap, HashSet};
use std::time::{Duration, Instant};

use serde::Deserialize;
use serde_json::{Value, json};

use crate::agents::events::{
    CrewOutcome, Finish, MAX_DIFF_LINES, PermissionMode, Sink, Step, WorkEvent, change_line,
    output_tail, shorten, shorten_command,
};
use crate::agents::hold::IDLE_CAP;
use crate::agents::images;
use crate::agents::run::{Control, Order, Probe, Program, Running, items, stderr_tail};
use crate::projects::place::Place;
use crate::remote::far::Input;
use crate::remote::{self, Machine};
use crate::validate;

const CODEX: Program = Program {
    name: "codex",
    title: "Codex",
    install: "Install Codex (npm install -g @openai/codex) and run `codex login` once in a terminal.",
};
/// How long a stopped foreman gets to wind down before its process is killed.
const STOP_GRACE: Duration = Duration::from_secs(4);
const ASK_TIMEOUT: Duration = Duration::from_secs(20);
const SKILLS_PROBE: &str = "codex-skills";
/// Longest skill path accepted from the window.
const MAX_SKILL_PATH: usize = 1024;

fn sandbox(mode: PermissionMode) -> &'static str {
    match mode {
        PermissionMode::Guarded => "read-only",
        PermissionMode::AcceptEdits | PermissionMode::Auto => "workspace-write",
        PermissionMode::Plan => "read-only",
        PermissionMode::BypassPermissions => "danger-full-access",
    }
}

fn app_server() -> Vec<String> {
    vec!["app-server".to_owned()]
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CodexRun {
    #[serde(flatten)]
    order: Order,
    /// The foreman's Codex thread, after its first order.
    thread_id: Option<String>,
    /// Skills the order calls by name, as `skills/list` reported them.
    #[serde(default)]
    skills: Vec<SkillRef>,
}

#[derive(Debug, Deserialize)]
pub struct SkillRef {
    name: String,
    path: String,
}

fn check_skills(skills: &[SkillRef]) -> Result<(), String> {
    for skill in skills {
        validate::skill_name(&skill.name)?;
        if skill.path.is_empty()
            || skill.path.len() > MAX_SKILL_PATH
            || skill.path.contains(['\n', '\r', '\0'])
        {
            return Err("invalid skill path".into());
        }
    }
    Ok(())
}

impl CodexRun {
    pub fn job_id(&self) -> &str {
        &self.order.job_id
    }
}

/// Checks the order and runs it to the end; its events go to `sink` as they happen.
pub async fn execute(
    run: &CodexRun,
    sink: &dyn Sink,
    control: &mut Control,
) -> Result<Finish, String> {
    let place = run.order.check(run.thread_id.as_deref())?;
    check_skills(&run.skills)?;
    let boxed = {
        let here: Vec<_> = images::check(&run.order.images)?
            .into_iter()
            .map(|p| p.path)
            .collect();
        run.order.boxed(&place, CODEX.name, &here).await?
    };
    let (cwd, pictures) = match &boxed {
        Some(b) => (b.workdir.clone(), b.pictures.clone()),
        None => (
            place.shown(),
            picture_paths(&place, &run.order.images).await?,
        ),
    };
    let mut agent = CODEX
        .start(
            &place,
            &run.order.job_id,
            &app_server(),
            Input::Lines,
            boxed,
        )
        .await?;
    let outcome = shift(&mut agent, &cwd, run, &pictures, sink, &mut control.cancel).await;
    // The app server keeps running after a turn; this run is over, so it goes.
    let errors = agent.close(outcome.is_err()).await;
    outcome.map_err(|e| with_tail(e, &errors))
}

fn with_tail(error: String, errors: &str) -> String {
    let tail = stderr_tail(errors);
    if tail.is_empty() {
        error
    } else {
        format!("{error}\n{tail}")
    }
}

/// JSON-RPC over the app server's input and output, one message per line.
struct Rpc<'a> {
    pipe: &'a mut Running,
    next_id: u64,
}

impl<'a> Rpc<'a> {
    fn new(pipe: &'a mut Running) -> Self {
        Rpc { pipe, next_id: 1 }
    }

    async fn write(&mut self, message: Value) -> Result<(), String> {
        self.pipe.write_line(&message.to_string()).await
    }

    async fn read(&mut self) -> Result<Value, String> {
        self.pipe
            .next_json()
            .await?
            .ok_or_else(|| "codex stopped unexpectedly".to_owned())
    }

    fn request_message(&mut self, method: &str, params: Value) -> (u64, Value) {
        let id = self.next_id;
        self.next_id += 1;
        (
            id,
            json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params }),
        )
    }
}

/// Where everything the app server says, other than answers to requests, ends up.
struct Listener<'a> {
    crew: Translator,
    /// None while only asking the server something, such as which models it has.
    sink: Option<&'a dyn Sink>,
}

impl<'a> Listener<'a> {
    fn new(sink: Option<&'a dyn Sink>) -> Self {
        Listener {
            crew: Translator::default(),
            sink,
        }
    }

    /// Forwards a notification to the window, or returns the reply a server request needs.
    fn hear(&mut self, message: Value) -> Result<Option<Value>, String> {
        if message.get("id").is_some() && message.get("method").is_some() {
            return Ok(Some(decline(&message)));
        }
        if let (Some(method), Some(sink)) = (message["method"].as_str(), self.sink) {
            for event in self.crew.handle(method, &message["params"]) {
                sink.emit(event)?;
            }
        }
        Ok(None)
    }
}

/// Sends a request and waits for its answer; everything else that arrives meanwhile goes
/// to the listener.
async fn call(
    rpc: &mut Rpc<'_>,
    method: &str,
    params: Value,
    other: &mut Listener<'_>,
) -> Result<Value, String> {
    let (id, message) = rpc.request_message(method, params);
    rpc.write(message).await?;
    loop {
        let message = rpc.read().await?;
        if message.get("method").is_none() && message.get("id").and_then(Value::as_u64) == Some(id)
        {
            if let Some(error) = message.get("error") {
                let detail = error["message"].as_str().unwrap_or("unknown error");
                return Err(format!("codex refused {method}: {detail}"));
            }
            return Ok(message["result"].clone());
        }
        if let Some(reply) = other.hear(message)? {
            rpc.write(reply).await?;
        }
    }
}

/// The app server asks before risky actions; the foreman runs with approvals off, so any
/// request that still arrives is declined rather than left hanging.
fn decline(request: &Value) -> Value {
    json!({
        "jsonrpc": "2.0",
        "id": request["id"],
        "error": { "code": -32601, "message": "Sweatshop doesn't answer this request" },
    })
}

/// The app server's opening exchange, which comes before any other request.
async fn handshake(rpc: &mut Rpc<'_>, listener: &mut Listener<'_>) -> Result<(), String> {
    let client =
        json!({ "name": "sweatshop", "title": "Sweatshop", "version": env!("CARGO_PKG_VERSION") });
    let params = json!({ "clientInfo": client, "capabilities": null });
    call(rpc, "initialize", params, listener).await?;
    rpc.write(json!({ "jsonrpc": "2.0", "method": "initialized" }))
        .await
}

/// Asks a fresh app server one question, then stops it.
async fn ask(mut probe: Probe, method: &str, params: Value, late: &str) -> Result<Value, String> {
    let asked = {
        let mut rpc = Rpc::new(&mut probe.agent);
        let mut quiet = Listener::new(None);
        tokio::time::timeout(ASK_TIMEOUT, async {
            handshake(&mut rpc, &mut quiet).await?;
            call(&mut rpc, method, params, &mut quiet).await
        })
        .await
        .map_err(|_| late.to_owned())
    };
    probe.end().await;
    asked?
}

/// A model the user's Codex can run, with the reasoning efforts it takes.
#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CodexModel {
    id: String,
    name: String,
    desc: String,
    is_default: bool,
    /// Codex keeps it off its own picker (older models, mostly); Sweatshop lists it as older.
    older: bool,
    efforts: Vec<String>,
}

/// Models Codex runs for itself, not ones to chat with: its approval reviewer.
const NOT_FOR_CHAT: [&str; 1] = ["codex-auto-review"];

/// Asks the user's Codex which models their login can use.
#[tauri::command]
pub async fn codex_models() -> Result<Vec<CodexModel>, String> {
    let probe = CODEX.probe_here(&app_server(), Input::Lines).await?;
    let list = ask(
        probe,
        "model/list",
        json!({ "includeHidden": true }),
        "Codex took too long to list its models",
    )
    .await?;
    Ok(parse_models(&list))
}

/// A skill the user's Codex offers in a folder.
#[derive(Debug, serde::Serialize)]
pub struct CodexSkill {
    name: String,
    desc: String,
    path: String,
}

/// Asks the user's Codex which skills it offers in this folder (theirs, the project's, its own).
#[tauri::command]
pub async fn codex_skills(
    folder: String,
    machine: Option<Machine>,
) -> Result<Vec<CodexSkill>, String> {
    let place = Place::open(&folder, machine)?;
    let probe = CODEX
        .probe_in(&place, SKILLS_PROBE, &app_server(), Input::Lines)
        .await?;
    let list = ask(
        probe,
        "skills/list",
        json!({ "cwds": [place.shown()] }),
        "Codex took too long to list its skills",
    )
    .await?;
    Ok(parse_skills(&list))
}

fn parse_skills(list: &Value) -> Vec<CodexSkill> {
    let mut out: Vec<CodexSkill> = Vec::new();
    for s in items(&list["data"]).flat_map(|entry| items(&entry["skills"])) {
        let (Some(name), Some(path)) = (s["name"].as_str(), s["path"].as_str()) else {
            continue;
        };
        // The same skill can sit in more than one folder; the first one Codex lists wins.
        if s["enabled"] == false
            || validate::skill_name(name).is_err()
            || out.iter().any(|o| o.name == name)
        {
            continue;
        }
        let desc = s["shortDescription"]
            .as_str()
            .or_else(|| s["description"].as_str())
            .unwrap_or_default();
        out.push(CodexSkill {
            name: name.to_owned(),
            desc: shorten(desc),
            path: path.to_owned(),
        });
    }
    out
}

fn parse_models(list: &Value) -> Vec<CodexModel> {
    items(&list["data"])
        .filter_map(|m| {
            let id = m["model"].as_str().or_else(|| m["id"].as_str())?;
            validate::model(id).ok()?;
            if NOT_FOR_CHAT.contains(&id) {
                return None;
            }
            Some(CodexModel {
                id: id.to_owned(),
                name: m["displayName"].as_str().unwrap_or(id).to_owned(),
                desc: m["description"].as_str().unwrap_or_default().to_owned(),
                is_default: m["isDefault"].as_bool() == Some(true),
                older: m["hidden"].as_bool() == Some(true),
                efforts: items(&m["supportedReasoningEfforts"])
                    .filter_map(|e| e["reasoningEffort"].as_str().map(str::to_owned))
                    .collect(),
            })
        })
        .collect()
}

/// Where Codex reads each picture: the file here, or a copy sent to the other machine.
async fn picture_paths(place: &Place, paths: &[String]) -> Result<Vec<String>, String> {
    let mut out = Vec::new();
    for picture in images::check(paths)? {
        out.push(match place.machine() {
            None => picture.path.to_string_lossy().into_owned(),
            Some(machine) => remote::upload_picture(machine, &picture.path).await?,
        });
    }
    Ok(out)
}

/// The request that opens the foreman's thread: a new one, the one it had, or for a side
/// question a copy of it.
fn thread_request(cwd: &str, run: &CodexRun) -> (&'static str, Value) {
    let order = &run.order;
    let mut settings = json!({
        "cwd": cwd,
        "approvalPolicy": "never",
        "sandbox": if order.side { "read-only" } else { sandbox(order.permission_mode) },
    });
    if order.side {
        settings["ephemeral"] = json!(true);
    }
    if let Some(model) = &order.model {
        settings["model"] = json!(model);
    }
    let Some(id) = &run.thread_id else {
        return ("thread/start", settings);
    };
    settings["threadId"] = json!(id);
    // A side question works on a copy, so the foreman's thread never sees it.
    if order.side {
        // Codex refuses an ephemeral fork that would send back the whole history.
        settings["excludeTurns"] = json!(true);
        ("thread/fork", settings)
    } else {
        ("thread/resume", settings)
    }
}

/// The order for a turn: the skills it calls, its text, then its pictures.
fn turn_request(run: &CodexRun, thread: &str, pictures: &[String]) -> Value {
    let mut input: Vec<Value> = run
        .skills
        .iter()
        .map(|s| json!({ "type": "skill", "name": s.name, "path": s.path }))
        .collect();
    input.push(json!({ "type": "text", "text": run.order.prompt, "text_elements": [] }));
    input.extend(
        pictures
            .iter()
            .map(|path| json!({ "type": "localImage", "path": path })),
    );
    let mut order = json!({ "threadId": thread, "input": input });
    if let Some(effort) = run.order.effort {
        order["effort"] = json!(effort.flag());
    }
    order
}

/// One order from start to end: open the thread, start the turn and follow it.
async fn shift(
    agent: &mut Running,
    cwd: &str,
    run: &CodexRun,
    pictures: &[String],
    sink: &dyn Sink,
    cancel: &mut tokio::sync::oneshot::Receiver<()>,
) -> Result<Finish, String> {
    let mut rpc = Rpc::new(agent);
    let mut listener = Listener::new(Some(sink));
    handshake(&mut rpc, &mut listener).await?;
    let (method, settings) = thread_request(cwd, run);
    let started = call(&mut rpc, method, settings, &mut listener).await?;
    let thread = started["thread"]["id"]
        .as_str()
        .ok_or("codex didn't say which thread it opened")?
        .to_owned();
    sink.emit(WorkEvent::Session { id: thread.clone() })?;
    listener.crew.main = Some(thread.clone());
    let order = turn_request(run, &thread, pictures);
    let turn = call(&mut rpc, "turn/start", order, &mut listener).await?;
    let turn_id = turn["turn"]["id"].as_str().unwrap_or_default();
    follow_turn(&mut rpc, &mut listener, &thread, turn_id, cancel).await
}

async fn follow_turn(
    rpc: &mut Rpc<'_>,
    listener: &mut Listener<'_>,
    thread: &str,
    turn_id: &str,
    cancel: &mut tokio::sync::oneshot::Receiver<()>,
) -> Result<Finish, String> {
    let mut last_event = Instant::now();
    loop {
        // The server is let go only when the foreman is done and no helper is left; killing
        // it sooner would cut the helpers off mid-work.
        match &listener.crew.ended {
            Some(Err(e)) => return Err(e.clone()),
            Some(Ok(())) if listener.crew.outstanding() == 0 => return Ok(Finish::Done),
            _ => {}
        }
        let left = IDLE_CAP.saturating_sub(last_event.elapsed());
        if left.is_zero() {
            send_home(
                listener,
                "Codex went quiet for 3 hours, so this order was closed",
            )?;
            return Ok(Finish::Done);
        }
        tokio::select! {
            _ = &mut *cancel => {
                if listener.crew.ended.is_some() {
                    send_home(listener, "stopped by the boss")?;
                } else {
                    interrupt(rpc, listener, thread, turn_id).await?;
                }
                return Ok(Finish::Cancelled);
            }
            message = rpc.read() => {
                last_event = Instant::now();
                if let Some(reply) = listener.hear(message?)? {
                    rpc.write(reply).await?;
                }
            }
            () = tokio::time::sleep(left) => {}
        }
    }
}

fn send_home(listener: &mut Listener<'_>, reason: &str) -> Result<(), String> {
    let events = listener.crew.send_home(reason);
    match listener.sink {
        Some(sink) => events.into_iter().try_for_each(|e| sink.emit(e)),
        None => Ok(()),
    }
}

/// Asks the foreman to stop and gives the crew a moment to put their tools down; the server
/// is stopped after either way.
async fn interrupt(
    rpc: &mut Rpc<'_>,
    listener: &mut Listener<'_>,
    thread: &str,
    turn_id: &str,
) -> Result<(), String> {
    let params = json!({ "threadId": thread, "turnId": turn_id });
    let (_, stop) = rpc.request_message("turn/interrupt", params);
    rpc.write(stop).await?;
    // Running out of grace is the normal way this ends.
    let _ = tokio::time::timeout(STOP_GRACE, async {
        while let Ok(message) = rpc.read().await {
            if listener.hear(message).is_err() || listener.crew.ended.is_some() {
                break;
            }
        }
    })
    .await;
    Ok(())
}

/// Turns the app server's notifications into window events: the foreman's words and work,
/// and each helper it hires, what they do and how they finish.
#[derive(Default)]
struct Translator {
    main: Option<String>,
    crew: HashSet<String>,
    finished: HashSet<String>,
    last_words: HashMap<String, String>,
    /// Helpers whose thread has worked; going idle again is how a helper's end shows.
    active: HashSet<String>,
    ended: Option<Result<(), String>>,
}

/// "read_note" or "/team/read_note" becomes "Read note".
fn task_name(path: &str) -> String {
    let last = path
        .rsplit('/')
        .find(|s| !s.is_empty())
        .unwrap_or("Helping out");
    let words = last.replace(['_', '-'], " ");
    let mut chars = words.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().chain(chars).collect(),
        None => "Helping out".into(),
    }
}

/// Codex runs every command through a shell (`/usr/bin/bash -lc '…'`, `powershell.exe -Command …`);
/// the work log shows only the command itself.
fn unwrap_shell(command: &str) -> &str {
    const WRAPPERS: [&str; 4] = [" -lc ", " -c ", " -Command ", " /c "];
    let Some((shell, inner)) = WRAPPERS.iter().find_map(|w| command.split_once(w)) else {
        return command;
    };
    if shell.contains(' ') {
        return command;
    }
    let inner = inner.trim();
    inner
        .strip_prefix('\'')
        .and_then(|s| s.strip_suffix('\''))
        .or_else(|| inner.strip_prefix('"').and_then(|s| s.strip_suffix('"')))
        .unwrap_or(inner)
}

fn text_of<'v>(item: &'v Value, key: &str) -> &'v str {
    item[key].as_str().unwrap_or_default()
}

fn command_line(item: &Value) -> String {
    shorten_command(unwrap_shell(text_of(item, "command")))
}

fn changed_paths(changes: &[Value]) -> String {
    let paths: Vec<&str> = changes.iter().filter_map(|c| c["path"].as_str()).collect();
    shorten(&paths.join(", "))
}

fn mcp_label(item: &Value) -> String {
    format!(
        "{} · {}",
        item["tool"].as_str().unwrap_or("tool"),
        text_of(item, "server")
    )
}

fn search_query(item: &Value) -> String {
    shorten(text_of(item, "query"))
}

/// What a command, an edit or a tool call amounts to, as a work log line.
fn describe(item: &Value) -> Option<String> {
    match item["type"].as_str()? {
        "commandExecution" => Some(format!("Command · {}", command_line(item))),
        "fileChange" => Some(format!(
            "Edit · {}",
            changed_paths(item["changes"].as_array()?)
        )),
        "mcpToolCall" => Some(mcp_label(item)),
        "webSearch" => Some(format!("Search · {}", search_query(item))),
        _ => None,
    }
}

/// A command as a step. Codex reads its own commands, so a lone `cat` or `rg` shows as what
/// it is.
fn command_step(item: &Value) -> Step {
    let command = command_line(item);
    let Some([only]) = item["commandActions"].as_array().map(Vec::as_slice) else {
        return ("Run", command, Vec::new());
    };
    match only["type"].as_str() {
        Some("read") => ("Read", text_of(only, "path").to_owned(), Vec::new()),
        Some("search") => (
            "Search",
            only["query"].as_str().map(shorten).unwrap_or(command),
            Vec::new(),
        ),
        _ => ("Run", command, Vec::new()),
    }
}

/// The changed lines of a file change's unified diffs, without the file headers.
fn changed_lines(changes: &[Value]) -> Vec<String> {
    changes
        .iter()
        .filter_map(|c| c["diff"].as_str())
        .flat_map(str::lines)
        .filter(|l| !l.starts_with("+++") && !l.starts_with("---"))
        .filter_map(|l| {
            let (sign, rest) = l.split_at_checked(1)?;
            matches!(sign, "+" | "-").then(|| change_line(sign, rest))
        })
        .take(MAX_DIFF_LINES)
        .collect()
}

/// A helper's tool call as a step in its session.
fn crew_step(item: &Value) -> Option<Step> {
    match item["type"].as_str()? {
        "commandExecution" => Some(command_step(item)),
        "fileChange" => {
            let changes = item["changes"].as_array()?;
            Some(("Edit", changed_paths(changes), changed_lines(changes)))
        }
        "mcpToolCall" => Some(("Tool", mcp_label(item), Vec::new())),
        "webSearch" => Some(("Search", search_query(item), Vec::new())),
        _ => None,
    }
}

fn crew_turn_outcome(turn: &Value) -> CrewOutcome {
    match turn["status"].as_str() {
        Some("failed") => CrewOutcome::Failed,
        Some("interrupted") => CrewOutcome::Stopped,
        _ => CrewOutcome::Done,
    }
}

fn step_done(thread: &str, item: &Value) -> WorkEvent {
    let failed = matches!(item["status"].as_str(), Some("failed" | "declined"))
        || item["exitCode"].as_i64().is_some_and(|code| code != 0);
    WorkEvent::CrewStepDone {
        id: thread.to_owned(),
        call_id: text_of(item, "id").to_owned(),
        output: item["aggregatedOutput"].as_str().and_then(output_tail),
        failed,
    }
}

/// The foreman starting a message or a piece of work.
fn foreman_item(item: &Value) -> Option<WorkEvent> {
    if item["type"] == "agentMessage" {
        return Some(WorkEvent::Paragraph);
    }
    let detail = describe(item)?;
    let name = detail.split(" · ").next().unwrap_or("Tool").to_owned();
    Some(WorkEvent::Tool { name, detail })
}

impl Translator {
    fn handle(&mut self, method: &str, params: &Value) -> Vec<WorkEvent> {
        let thread = params["threadId"].as_str().unwrap_or_default();
        if self.main.as_deref() == Some(thread) {
            self.foreman_event(method, params)
        } else if self.crew.contains(thread) {
            self.crew_event(thread, method, params)
        } else {
            Vec::new()
        }
    }

    fn foreman_event(&mut self, method: &str, params: &Value) -> Vec<WorkEvent> {
        let item = &params["item"];
        match method {
            "item/agentMessage/delta" => params["delta"]
                .as_str()
                .map(|delta| WorkEvent::Text {
                    text: delta.to_owned(),
                })
                .into_iter()
                .collect(),
            "item/started" | "item/completed" if item["type"] == "subAgentActivity" => {
                self.crew_activity(item).into_iter().collect()
            }
            "item/completed" if item["type"] == "collabAgentToolCall" => self.spawned(item),
            "turn/started" => {
                self.ended = None;
                Vec::new()
            }
            "item/started" => foreman_item(item).into_iter().collect(),
            "turn/completed" => self.foreman_done(&params["turn"]),
            "thread/tokenUsage/updated" => {
                let usage = &params["tokenUsage"];
                let context = WorkEvent::Context {
                    tokens: usage["last"]["totalTokens"].as_u64(),
                    window: usage["modelContextWindow"].as_u64(),
                };
                usage["last"]["totalTokens"]
                    .as_u64()
                    .map(|tokens| WorkEvent::Usage {
                        tokens,
                        cost_usd: None,
                    })
                    .into_iter()
                    .chain([context])
                    .collect()
            }
            "error" if params["willRetry"] != true => {
                let message = params["error"]["message"]
                    .as_str()
                    .unwrap_or("Codex reported an error");
                vec![WorkEvent::Error {
                    message: message.to_owned(),
                }]
            }
            _ => Vec::new(),
        }
    }

    fn crew_event(&mut self, thread: &str, method: &str, params: &Value) -> Vec<WorkEvent> {
        let item = &params["item"];
        let event = match method {
            "item/started" => crew_step(item).map(|(verb, target, diff)| WorkEvent::CrewStep {
                id: thread.to_owned(),
                call_id: text_of(item, "id").to_owned(),
                verb: verb.to_owned(),
                target,
                diff,
            }),
            "item/completed" if item["type"] == "agentMessage" => self.crew_thought(thread, item),
            "item/completed" if crew_step(item).is_some() => Some(step_done(thread, item)),
            "turn/completed" => {
                let turn = &params["turn"];
                let reason = turn["status"]
                    .as_str()
                    .filter(|s| *s != "completed")
                    .map(|s| match turn["error"]["message"].as_str() {
                        Some(m) => format!("{s}: {m}"),
                        None => s.to_owned(),
                    });
                self.crew_done(thread, crew_turn_outcome(turn), reason)
            }
            "thread/status/changed" => self.crew_status(thread, &params["status"]),
            "thread/tokenUsage/updated" => params["tokenUsage"]["total"]["totalTokens"]
                .as_u64()
                .map(|tokens| WorkEvent::CrewTokens {
                    id: thread.to_owned(),
                    tokens,
                }),
            _ => None,
        };
        event.into_iter().collect()
    }

    /// The helpers a `spawnAgent` call started; Codex reports them by thread.
    fn spawned(&mut self, item: &Value) -> Vec<WorkEvent> {
        if item["tool"] != "spawnAgent" {
            return Vec::new();
        }
        let task = shorten(text_of(item, "prompt"));
        items(&item["receiverThreadIds"])
            .filter_map(Value::as_str)
            .filter(|id| self.crew.insert((*id).to_owned()))
            .map(|id| WorkEvent::Hire {
                id: id.to_owned(),
                task: task.clone(),
            })
            .collect()
    }

    /// A helper's thread working, then going idle: that is the helper being done, since Codex
    /// sends no turn end for a helper that finishes by itself.
    fn crew_status(&mut self, thread: &str, status: &Value) -> Option<WorkEvent> {
        match status["type"].as_str()? {
            "active" => {
                self.active.insert(thread.to_owned());
                None
            }
            "idle" if self.active.remove(thread) => self.crew_done(thread, CrewOutcome::Done, None),
            _ => None,
        }
    }

    /// How many hired helpers haven't finished.
    fn outstanding(&self) -> usize {
        self.crew.difference(&self.finished).count()
    }

    /// Sends every helper still on the clock home, for the reason given.
    fn send_home(&mut self, reason: &str) -> Vec<WorkEvent> {
        let open: Vec<String> = self.crew.difference(&self.finished).cloned().collect();
        open.iter()
            .filter_map(|id| self.crew_done(id, CrewOutcome::Stopped, Some(reason.to_owned())))
            .collect()
    }

    /// A helper the foreman hired starting, finishing or being stopped.
    fn crew_activity(&mut self, item: &Value) -> Option<WorkEvent> {
        let id = text_of(item, "agentThreadId");
        match item["kind"].as_str()? {
            "started" if !id.is_empty() && self.crew.insert(id.to_owned()) => {
                Some(WorkEvent::Hire {
                    id: id.to_owned(),
                    task: task_name(text_of(item, "agentPath")),
                })
            }
            "completed" => self.crew_done(id, CrewOutcome::Done, None),
            "interrupted" => self.crew_done(id, CrewOutcome::Stopped, Some("interrupted".into())),
            _ => None,
        }
    }

    fn crew_thought(&mut self, thread: &str, item: &Value) -> Option<WorkEvent> {
        let text = item["text"].as_str().filter(|t| !t.trim().is_empty())?;
        self.last_words.insert(thread.to_owned(), text.to_owned());
        Some(WorkEvent::CrewThought {
            id: thread.to_owned(),
            text: text.trim().to_owned(),
        })
    }

    fn crew_done(
        &mut self,
        id: &str,
        outcome: CrewOutcome,
        reason: Option<String>,
    ) -> Option<WorkEvent> {
        if !self.crew.contains(id) || !self.finished.insert(id.to_owned()) {
            return None;
        }
        Some(WorkEvent::CrewDone {
            id: id.to_owned(),
            outcome,
            summary: self.last_words.remove(id),
            reason,
        })
    }

    /// The foreman's turn ended. Helpers still working are left to finish after a normal end
    /// (the order stays open for them); a failed or interrupted turn sends them home.
    fn foreman_done(&mut self, turn: &Value) -> Vec<WorkEvent> {
        let status = turn["status"].as_str().unwrap_or("completed");
        self.ended = Some(match status {
            "failed" => Err(turn["error"]["message"]
                .as_str()
                .unwrap_or("Codex couldn't finish the order")
                .to_owned()),
            _ => Ok(()),
        });
        if status == "completed" {
            return Vec::new();
        }
        self.send_home(&format!(
            "still working when the foreman's turn ended ({status})"
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn skills_drop_duplicates_disabled_and_bad_names() {
        let list = json!({ "data": [{ "cwd": "/p", "errors": [], "skills": [
            { "name": "hello", "path": "/p/.agents/skills/hello/SKILL.md", "enabled": true, "description": "Says hello" },
            { "name": "hello", "path": "/p/.codex/skills/hello/SKILL.md", "enabled": true, "description": "again" },
            { "name": "off", "path": "/x", "enabled": false, "description": "" },
            { "name": "bad name", "path": "/y", "enabled": true, "description": "" },
            { "name": "review-agent", "path": "/z", "enabled": true, "description": "long", "shortDescription": "Review" },
        ]}]});
        let names: Vec<_> = parse_skills(&list)
            .into_iter()
            .map(|s| (s.name, s.desc))
            .collect();
        assert_eq!(
            names,
            [
                ("hello".to_owned(), "Says hello".to_owned()),
                ("review-agent".to_owned(), "Review".to_owned())
            ]
        );
    }

    const MAIN: &str = "main-thread";
    const HELPER: &str = "helper-thread";

    fn foreman() -> Translator {
        Translator {
            main: Some(MAIN.into()),
            ..Translator::default()
        }
    }

    fn hire(t: &mut Translator) -> Vec<WorkEvent> {
        let item = json!({ "type": "subAgentActivity", "id": "call_1", "kind": "started", "agentThreadId": HELPER, "agentPath": "/root/read_note" });
        t.handle("item/started", &json!({ "threadId": MAIN, "item": item }))
    }

    #[test]
    fn a_started_helper_is_hired_once() {
        let mut t = foreman();
        assert_eq!(
            hire(&mut t),
            vec![WorkEvent::Hire {
                id: HELPER.into(),
                task: "Read note".into()
            }]
        );
        assert!(hire(&mut t).is_empty());
    }

    #[test]
    fn only_the_foremans_words_reach_the_reply() {
        let mut t = foreman();
        hire(&mut t);
        let main = t.handle(
            "item/agentMessage/delta",
            &json!({ "threadId": MAIN, "delta": "hi" }),
        );
        assert_eq!(main, vec![WorkEvent::Text { text: "hi".into() }]);
        assert!(
            t.handle(
                "item/agentMessage/delta",
                &json!({ "threadId": HELPER, "delta": "x" })
            )
            .is_empty()
        );
    }

    #[test]
    fn a_helpers_command_is_a_step_in_their_session() {
        let mut t = foreman();
        hire(&mut t);
        let item = json!({ "type": "commandExecution", "id": "c1", "command": "/usr/bin/bash -lc 'npm test'", "commandActions": [] });
        assert_eq!(
            t.handle("item/started", &json!({ "threadId": HELPER, "item": item })),
            vec![WorkEvent::CrewStep {
                id: HELPER.into(),
                call_id: "c1".into(),
                verb: "Run".into(),
                target: "npm test".into(),
                diff: Vec::new()
            }]
        );
        let ended = json!({ "type": "commandExecution", "id": "c1", "command": "npm test", "aggregatedOutput": "1 failed", "exitCode": 1, "status": "completed" });
        assert_eq!(
            t.handle(
                "item/completed",
                &json!({ "threadId": HELPER, "item": ended })
            ),
            vec![WorkEvent::CrewStepDone {
                id: HELPER.into(),
                call_id: "c1".into(),
                output: Some("1 failed".into()),
                failed: true
            }]
        );
    }

    #[test]
    fn models_keep_safe_names_only() {
        let list = json!({ "data": [
            { "model": "gpt-6-luna", "displayName": "GPT-6-Luna", "isDefault": true, "supportedReasoningEfforts": [{ "reasoningEffort": "low" }] },
            { "model": "--evil", "displayName": "x" }
        ] });
        let models = parse_models(&list);
        assert_eq!(models.len(), 1);
        assert_eq!(models[0].name, "GPT-6-Luna");
        assert_eq!(models[0].efforts, vec!["low"]);
    }

    #[test]
    fn hidden_models_list_as_older_and_its_own_reviewer_is_left_out() {
        let list = json!({ "data": [
            { "model": "gpt-6-luna", "hidden": false, "description": "Fast" },
            { "model": "gpt-5.6-terra", "hidden": true, "description": "Legacy balanced model" },
            { "model": "codex-auto-review", "hidden": true }
        ] });
        let models = parse_models(&list);
        let seen: Vec<_> = models.iter().map(|m| (m.id.as_str(), m.older)).collect();
        assert_eq!(seen, vec![("gpt-6-luna", false), ("gpt-5.6-terra", true)]);
        assert_eq!(models[1].desc, "Legacy balanced model");
    }

    #[test]
    fn a_lone_read_shows_as_a_read() {
        let item = json!({ "type": "commandExecution", "command": "cat a.txt", "commandActions": [{ "type": "read", "command": "cat a.txt", "name": "a.txt", "path": "src/a.txt" }] });
        assert_eq!(
            crew_step(&item).map(|s| (s.0, s.1)),
            Some(("Read", "src/a.txt".to_owned()))
        );
    }

    #[test]
    fn a_file_change_keeps_only_changed_lines() {
        let item = json!({ "type": "fileChange", "changes": [{ "path": "a.ts", "kind": { "type": "update", "move_path": null }, "diff": "--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-old\n+new\n same" }] });
        let (verb, target, diff) = crew_step(&item).unwrap();
        assert_eq!((verb, target.as_str()), ("Edit", "a.ts"));
        assert_eq!(diff, vec!["- old", "+ new"]);
    }

    #[test]
    fn helper_tokens_are_counted_per_helper() {
        let mut t = foreman();
        hire(&mut t);
        let usage = json!({ "threadId": HELPER, "tokenUsage": { "total": { "totalTokens": 900 }, "last": { "totalTokens": 300 } } });
        assert_eq!(
            t.handle("thread/tokenUsage/updated", &usage),
            vec![WorkEvent::CrewTokens {
                id: HELPER.into(),
                tokens: 900
            }]
        );
    }

    #[test]
    fn a_helper_finishes_with_its_last_words() {
        let mut t = foreman();
        hire(&mut t);
        let said = json!({ "type": "agentMessage", "text": "It says hello" });
        t.handle(
            "item/completed",
            &json!({ "threadId": HELPER, "item": said }),
        );
        let done = t.handle(
            "turn/completed",
            &json!({ "threadId": HELPER, "turn": { "status": "completed" } }),
        );
        assert_eq!(
            done,
            vec![WorkEvent::CrewDone {
                id: HELPER.into(),
                outcome: CrewOutcome::Done,
                summary: Some("It says hello".into()),
                reason: None
            }]
        );
        assert!(
            t.handle(
                "turn/completed",
                &json!({ "threadId": HELPER, "turn": { "status": "completed" } })
            )
            .is_empty()
        );
    }

    /// A real run against the installed `codex` (a few cents): `cargo test --offline
    /// real_codex -- --ignored --nocapture`.
    mod real_codex {
        use super::*;
        use std::sync::Mutex;

        struct Log(Mutex<Vec<WorkEvent>>);

        impl Sink for Log {
            fn emit(&self, event: WorkEvent) -> Result<(), String> {
                self.0.lock().unwrap().push(event);
                Ok(())
            }
        }

        #[tokio::test]
        #[ignore]
        async fn a_background_helper_finishes_after_the_foreman_replies() {
            let dir = std::env::temp_dir().join(format!("sweatshop-codex-{}", std::process::id()));
            std::fs::create_dir_all(&dir).unwrap();
            let run: CodexRun = serde_json::from_value(json!({
                "jobId": "e2e-codex", "folder": dir.to_str().unwrap(), "model": "gpt-5.6-luna",
                "permissionMode": "bypassPermissions",
                "prompt": "Use your spawn_agent tool to start ONE sub-agent whose task is to run the shell command \"sleep 30; echo helper-finished\" and report its output. After spawning it, do NOT call wait_agent; just reply with the single word started and end your turn.",
            }))
            .unwrap();
            let log = Log(Mutex::new(Vec::new()));
            let (mut control, _tx) = Control::detached();
            let start = Instant::now();
            let finish = execute(&run, &log, &mut control).await.unwrap();
            println!("ended after {:?}", start.elapsed());
            let _ = std::fs::remove_dir_all(&dir);
            assert!(matches!(finish, Finish::Done));
            assert!(start.elapsed() >= Duration::from_secs(25));
            let events = log.0.lock().unwrap();
            let outcomes: Vec<_> = events
                .iter()
                .filter_map(|e| match e {
                    WorkEvent::CrewDone { outcome, .. } => Some(*outcome),
                    _ => None,
                })
                .collect();
            assert_eq!(outcomes, [CrewOutcome::Done]);
        }
    }

    const OUTLIVES: &str = include_str!("fixtures/codex_helper_outlives_turn.jsonl");

    /// Feeds a recording through a translator, returning the events and how many helpers were
    /// still outstanding right after the foreman's turn ended.
    fn replay() -> (Translator, Vec<WorkEvent>, usize) {
        let mut t = Translator {
            main: Some("main-thread".into()),
            ..Translator::default()
        };
        let (mut events, mut left_at_end) = (Vec::new(), usize::MAX);
        for line in OUTLIVES.lines() {
            let m: Value = serde_json::from_str(line).unwrap();
            events.extend(t.handle(m["method"].as_str().unwrap(), &m["params"]));
            if m["method"] == "turn/completed" && m["params"]["threadId"] == "main-thread" {
                left_at_end = t.outstanding();
            }
        }
        (t, events, left_at_end)
    }

    #[test]
    fn a_helper_outlives_the_foremans_turn_and_is_not_sent_home() {
        let (t, events, left_at_end) = replay();
        assert_eq!(left_at_end, 1);
        assert_eq!(t.outstanding(), 0);
        assert!(matches!(events[0], WorkEvent::Hire { .. }));
        let done: Vec<_> = events
            .iter()
            .filter_map(|e| match e {
                WorkEvent::CrewDone {
                    outcome, summary, ..
                } => Some((*outcome, summary.clone())),
                _ => None,
            })
            .collect();
        assert_eq!(done.len(), 1);
        assert_eq!(done[0].0, CrewOutcome::Done);
        assert!(done[0].1.as_deref().unwrap().contains("helper-finished"));
    }

    #[test]
    fn a_helper_still_working_is_sent_home_for_the_reason_given() {
        let mut t = foreman();
        hire(&mut t);
        t.handle(
            "thread/status/changed",
            &json!({ "threadId": HELPER, "status": { "type": "active" } }),
        );
        assert_eq!(t.outstanding(), 1);
        let events = t.send_home("stopped by the boss");
        assert!(matches!(
            events.as_slice(),
            [WorkEvent::CrewDone { outcome: CrewOutcome::Stopped, reason: Some(r), .. }] if r == "stopped by the boss"
        ));
        assert_eq!(t.outstanding(), 0);
    }

    #[test]
    fn the_foreman_finishing_sends_the_rest_home() {
        let mut t = foreman();
        hire(&mut t);
        let events = t.handle(
            "turn/completed",
            &json!({ "threadId": MAIN, "turn": { "status": "interrupted" } }),
        );
        assert_eq!(
            events,
            vec![WorkEvent::CrewDone {
                id: HELPER.into(),
                outcome: CrewOutcome::Stopped,
                summary: None,
                reason: Some("still working when the foreman's turn ended (interrupted)".into())
            }]
        );
        assert_eq!(t.ended, Some(Ok(())));
    }

    #[test]
    fn a_failed_turn_ends_with_its_reason() {
        let mut t = foreman();
        t.handle("turn/completed", &json!({ "threadId": MAIN, "turn": { "status": "failed", "error": { "message": "quota" } } }));
        assert_eq!(t.ended, Some(Err("quota".into())));
    }

    #[test]
    fn shell_wrappers_are_dropped_from_commands() {
        assert_eq!(
            unwrap_shell("powershell.exe -Command \"Get-Content a.txt\""),
            "Get-Content a.txt"
        );
        assert_eq!(unwrap_shell("git status -c x"), "git status -c x");
        assert_eq!(unwrap_shell("ls"), "ls");
    }

    #[test]
    fn a_side_question_forks_a_read_only_copy_of_the_thread() {
        let run: CodexRun = serde_json::from_value(json!({
            "jobId": "btw-1", "folder": ".", "prompt": "q", "threadId": "t1",
            "permissionMode": "bypassPermissions", "side": true,
        }))
        .unwrap();
        let place = Place::Here(".".into());
        let (method, settings) = thread_request(&place.shown(), &run);
        assert_eq!(method, "thread/fork");
        assert_eq!(settings["sandbox"], "read-only");
        assert_eq!(settings["ephemeral"], true);
        assert_eq!(settings["excludeTurns"], true);
        let fresh: CodexRun = serde_json::from_value(json!({
            "jobId": "r1", "folder": ".", "prompt": "q", "permissionMode": "plan",
        }))
        .unwrap();
        let (method, settings) = thread_request(&place.shown(), &fresh);
        assert_eq!(method, "thread/start");
        assert_eq!(settings["sandbox"], "read-only");
        assert!(settings.get("threadId").is_none());
    }

    #[test]
    fn task_names_read_like_a_job() {
        assert_eq!(task_name("/root/fix_the-tests"), "Fix the tests");
        assert_eq!(task_name(""), "Helping out");
    }
}
