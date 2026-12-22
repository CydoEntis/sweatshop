//! The background service. It runs every order, so closing the window, the window crashing or
//! an update restarting it never stops a foreman mid-shift. The window talks to it over a
//! loopback connection that needs the token in a file only this user can read.
//!
//! Each job keeps a record of its events, in memory and on disk, so a window that opens later
//! replays what it missed and then follows along. The service quits by itself once nothing is
//! running and no window has been open for a while.
//!
//! The protocol is one JSON object per line. A connection says `hello` with the token first,
//! then makes one request: `run` (start a job and follow it), `watch` (follow a job from an
//! event number), `stop`, `attach` (stay connected while a window is open), `factory` (a
//! change to the factory floor) or `quit`.
//!
//! The service also works the factory floor (see `crate::factory`), whose stations are jobs
//! like any other.

pub mod client;
mod floor;
pub mod jobs;
mod log;

pub use log::note;

use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::{BufRead, BufReader as StdBufReader, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::watch;

use crate::agents::claude::{self, ClaudeRun};
use crate::agents::codex::{self, CodexRun};
use crate::agents::events::{Finish, Sink, WorkEvent, finish};
use crate::agents::run::{Control, Say};
use crate::agents::sandbox::Mode;
use crate::factory::forge::Gh;
use crate::factory::job::Stage;
use crate::factory::runner::{Decision, Factory};
use crate::factory::settings;
use crate::factory::tickets::Picked;
use crate::projects::place::make_folder;
use crate::service::jobs::Jobs;
use crate::validate;

/// Bumped only when a window and a service of different versions can't understand each other;
/// each protocol has its own service file, so an old service finishes its jobs undisturbed.
pub const PROTOCOL: u32 = 1;
/// With nothing running and no window open for this long, the service quits.
const IDLE_EXIT: Duration = Duration::from_secs(10 * 60);
const IDLE_CHECK: Duration = Duration::from_secs(30);
/// Records of finished jobs older than this are deleted when the service starts.
const KEEP_RECORDS: Duration = Duration::from_secs(3 * 24 * 60 * 60);
const TOKEN_BYTES: usize = 32;
/// A request line longer than this is refused: orders are capped well below it.
const MAX_REQUEST: usize = 8 * 1024 * 1024;
/// How long to wait before taking connections again after one failed to arrive.
const ACCEPT_RETRY: Duration = Duration::from_millis(200);
/// The line that closes a finished job's record on disk.
const END_MARK: &str = "{\"end\"";

/// What a window needs to reach the service, in a file only this user can read.
#[derive(Debug, Serialize, Deserialize)]
pub struct Info {
    pub port: u16,
    pub token: String,
    pub pid: u32,
    /// The program the service runs from, and when it was built, so a window from a newer build
    /// can tell the service is out of date.
    pub build: String,
}

pub fn info_path(dir: &Path) -> PathBuf {
    dir.join(format!("service-v{PROTOCOL}.json"))
}

fn records_dir(dir: &Path) -> PathBuf {
    dir.join("jobs")
}

fn record_path(dir: &Path, job_id: &str) -> PathBuf {
    records_dir(dir).join(format!("{job_id}.jsonl"))
}

/// A panic while holding a lock leaves plain data behind; it is still safe to use.
fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn since_epoch() -> Duration {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
}

/// The build this process belongs to. A service started from a copy of the program (see
/// client::program) is told the original's, so the windows still recognise it.
static BUILD: OnceLock<String> = OnceLock::new();

/// Which program and build this is: the path of the program file and when it last changed.
pub fn build_id() -> String {
    BUILD.get_or_init(own_build_id).clone()
}

fn own_build_id() -> String {
    let exe = std::env::current_exe().ok();
    let changed = exe
        .as_ref()
        .and_then(|p| fs::metadata(p).ok())
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!(
        "{}@{changed}",
        exe.map(|p| p.display().to_string()).unwrap_or_default()
    )
}

#[derive(Debug, Deserialize)]
#[serde(tag = "op", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Request {
    Hello {
        token: String,
    },
    Run {
        provider: Provider,
        run: Value,
    },
    Watch {
        job_id: String,
        from: usize,
    },
    Stop {
        job_id: String,
    },
    /// Fires one helper of a running job; `helper_id` is the id its events carry.
    Fire {
        job_id: String,
        helper_id: String,
    },
    /// Says something to a running job's foreman without waiting for its turn to end.
    Say {
        job_id: String,
        text: String,
        #[serde(default)]
        images: Vec<String>,
    },
    Attach,
    Factory {
        act: FactoryAct,
    },
    Quit,
}

/// A change to the factory floor from the window.
#[derive(Debug, Deserialize)]
#[serde(tag = "do", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum FactoryAct {
    /// Tickets for a repo: ids and links, or with `pasted` one ticket's text.
    HandIn {
        repo: String,
        text: String,
        #[serde(default)]
        pasted: bool,
        /// A ticket picked from the list, already read; `text` is then unused.
        #[serde(default)]
        ticket: Option<Picked>,
    },
    GoOn {
        job: String,
        to: Stage,
        note: Option<String>,
    },
    Paste {
        job: String,
        text: String,
    },
    Retry {
        job: String,
    },
    Pause {
        paused: bool,
    },
    /// Tokens the floor may spend in a day, or none for no limit.
    Budget {
        tokens: Option<u64>,
    },
    /// How the stations' agents are fenced in.
    Sandbox {
        mode: Mode,
    },
    /// Look for work now, after the window changed a repo's settings.
    Wake,
    /// The jobs being worked right now.
    Active,
}

type FloorFactory = Factory<floor::Floor, Gh>;

#[derive(Debug, Clone, Copy, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Provider {
    Claude,
    Codex,
}

/// One job's record: its events as JSON lines, and whether it is still going.
struct Record {
    lines: Vec<String>,
    running: bool,
    /// The service that ran it stopped before it finished.
    lost: bool,
    file: Option<File>,
}

/// What a watcher reads from a record: events from a point on, and how the job stands.
struct Progress {
    lines: Vec<String>,
    ended: bool,
    lost: bool,
}

struct Shared {
    dir: PathBuf,
    records: Mutex<HashMap<String, Record>>,
    cancels: Jobs,
    /// Bumped on every new event or finished job; watchers wake and look.
    changed: watch::Sender<u64>,
    clients: AtomicUsize,
    last_busy: Mutex<Instant>,
    floor: OnceLock<Arc<FloorFactory>>,
}

impl Shared {
    fn new(dir: PathBuf) -> Self {
        Shared {
            dir,
            records: Mutex::new(HashMap::new()),
            cancels: Jobs::default(),
            changed: watch::channel(0).0,
            clients: AtomicUsize::new(0),
            last_busy: Mutex::new(Instant::now()),
            floor: OnceLock::new(),
        }
    }

    fn records(&self) -> MutexGuard<'_, HashMap<String, Record>> {
        lock(&self.records)
    }

    fn bump(&self) {
        self.changed.send_modify(|n| *n = n.wrapping_add(1));
    }

    fn touch(&self) {
        *lock(&self.last_busy) = Instant::now();
    }

    fn busy(&self) -> bool {
        self.cancels.running() > 0
            || self.clients.load(Ordering::SeqCst) > 0
            || self
                .floor
                .get()
                .is_some_and(|f| f.busy.load(Ordering::SeqCst) > 0 || f.has_work())
    }

    fn idle_for(&self) -> Duration {
        lock(&self.last_busy).elapsed()
    }

    /// Writes a line to the service's own log, for when something goes wrong with no window
    /// to tell.
    fn note(&self, message: &str) {
        note(&self.dir, message);
    }

    fn append(&self, job_id: &str, line: String) {
        let failed = {
            let mut records = self.records();
            let Some(record) = records.get_mut(job_id) else {
                return;
            };
            let failed = record
                .file
                .as_mut()
                .and_then(|file| writeln!(file, "{line}").err());
            if failed.is_some() {
                record.file = None;
            }
            record.lines.push(line);
            failed
        };
        if let Some(e) = failed {
            // The window still gets every event live; only a later replay would miss some.
            self.note(&format!("couldn't save job {job_id}'s progress: {e}"));
        }
        self.bump();
    }

    /// Starts a fresh record for a job; a job id may run again once its last run finished.
    fn begin(&self, job_id: &str) -> Result<(), String> {
        let mut records = self.records();
        if records.get(job_id).is_some_and(|r| r.running) {
            return Err(format!("job {job_id} is already running"));
        }
        let file = File::create(record_path(&self.dir, job_id))
            .map_err(|e| self.note(&format!("couldn't keep a record of job {job_id}: {e}")))
            .ok();
        records.insert(
            job_id.to_owned(),
            Record {
                lines: Vec::new(),
                running: true,
                lost: false,
                file,
            },
        );
        Ok(())
    }

    fn end(&self, job_id: &str) {
        if let Some(record) = self.records().get_mut(job_id) {
            record.running = false;
            if let Some(mut file) = record.file.take() {
                // The end mark tells a later service the job finished rather than was cut off.
                let _ = writeln!(file, "{}", json!({ "end": true }));
            }
        }
        self.touch();
        self.bump();
    }

    /// Loads the record of a job an earlier service ran, if it left one.
    fn load(&self, job_id: &str) -> bool {
        if self.records().contains_key(job_id) {
            return true;
        }
        let Ok(file) = File::open(record_path(&self.dir, job_id)) else {
            return false;
        };
        let (lines, ended) = read_record(file);
        self.records().entry(job_id.to_owned()).or_insert(Record {
            lines,
            running: false,
            lost: !ended,
            file: None,
        });
        true
    }

    fn read(&self, job_id: &str, from: usize) -> Option<Progress> {
        let records = self.records();
        let record = records.get(job_id)?;
        Some(Progress {
            lines: record.lines.get(from..).unwrap_or_default().to_vec(),
            ended: !record.running,
            lost: record.lost,
        })
    }
}

/// A record file's events, and whether it carries the end mark.
fn read_record(file: File) -> (Vec<String>, bool) {
    let mut lines = Vec::new();
    for line in StdBufReader::new(file).lines() {
        let Ok(line) = line else { break };
        if line.starts_with(END_MARK) {
            return (lines, true);
        }
        lines.push(line);
    }
    (lines, false)
}

/// The events of one running job, into its record.
struct RecordSink {
    shared: Arc<Shared>,
    job_id: String,
}

impl Sink for RecordSink {
    fn emit(&self, event: WorkEvent) -> Result<(), String> {
        let at = since_epoch().as_millis() as u64;
        let line = serde_json::to_string(&json!({ "at": at, "event": event }))
            .map_err(|e| format!("couldn't record an event: {e}"))?;
        self.shared.append(&self.job_id, line);
        Ok(())
    }
}

fn random_token() -> Result<String, String> {
    let mut bytes = [0u8; TOKEN_BYTES];
    getrandom::fill(&mut bytes).map_err(|e| format!("couldn't make a token: {e}"))?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

/// Compares in time that doesn't depend on where the first difference is.
fn same(a: &str, b: &str) -> bool {
    a.len() == b.len()
        && a.bytes()
            .zip(b.bytes())
            .fold(0, |acc, (x, y)| acc | (x ^ y))
            == 0
}

fn write_failed(at: &Path) -> impl Fn(std::io::Error) -> String + '_ {
    move |e| format!("couldn't write {}: {e}", at.display())
}

/// Writes the service file readable by this user only, replacing any earlier one in one step.
fn write_info(dir: &Path, info: &Info) -> Result<(), String> {
    let path = info_path(dir);
    let temp = path.with_extension("json.new");
    let text = serde_json::to_string(info).map_err(|e| e.to_string())?;
    let mut options = OpenOptions::new();
    options.create(true).write(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    // On Windows the file sits in the user's own app data folder, which only they can read.
    let mut file = options.open(&temp).map_err(write_failed(&temp))?;
    file.write_all(text.as_bytes())
        .map_err(write_failed(&temp))?;
    drop(file);
    fs::rename(&temp, &path).map_err(write_failed(&path))
}

/// Deletes the service file on the way out, unless a newer service has already replaced it.
fn remove_info(dir: &Path) {
    let path = info_path(dir);
    let ours = fs::read_to_string(&path)
        .ok()
        .and_then(|t| serde_json::from_str::<Info>(&t).ok())
        .is_some_and(|i| i.pid == std::process::id());
    if ours {
        let _ = fs::remove_file(path);
    }
}

fn clear_old_records(dir: &Path) {
    let Ok(entries) = fs::read_dir(records_dir(dir)) else {
        return;
    };
    for entry in entries.flatten() {
        let old = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.elapsed().ok())
            .is_some_and(|age| age > KEEP_RECORDS);
        if old {
            let _ = fs::remove_file(entry.path());
        }
    }
}

/// Runs the service until it has been idle long enough. Called with `--service <data dir>`, and
/// `--build <id>` when it runs from a copy of the program.
pub fn main(dir: PathBuf, build: Option<String>) -> Result<(), String> {
    if let Some(build) = build {
        // Set once, before anything reads it.
        let _ = BUILD.set(build);
    }
    make_folder(&records_dir(&dir))?;
    log::note_panics(dir.clone());
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .map_err(|e| format!("couldn't start the service: {e}"))?;
    let outcome = runtime.block_on(serve(dir.clone()));
    if let Err(e) = &outcome {
        note(&dir, e);
    }
    remove_info(&dir);
    outcome
}

/// Opens the service's connection and writes the file that tells windows how to reach it.
async fn announce(dir: &Path) -> Result<(TcpListener, String), String> {
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .await
        .map_err(|e| format!("couldn't open the service's connection: {e}"))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let token = random_token()?;
    let info = Info {
        port,
        token: token.clone(),
        pid: std::process::id(),
        build: build_id(),
    };
    write_info(dir, &info)?;
    note(dir, &format!("started on port {port}"));
    Ok((listener, token))
}

async fn serve(dir: PathBuf) -> Result<(), String> {
    // Another service already answering means this one isn't needed.
    if client::reach(&dir).await.is_ok() {
        return Ok(());
    }
    clear_old_records(&dir);
    log::note_previous_service(&dir);
    let (listener, token) = announce(&dir).await?;
    let shared = Arc::new(Shared::new(dir.clone()));
    let factory = Factory::new(
        dir.clone(),
        floor::Floor {
            shared: shared.clone(),
        },
        Gh,
    );
    let _ = shared.floor.set(factory.clone());
    tokio::spawn(factory.run());
    let (quit_tx, mut quit_rx) = watch::channel(false);
    let quit = Arc::new(quit_tx);
    tokio::select! {
        () = idle(&shared) => note(&dir, "quitting: nothing to do"),
        signal = terminated() => note(&dir, &format!("quitting: the system sent {signal}")),
        _ = quit_rx.wait_for(|q| *q) => note(&dir, "quitting: asked to"),
        () = take_connections(&listener, &shared, &token, &quit) => {}
    }
    Ok(())
}

/// Returns the name of the signal once the system asks the service to end.
#[cfg(unix)]
async fn terminated() -> &'static str {
    use tokio::signal::unix::{SignalKind, signal};
    let (Ok(mut term), Ok(mut hup)) = (
        signal(SignalKind::terminate()),
        signal(SignalKind::hangup()),
    ) else {
        return std::future::pending().await;
    };
    tokio::select! {
        _ = term.recv() => "SIGTERM",
        _ = hup.recv() => "SIGHUP",
    }
}

#[cfg(not(unix))]
async fn terminated() -> &'static str {
    std::future::pending().await
}

/// Returns once nothing has run and no window has been open for long enough.
async fn idle(shared: &Shared) {
    loop {
        tokio::time::sleep(IDLE_CHECK).await;
        if shared.busy() {
            shared.touch();
        } else if shared.idle_for() >= IDLE_EXIT {
            return;
        }
    }
}

async fn take_connections(
    listener: &TcpListener,
    shared: &Arc<Shared>,
    token: &str,
    quit: &Arc<watch::Sender<bool>>,
) {
    loop {
        let stream = match listener.accept().await {
            Ok((stream, _)) => stream,
            Err(e) => {
                // Usually out of file handles for a moment; try again shortly.
                note(&shared.dir, &format!("couldn't take a connection: {e}"));
                tokio::time::sleep(ACCEPT_RETRY).await;
                continue;
            }
        };
        let shared = shared.clone();
        let token = token.to_owned();
        let quit = quit.clone();
        tokio::spawn(async move {
            shared.clients.fetch_add(1, Ordering::SeqCst);
            // A client that hangs up mid-request is normal; there's no one left to tell.
            let _ = handle(stream, &shared, &token, &quit).await;
            shared.clients.fetch_sub(1, Ordering::SeqCst);
            shared.touch();
        });
    }
}

async fn write_text(writer: &mut (impl AsyncWriteExt + Unpin), text: &str) -> Result<(), String> {
    writer
        .write_all(format!("{text}\n").as_bytes())
        .await
        .map_err(|e| e.to_string())
}

async fn write_line(
    writer: &mut (impl AsyncWriteExt + Unpin),
    value: &Value,
) -> Result<(), String> {
    write_text(writer, &value.to_string()).await
}

async fn handle(
    stream: TcpStream,
    shared: &Arc<Shared>,
    token: &str,
    quit: &watch::Sender<bool>,
) -> Result<(), String> {
    let (read, mut write) = stream.into_split();
    let mut lines = BufReader::new(read.take(MAX_REQUEST as u64)).lines();
    let mut next = async || -> Result<Request, String> {
        let line = lines
            .next_line()
            .await
            .map_err(|e| e.to_string())?
            .ok_or("the window hung up")?;
        serde_json::from_str(&line).map_err(|e| format!("bad request: {e}"))
    };

    match next().await? {
        Request::Hello { token: given } if same(&given, token) => {
            write_line(&mut write, &json!({ "ok": true, "build": build_id() })).await?;
        }
        _ => return write_line(&mut write, &json!({ "error": "wrong token" })).await,
    }

    match next().await? {
        Request::Hello { .. } => {
            write_line(&mut write, &json!({ "error": "already said hello" })).await
        }
        Request::Run { provider, run } => match start(shared, provider, run) {
            Ok(job_id) => follow(shared, &job_id, 0, &mut write).await,
            Err(error) => write_line(&mut write, &json!({ "error": error })).await,
        },
        Request::Watch { job_id, from } => {
            validate::job_id(&job_id)?;
            if !shared.load(&job_id) {
                return write_line(&mut write, &json!({ "unknown": true })).await;
            }
            follow(shared, &job_id, from, &mut write).await
        }
        Request::Stop { job_id } => {
            validate::job_id(&job_id)?;
            let stopped = shared.cancels.stop(&job_id);
            write_line(&mut write, &json!({ "ok": stopped })).await
        }
        Request::Fire { job_id, helper_id } => {
            validate::job_id(&job_id)?;
            let sent = helper_id.len() <= 200 && shared.cancels.fire(&job_id, &helper_id);
            write_line(&mut write, &json!({ "ok": sent })).await
        }
        Request::Say {
            job_id,
            text,
            images,
        } => {
            validate::job_id(&job_id)?;
            let sent = shared.cancels.say(&job_id, Say { text, images });
            write_line(&mut write, &json!({ "ok": sent })).await
        }
        Request::Attach => {
            write_line(&mut write, &json!({ "ok": true })).await?;
            // Stays open while the window does; the line it never sends ends with the window.
            let _ = next().await;
            Ok(())
        }
        Request::Factory { act } => {
            let answer = match shared.floor.get() {
                Some(floor) => factory_act(&shared.dir, floor, act).await,
                None => Err("the factory isn't running".into()),
            };
            let reply = answer.unwrap_or_else(|error| json!({ "error": error }));
            write_line(&mut write, &reply).await
        }
        Request::Quit => {
            let running = shared.cancels.running();
            if running > 0 {
                let error = still_running(running);
                return write_line(&mut write, &json!({ "error": error })).await;
            }
            write_line(&mut write, &json!({ "ok": true })).await?;
            quit.send_replace(true);
            Ok(())
        }
    }
}

async fn factory_act(dir: &Path, floor: &FloorFactory, act: FactoryAct) -> Result<Value, String> {
    let decide = |job: &str, decision| floor.decide(&settings::floor_job(dir, job)?, decision);
    match act {
        FactoryAct::HandIn {
            repo,
            text,
            pasted,
            ticket,
        } => {
            if !settings::repos(dir)?.iter().any(|r| r.path == repo) {
                return Err(format!("{repo} has no factory"));
            }
            let made = match ticket {
                Some(picked) => vec![floor.hand_in_picked(Path::new(&repo), &picked)],
                None => floor.hand_in(Path::new(&repo), &text, pasted).await,
            };
            let jobs: Vec<Value> = made
                .into_iter()
                .map(|made| match made {
                    Ok(job) => json!({ "job": job }),
                    Err(error) => json!({ "error": error }),
                })
                .collect();
            return Ok(json!({ "jobs": jobs }));
        }
        FactoryAct::GoOn { job, to, note } => decide(&job, Decision::GoOn { to, note })?,
        FactoryAct::Paste { job, text } => decide(&job, Decision::Paste(text))?,
        FactoryAct::Retry { job } => decide(&job, Decision::Retry)?,
        FactoryAct::Pause { paused } => floor.set_paused(paused)?,
        FactoryAct::Budget { tokens } => floor.set_budget(tokens)?,
        FactoryAct::Sandbox { mode } => floor.set_sandbox(mode)?,
        FactoryAct::Wake => floor.wake(),
        FactoryAct::Active => return Ok(json!({ "active": floor.active() })),
    }
    Ok(json!({ "ok": true }))
}

fn still_running(count: usize) -> String {
    let what = if count == 1 { "order is" } else { "orders are" };
    format!("{count} {what} still running")
}

/// An order as the window sent it, for the provider it names.
enum Order {
    Claude(ClaudeRun),
    Codex(CodexRun),
}

impl Order {
    fn parse(provider: Provider, run: Value) -> Result<Self, String> {
        let bad = |e: serde_json::Error| format!("bad order: {e}");
        Ok(match provider {
            Provider::Claude => Order::Claude(serde_json::from_value(run).map_err(bad)?),
            Provider::Codex => Order::Codex(serde_json::from_value(run).map_err(bad)?),
        })
    }

    fn job_id(&self) -> &str {
        match self {
            Order::Claude(r) => r.job_id(),
            Order::Codex(r) => r.job_id(),
        }
    }

    async fn execute(&self, sink: &dyn Sink, control: &mut Control) -> Result<Finish, String> {
        match self {
            Order::Claude(r) => claude::execute(r, sink, control).await,
            Order::Codex(r) => codex::execute(r, sink, control).await,
        }
    }
}

/// Starts a job in the background; it carries on whether or not anyone is watching.
fn start(shared: &Arc<Shared>, provider: Provider, run: Value) -> Result<String, String> {
    let order = Order::parse(provider, run)?;
    let job_id = order.job_id().to_owned();
    validate::job_id(&job_id)?;
    let mut control = shared.cancels.register(&job_id)?;
    if let Err(e) = shared.begin(&job_id) {
        shared.cancels.finish(&job_id);
        return Err(e);
    }
    let sink = RecordSink {
        shared: shared.clone(),
        job_id: job_id.clone(),
    };
    shared.note(&format!("job {job_id} started"));
    tokio::spawn(async move {
        let outcome = order.execute(&sink, &mut control).await;
        sink.shared.note(&ending(&sink.job_id, &outcome));
        sink.shared.cancels.finish(&sink.job_id);
        // Recording into memory can't fail; the window reads the outcome from the events.
        let _ = finish(&sink, outcome);
        sink.shared.end(&sink.job_id);
    });
    Ok(job_id)
}

/// The log line for how a job ended.
fn ending(job_id: &str, outcome: &Result<Finish, String>) -> String {
    match outcome {
        Ok(Finish::Done) => format!("job {job_id} finished"),
        Ok(Finish::Cancelled) => format!("job {job_id} cancelled by the boss"),
        Err(reason) => format!("job {job_id} failed: {reason}"),
    }
}

/// Sends a job's events from `from` on, then follows it live until it finishes.
async fn follow(
    shared: &Arc<Shared>,
    job_id: &str,
    from: usize,
    write: &mut (impl AsyncWriteExt + Unpin),
) -> Result<(), String> {
    let mut changes = shared.changed.subscribe();
    let mut next = from;
    loop {
        changes.borrow_and_update();
        let Some(progress) = shared.read(job_id, next) else {
            return write_line(write, &json!({ "unknown": true })).await;
        };
        next += progress.lines.len();
        for line in &progress.lines {
            write_text(write, line).await?;
        }
        if progress.ended {
            return write_line(write, &json!({ "end": true, "lost": progress.lost })).await;
        }
        changes.changed().await.map_err(|e| e.to_string())?;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokens_compare_whole() {
        assert!(same("abc", "abc"));
        assert!(!same("abc", "abd"));
        assert!(!same("abc", "ab"));
    }

    #[test]
    fn tokens_are_random_and_long() {
        let a = random_token().unwrap();
        assert_eq!(a.len(), TOKEN_BYTES * 2);
        assert_ne!(a, random_token().unwrap());
    }

    #[test]
    fn each_ending_is_told_in_the_log() {
        assert_eq!(ending("r1", &Ok(Finish::Done)), "job r1 finished");
        assert_eq!(
            ending("r1", &Ok(Finish::Cancelled)),
            "job r1 cancelled by the boss"
        );
        let killed = Err("Claude Code was stopped by the system (signal 15 / SIGTERM)".to_owned());
        assert_eq!(
            ending("r1", &killed),
            "job r1 failed: Claude Code was stopped by the system (signal 15 / SIGTERM)"
        );
    }

    #[test]
    fn requests_read_as_their_op() {
        let r: Request = serde_json::from_str(r#"{"op":"watch","jobId":"r1","from":3}"#).unwrap();
        assert!(matches!(r, Request::Watch { from: 3, .. }));
        let r: Request =
            serde_json::from_str(r#"{"op":"run","provider":"codex","run":{}}"#).unwrap();
        assert!(matches!(
            r,
            Request::Run {
                provider: Provider::Codex,
                ..
            }
        ));
    }
}
