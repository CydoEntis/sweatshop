//! Runs the user's own `codex` program as the foreman for one order, through its app server,
//! which (unlike `codex exec`) reports every helper agent the foreman hires and what each does.

use std::collections::{HashMap, HashSet};
use std::process::Stdio;
use std::time::Duration;

use serde::Deserialize;
use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader, Lines};
use tokio::process::{ChildStdin, ChildStdout};

use crate::agents::events::{
    CrewOutcome, Effort, Finish, MAX_BLOCK_LINES, PermissionMode, Sink, WorkEvent, output_tail,
    send, shorten,
};
use crate::agents::images;
use crate::agents::programs;
use crate::projects::place::Place;
use crate::remote::far::{self, FarJob};
use crate::remote::{self, Machine};
use crate::validate;

const STDERR_TAIL_CHARS: usize = 600;
const INSTALL_HINT: &str =
    "Install Codex (npm install -g @openai/codex) and run `codex login` once in a terminal.";
/// How long a stopped foreman gets to wind down before its process is killed.
const STOP_GRACE: Duration = Duration::from_secs(4);

fn sandbox(mode: PermissionMode) -> &'static str {
    match mode {
        PermissionMode::AcceptEdits => "workspace-write",
        PermissionMode::Plan => "read-only",
        PermissionMode::BypassPermissions => "danger-full-access",
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CodexRun {
    job_id: String,
    folder: String,
    prompt: String,
    /// The foreman's Codex thread, after its first order.
    thread_id: Option<String>,
    model: Option<String>,
    effort: Option<Effort>,
    permission_mode: PermissionMode,
    /// Pictures to send with the order.
    #[serde(default)]
    images: Vec<String>,
    /// Another computer to run on, over ssh; None runs here.
    #[serde(default)]
    machine: Option<Machine>,
    /// Skills the order calls by name, as `skills/list` reported them.
    #[serde(default)]
    skills: Vec<SkillRef>,
    /// A side question (/btw): a throwaway, read-only fork of the thread.
    #[serde(default)]
    side: bool,
}

#[derive(Debug, Deserialize)]
pub struct SkillRef {
    name: String,
    path: String,
}

/// Longest skill path accepted from the window.
const MAX_SKILL_PATH: usize = 1024;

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
        &self.job_id
    }
}

/// Checks the order and runs it to the end; its events go to `sink` as they happen.
pub async fn execute(
    run: &CodexRun,
    sink: &dyn Sink,
    cancel: &mut tokio::sync::oneshot::Receiver<()>,
) -> Result<Finish, String> {
    validate::job_id(&run.job_id)?;
    validate::prompt(&run.prompt)?;
    if let Some(id) = &run.thread_id {
        validate::session_id(id)?;
    }
    if let Some(model) = &run.model {
        validate::model(model)?;
    }
    check_skills(&run.skills)?;
    let folder = Place::open(&run.folder, run.machine.clone())?;
    images::check(&run.images)?;
    drive(&folder, run, sink, cancel).await
}

/// The app server's input and output: its own pipes here, or files on another machine that
/// outlive the connection there.
enum Pipe {
    Here {
        stdin: ChildStdin,
        lines: Lines<BufReader<ChildStdout>>,
    },
    There(Box<FarJob>),
}

/// JSON-RPC over the app server's input and output, one message per line.
struct Rpc {
    pipe: Pipe,
    next_id: u64,
}

impl Rpc {
    fn here(child: &mut tokio::process::Child) -> Result<Self, String> {
        Ok(Rpc {
            pipe: Pipe::Here {
                stdin: child.stdin.take().ok_or("codex has no stdin")?,
                lines: BufReader::new(child.stdout.take().ok_or("codex has no stdout")?).lines(),
            },
            next_id: 1,
        })
    }

    async fn write(&mut self, message: Value) -> Result<(), String> {
        let line = message.to_string();
        match &mut self.pipe {
            Pipe::Here { stdin, .. } => stdin
                .write_all(format!("{line}\n").as_bytes())
                .await
                .map_err(|e| format!("couldn't talk to codex: {e}")),
            Pipe::There(job) => job.write_line(&line).await,
        }
    }

    async fn read(&mut self) -> Result<Value, String> {
        loop {
            let line = match &mut self.pipe {
                Pipe::Here { lines, .. } => lines
                    .next_line()
                    .await
                    .map_err(|e| format!("couldn't read codex's output: {e}"))?,
                Pipe::There(job) => job.next_line().await?,
            }
            .ok_or("codex stopped unexpectedly")?;
            // The app server speaks one JSON message per line; a blank line carries nothing.
            if let Ok(message) = serde_json::from_str::<Value>(&line) {
                return Ok(message);
            }
        }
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
    on_event: Option<&'a dyn Sink>,
}

impl Listener<'_> {
    /// Forwards a notification to the window, or returns the reply a server request needs.
    fn hear(&mut self, message: Value) -> Result<Option<Value>, String> {
        if message.get("id").is_some() && message.get("method").is_some() {
            return Ok(Some(decline(&message)));
        }
        if let Some(method) = message.get("method").and_then(Value::as_str) {
            let Some(on_event) = self.on_event else {
                return Ok(None);
            };
            for event in self.crew.handle(method, &message["params"]) {
                send(on_event, event)?;
            }
        }
        Ok(None)
    }
}

/// Sends a request and waits for its answer; everything else that arrives meanwhile goes
/// to the listener.
async fn call(
    rpc: &mut Rpc,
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

/// A model the user's Codex can run, with the reasoning efforts it takes.
#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CodexModel {
    id: String,
    name: String,
    is_default: bool,
    efforts: Vec<String>,
}

const MODELS_TIMEOUT: Duration = Duration::from_secs(20);

/// Asks the user's Codex which models their login can use.
#[tauri::command]
pub async fn codex_models() -> Result<Vec<CodexModel>, String> {
    let program =
        programs::find("codex").ok_or_else(|| programs::not_found("codex", INSTALL_HINT))?;
    let mut child = programs::command(&program)
        .arg("app-server")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| format!("couldn't start Codex ({}): {e}", program.display()))?;
    let mut rpc = Rpc::here(&mut child)?;
    let mut quiet = Listener {
        crew: Translator::default(),
        on_event: None,
    };
    let asked = tokio::time::timeout(MODELS_TIMEOUT, async {
        let client = json!({ "name": "sweatshop", "title": "Sweatshop", "version": env!("CARGO_PKG_VERSION") });
        call(&mut rpc, "initialize", json!({ "clientInfo": client, "capabilities": null }), &mut quiet).await?;
        rpc.write(json!({ "jsonrpc": "2.0", "method": "initialized" })).await?;
        call(&mut rpc, "model/list", json!({}), &mut quiet).await
    })
    .await
    .map_err(|_| "Codex took too long to list its models".to_owned())?;
    let _ = child.kill().await;
    Ok(parse_models(&asked?))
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
    let mut cmd = match &place {
        Place::Here(dir) => {
            let program = programs::find("codex")
                .ok_or_else(|| programs::not_found("codex", INSTALL_HINT))?;
            let mut cmd = programs::command(&program);
            cmd.current_dir(dir).arg("app-server");
            cmd
        }
        Place::There(machine, dir) => remote::agent(
            machine,
            dir,
            "codex-skills",
            "codex",
            &["app-server".to_owned()],
        )?,
    };
    let mut child = cmd
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| format!("couldn't start Codex: {e}"))?;
    let mut rpc = Rpc::here(&mut child)?;
    let mut quiet = Listener {
        crew: Translator::default(),
        on_event: None,
    };
    let asked = tokio::time::timeout(MODELS_TIMEOUT, async {
        let client = json!({ "name": "sweatshop", "title": "Sweatshop", "version": env!("CARGO_PKG_VERSION") });
        call(&mut rpc, "initialize", json!({ "clientInfo": client, "capabilities": null }), &mut quiet).await?;
        rpc.write(json!({ "jsonrpc": "2.0", "method": "initialized" })).await?;
        call(&mut rpc, "skills/list", json!({ "cwds": [place.shown()] }), &mut quiet).await
    })
    .await
    .map_err(|_| "Codex took too long to list its skills".to_owned());
    let _ = child.kill().await;
    if let Some(machine) = place.machine() {
        remote::stop_agent(machine, "codex-skills").await;
    }
    Ok(parse_skills(&asked??))
}

fn parse_skills(list: &Value) -> Vec<CodexSkill> {
    let mut out: Vec<CodexSkill> = Vec::new();
    let skills = list["data"]
        .as_array()
        .into_iter()
        .flatten()
        .flat_map(|entry| entry["skills"].as_array().into_iter().flatten());
    for s in skills {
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
    list["data"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|m| {
            let id = m["model"].as_str().or_else(|| m["id"].as_str())?;
            validate::model(id).ok()?;
            Some(CodexModel {
                id: id.to_owned(),
                name: m["displayName"].as_str().unwrap_or(id).to_owned(),
                is_default: m["isDefault"].as_bool() == Some(true),
                efforts: m["supportedReasoningEfforts"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(|e| e["reasoningEffort"].as_str().map(str::to_owned))
                    .collect(),
            })
        })
        .collect()
}

/// Where Codex reads each picture: the file here, or a copy sent to the other machine.
async fn picture_paths(folder: &Place, paths: &[String]) -> Result<Vec<String>, String> {
    let mut out = Vec::new();
    for picture in images::check(paths)? {
        out.push(match folder.machine() {
            None => picture.path.to_string_lossy().into_owned(),
            Some(machine) => remote::upload_picture(machine, &picture.path).await?,
        });
    }
    Ok(out)
}

async fn drive(
    folder: &Place,
    run: &CodexRun,
    on_event: &dyn Sink,
    cancel: &mut tokio::sync::oneshot::Receiver<()>,
) -> Result<Finish, String> {
    let pictures = picture_paths(folder, &run.images).await?;
    let (mut rpc, mut local) = match folder {
        Place::Here(dir) => {
            let program = programs::find("codex")
                .ok_or_else(|| programs::not_found("codex", INSTALL_HINT))?;
            let mut child = programs::command(&program)
                .current_dir(dir)
                .arg("app-server")
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .kill_on_drop(true)
                .spawn()
                .map_err(|e| format!("couldn't start Codex ({}): {e}", program.display()))?;
            let mut stderr = child.stderr.take().ok_or("codex has no stderr")?;
            let stderr_task = tokio::spawn(async move {
                let mut buf = String::new();
                // Only the tail is shown; a read error leaves whatever was read so far.
                let _ = stderr.read_to_string(&mut buf).await;
                buf
            });
            (Rpc::here(&mut child)?, Some((child, stderr_task)))
        }
        Place::There(machine, dir) => {
            let job = far::start(
                machine,
                dir,
                &run.job_id,
                "codex",
                &["app-server".to_owned()],
                far::Input::Lines,
            )
            .await?;
            (
                Rpc {
                    pipe: Pipe::There(Box::new(job)),
                    next_id: 1,
                },
                None,
            )
        }
    };

    let mut listener = Listener {
        crew: Translator::default(),
        on_event: Some(on_event),
    };

    let outcome = async {
        let client = json!({ "name": "sweatshop", "title": "Sweatshop", "version": env!("CARGO_PKG_VERSION") });
        call(&mut rpc, "initialize", json!({ "clientInfo": client, "capabilities": null }), &mut listener).await?;
        rpc.write(json!({ "jsonrpc": "2.0", "method": "initialized" })).await?;

        let mut settings = json!({
            "cwd": folder.shown(),
            "approvalPolicy": "never",
            "sandbox": if run.side { "read-only" } else { sandbox(run.permission_mode) },
        });
        if run.side {
            settings["ephemeral"] = json!(true);
        }
        if let Some(model) = &run.model {
            settings["model"] = json!(model);
        }
        let started = match &run.thread_id {
            Some(id) => {
                settings["threadId"] = json!(id);
                // A side question works on a copy, so the foreman's thread never sees it.
                let method = if run.side {
                    // Codex refuses an ephemeral fork that would send back the whole history.
                    settings["excludeTurns"] = json!(true);
                    "thread/fork"
                } else {
                    "thread/resume"
                };
                call(&mut rpc, method, settings, &mut listener).await?
            }
            None => call(&mut rpc, "thread/start", settings, &mut listener).await?,
        };
        let thread = started["thread"]["id"].as_str().ok_or("codex didn't say which thread it opened")?.to_owned();
        send(on_event, WorkEvent::Session { id: thread.clone() })?;
        listener.crew.main = Some(thread.clone());

        let mut input: Vec<Value> = run
            .skills
            .iter()
            .map(|s| json!({ "type": "skill", "name": s.name, "path": s.path }))
            .collect();
        input.push(json!({ "type": "text", "text": run.prompt, "text_elements": [] }));
        for path in &pictures {
            input.push(json!({ "type": "localImage", "path": path }));
        }
        let mut order = json!({ "threadId": thread, "input": input });
        if let Some(effort) = run.effort {
            order["effort"] = json!(effort.flag());
        }
        let turn = call(&mut rpc, "turn/start", order, &mut listener).await?;
        let turn_id = turn["turn"]["id"].as_str().unwrap_or_default().to_owned();

        loop {
            if let Some(ended) = listener.crew.ended.take() {
                return ended.map(|()| Finish::Done);
            }
            tokio::select! {
                _ = &mut *cancel => {
                    let (_, stop) = rpc.request_message("turn/interrupt", json!({ "threadId": thread, "turnId": turn_id }));
                    rpc.write(stop).await?;
                    // Give the crew a moment to put their tools down, then stop the server either way.
                    let _ = tokio::time::timeout(STOP_GRACE, async {
                        while let Ok(message) = rpc.read().await {
                            if listener.hear(message).is_err() || listener.crew.ended.is_some() {
                                break;
                            }
                        }
                    })
                    .await;
                    return Ok(Finish::Cancelled);
                }
                message = rpc.read() => {
                    if let Some(reply) = listener.hear(message?)? {
                        rpc.write(reply).await?;
                    }
                }
            }
        }
    }
    .await;

    // The app server keeps running after a turn; this run is over, so it goes.
    let stderr_text = match (&mut local, &mut rpc.pipe) {
        (Some((child, _)), _) => {
            let _ = child.kill().await;
            match local.take() {
                Some((_, task)) => task.await.unwrap_or_default(),
                None => String::new(),
            }
        }
        (None, Pipe::There(job)) => {
            let tail = match &outcome {
                Err(_) => job.ended().await.map(|e| e.stderr).unwrap_or_default(),
                Ok(_) => String::new(),
            };
            job.stop().await;
            tail
        }
        (None, Pipe::Here { .. }) => String::new(),
    };
    outcome.map_err(|e| {
        let tail = programs::tail(stderr_text.trim(), STDERR_TAIL_CHARS);
        if tail.is_empty() {
            e
        } else {
            format!("{e}\n{tail}")
        }
    })
}

/// Turns the app server's notifications into window events: the foreman's words and work,
/// and each helper it hires, what they do and how they finish.
#[derive(Default)]
pub struct Translator {
    main: Option<String>,
    crew: HashSet<String>,
    finished: HashSet<String>,
    last_words: HashMap<String, String>,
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

/// What a command, an edit or a tool call amounts to, as a work log line.
fn describe(item: &Value) -> Option<String> {
    match item["type"].as_str()? {
        "commandExecution" => Some(format!(
            "Command · {}",
            shorten(unwrap_shell(item["command"].as_str().unwrap_or_default()))
        )),
        "fileChange" => {
            let paths: Vec<&str> = item["changes"]
                .as_array()?
                .iter()
                .filter_map(|c| c["path"].as_str())
                .collect();
            Some(format!("Edit · {}", shorten(&paths.join(", "))))
        }
        "mcpToolCall" => Some(format!(
            "{} · {}",
            item["tool"].as_str().unwrap_or("tool"),
            item["server"].as_str().unwrap_or("")
        )),
        "webSearch" => Some(format!(
            "Search · {}",
            shorten(item["query"].as_str().unwrap_or_default())
        )),
        _ => None,
    }
}

/// A helper's tool call as a step in its session: what it is, what it touches, and an edit's change.
fn crew_step(item: &Value) -> Option<(&'static str, String, Vec<String>)> {
    match item["type"].as_str()? {
        "commandExecution" => {
            let command = shorten(unwrap_shell(item["command"].as_str().unwrap_or_default()));
            // Codex reads its own commands; a lone `cat` or `rg` shows as what it is.
            let actions = item["commandActions"].as_array();
            let only = actions.filter(|a| a.len() == 1).and_then(|a| a.first());
            Some(match only.and_then(|a| a["type"].as_str()) {
                Some("read") => (
                    "Read",
                    only?["path"].as_str().unwrap_or_default().to_owned(),
                    Vec::new(),
                ),
                Some("search") => (
                    "Search",
                    only?["query"].as_str().map(shorten).unwrap_or(command),
                    Vec::new(),
                ),
                _ => ("Run", command, Vec::new()),
            })
        }
        "fileChange" => {
            let changes = item["changes"].as_array()?;
            let paths: Vec<&str> = changes.iter().filter_map(|c| c["path"].as_str()).collect();
            let diff = changes
                .iter()
                .filter_map(|c| c["diff"].as_str())
                .flat_map(str::lines)
                .filter(|l| !l.starts_with("+++") && !l.starts_with("---"))
                .filter_map(|l| {
                    let (sign, rest) = l.split_at_checked(1)?;
                    matches!(sign, "+" | "-")
                        .then(|| format!("{sign} {}", rest.chars().take(200).collect::<String>()))
                })
                .take(MAX_BLOCK_LINES)
                .collect();
            Some(("Edit", shorten(&paths.join(", ")), diff))
        }
        "mcpToolCall" => Some((
            "Tool",
            format!(
                "{} · {}",
                item["tool"].as_str().unwrap_or("tool"),
                item["server"].as_str().unwrap_or("")
            ),
            Vec::new(),
        )),
        "webSearch" => Some((
            "Search",
            shorten(item["query"].as_str().unwrap_or_default()),
            Vec::new(),
        )),
        _ => None,
    }
}

impl Translator {
    fn crew_done(&mut self, id: &str, outcome: CrewOutcome) -> Option<WorkEvent> {
        if !self.crew.contains(id) || !self.finished.insert(id.to_owned()) {
            return None;
        }
        Some(WorkEvent::CrewDone {
            id: id.to_owned(),
            outcome,
            summary: self.last_words.remove(id),
        })
    }

    pub fn handle(&mut self, method: &str, params: &Value) -> Vec<WorkEvent> {
        let thread = params["threadId"].as_str().unwrap_or_default();
        let is_main = self.main.as_deref() == Some(thread);
        let is_crew = self.crew.contains(thread);
        let item = &params["item"];
        let mut events = Vec::new();
        match method {
            "item/agentMessage/delta" if is_main => {
                if let Some(delta) = params["delta"].as_str() {
                    events.push(WorkEvent::Text {
                        text: delta.to_owned(),
                    });
                }
            }
            "item/started" | "item/completed" if is_main && item["type"] == "subAgentActivity" => {
                let id = item["agentThreadId"].as_str().unwrap_or_default();
                match item["kind"].as_str() {
                    Some("started") if !id.is_empty() && self.crew.insert(id.to_owned()) => {
                        events.push(WorkEvent::Hire {
                            id: id.to_owned(),
                            task: task_name(item["agentPath"].as_str().unwrap_or_default()),
                        });
                    }
                    Some("completed") => events.extend(self.crew_done(id, CrewOutcome::Done)),
                    Some("interrupted") => events.extend(self.crew_done(id, CrewOutcome::Stopped)),
                    _ => {}
                }
            }
            "item/started" if is_main => {
                if item["type"] == "agentMessage" {
                    events.push(WorkEvent::Paragraph);
                } else if let Some(detail) = describe(item) {
                    let name = detail.split(" · ").next().unwrap_or("Tool").to_owned();
                    events.push(WorkEvent::Tool { name, detail });
                }
            }
            "item/started" if is_crew => {
                if let Some((verb, target, diff)) = crew_step(item) {
                    events.push(WorkEvent::CrewStep {
                        id: thread.to_owned(),
                        call_id: item["id"].as_str().unwrap_or_default().to_owned(),
                        verb: verb.to_owned(),
                        target,
                        diff,
                    });
                }
            }
            "item/completed" if is_crew && item["type"] == "agentMessage" => {
                if let Some(text) = item["text"].as_str().filter(|t| !t.trim().is_empty()) {
                    events.push(WorkEvent::CrewThought {
                        id: thread.to_owned(),
                        text: text.trim().to_owned(),
                    });
                    self.last_words.insert(thread.to_owned(), text.to_owned());
                }
            }
            "item/completed" if is_crew && crew_step(item).is_some() => {
                let failed = matches!(item["status"].as_str(), Some("failed" | "declined"))
                    || item["exitCode"].as_i64().is_some_and(|code| code != 0);
                events.push(WorkEvent::CrewStepDone {
                    id: thread.to_owned(),
                    call_id: item["id"].as_str().unwrap_or_default().to_owned(),
                    output: item["aggregatedOutput"].as_str().and_then(output_tail),
                    failed,
                });
            }
            "turn/completed" if is_crew => {
                let outcome = match params["turn"]["status"].as_str() {
                    Some("failed") => CrewOutcome::Failed,
                    Some("interrupted") => CrewOutcome::Stopped,
                    _ => CrewOutcome::Done,
                };
                events.extend(self.crew_done(thread, outcome));
            }
            "turn/completed" if is_main => {
                let turn = &params["turn"];
                self.ended = Some(match turn["status"].as_str() {
                    Some("failed") => Err(turn["error"]["message"]
                        .as_str()
                        .unwrap_or("Codex couldn't finish the order")
                        .to_owned()),
                    _ => Ok(()),
                });
                // Anyone still on the clock when the foreman finishes has been sent home.
                let open: Vec<String> = self.crew.difference(&self.finished).cloned().collect();
                for id in open {
                    events.extend(self.crew_done(&id, CrewOutcome::Stopped));
                }
            }
            "thread/tokenUsage/updated" if is_crew => {
                if let Some(tokens) = params["tokenUsage"]["total"]["totalTokens"].as_u64() {
                    events.push(WorkEvent::CrewTokens {
                        id: thread.to_owned(),
                        tokens,
                    });
                }
            }
            "thread/tokenUsage/updated" if is_main => {
                if let Some(tokens) = params["tokenUsage"]["last"]["totalTokens"].as_u64() {
                    events.push(WorkEvent::Usage {
                        tokens,
                        cost_usd: None,
                    });
                }
            }
            "error" if is_main && params["willRetry"] != true => {
                let message = params["error"]["message"]
                    .as_str()
                    .unwrap_or("Codex reported an error");
                events.push(WorkEvent::Error {
                    message: message.to_owned(),
                });
            }
            _ => {}
        }
        events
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
                summary: Some("It says hello".into())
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
                summary: None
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
    fn task_names_read_like_a_job() {
        assert_eq!(task_name("/root/fix_the-tests"), "Fix the tests");
        assert_eq!(task_name(""), "Helping out");
    }
}
