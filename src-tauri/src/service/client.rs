//! The window's side of the background service: finding it, starting it when it isn't running,
//! and the commands that run, follow and stop orders through it.

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use serde::Serialize;
use serde_json::{Value, json};
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader, Lines};
use tokio::net::TcpStream;
use tokio::net::tcp::{OwnedReadHalf, OwnedWriteHalf};

use crate::projects::place::make_folder;
use crate::service::{self, Info, Provider};
use crate::validate;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(2);
/// How long a freshly started service gets to open its connection.
const START_TIMEOUT: Duration = Duration::from_secs(10);
const START_POLL: Duration = Duration::from_millis(100);
/// How soon the window reconnects after losing the service.
const REATTACH_AFTER: Duration = Duration::from_secs(3);

/// Where the service keeps its file and job records: the app's data folder.
pub struct Service {
    dir: PathBuf,
    /// One start at a time, so two orders sent at once don't start two services.
    starting: tokio::sync::Mutex<()>,
}

impl Service {
    fn new(dir: PathBuf) -> Self {
        Self {
            dir,
            starting: tokio::sync::Mutex::new(()),
        }
    }
}

/// A connection that has said hello: read answers line by line, write requests.
pub struct Conn {
    lines: Lines<BufReader<OwnedReadHalf>>,
    write: OwnedWriteHalf,
    build: String,
}

impl Conn {
    async fn send(&mut self, request: &Value) -> Result<(), String> {
        let mut line = request.to_string();
        line.push('\n');
        self.write
            .write_all(line.as_bytes())
            .await
            .map_err(|e| format!("lost the Sweatshop service: {e}"))
    }

    async fn answer(&mut self) -> Result<Value, String> {
        let line = self
            .lines
            .next_line()
            .await
            .map_err(|e| format!("lost the Sweatshop service: {e}"))?
            .ok_or("the Sweatshop service hung up")?;
        serde_json::from_str(&line)
            .map_err(|e| format!("the Sweatshop service said something odd: {e}"))
    }

    async fn request(&mut self, request: &Value) -> Result<Value, String> {
        self.send(request).await?;
        self.answer().await
    }

    fn is_current(&self) -> bool {
        self.build == service::build_id()
    }
}

/// The service answering in time, or why it didn't.
async fn in_time<T>(work: impl Future<Output = T>) -> Result<T, String> {
    tokio::time::timeout(CONNECT_TIMEOUT, work)
        .await
        .map_err(|_| "the Sweatshop service didn't answer".to_owned())
}

fn read_info(dir: &Path) -> Result<Info, String> {
    let text = std::fs::read_to_string(service::info_path(dir))
        .map_err(|e| format!("no Sweatshop service file: {e}"))?;
    serde_json::from_str(&text).map_err(|e| format!("the service file is damaged: {e}"))
}

/// Connects to a running service and says hello; fails when none is running.
pub async fn reach(dir: &Path) -> Result<Conn, String> {
    let info = read_info(dir)?;
    let stream = in_time(TcpStream::connect(("127.0.0.1", info.port)))
        .await?
        .map_err(|e| format!("couldn't reach the Sweatshop service: {e}"))?;
    let (read, write) = stream.into_split();
    let mut conn = Conn {
        lines: BufReader::new(read).lines(),
        write,
        build: String::new(),
    };
    conn.send(&json!({ "op": "hello", "token": info.token }))
        .await?;
    let hello = in_time(conn.answer()).await??;
    if hello["ok"] != true {
        return Err(format!("the Sweatshop service refused: {}", hello["error"]));
    }
    conn.build = hello["build"].as_str().unwrap_or_default().to_owned();
    Ok(conn)
}

/// Starts the service as its own process, so it outlives this window.
fn spawn(dir: &Path) -> Result<(), String> {
    let exe =
        std::env::current_exe().map_err(|e| format!("can't find Sweatshop's program: {e}"))?;
    let mut cmd = std::process::Command::new(program(&exe, dir)?);
    cmd.arg("--service")
        .arg(dir)
        .arg("--build")
        .arg(service::build_id())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        // Its own process group: closing the terminal or window that started it doesn't reach it.
        cmd.process_group(0);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const DETACHED_PROCESS: u32 = 0x0000_0008;
        const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
        cmd.creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP);
    }
    cmd.spawn()
        .map(drop)
        .map_err(|e| format!("couldn't start the Sweatshop service: {e}"))
}

/// What the service runs from. Windows locks a running program's file, so a service running
/// Sweatshop itself would stop a rebuild or an update from replacing it; there it runs from its
/// own copy in the data folder, one per build. Elsewhere a running program can be replaced, so it
/// runs Sweatshop itself.
#[cfg(windows)]
fn program(exe: &Path, dir: &Path) -> Result<PathBuf, String> {
    use std::hash::{Hash, Hasher};
    let bin = dir.join("bin");
    make_folder(&bin)?;
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    service::build_id().hash(&mut hasher);
    let copy = bin.join(format!("sweatshop-service-{:016x}.exe", hasher.finish()));
    if !copy.exists() {
        copy_program(exe, &copy)
            .map_err(|e| format!("couldn't copy Sweatshop for its service: {e}"))?;
    }
    remove_other_copies(&bin, &copy);
    Ok(copy)
}

/// Copied under another name first, so a half-written copy never runs.
#[cfg(windows)]
fn copy_program(exe: &Path, copy: &Path) -> std::io::Result<()> {
    let part = copy.with_extension("part");
    std::fs::copy(exe, &part)?;
    std::fs::rename(&part, copy)
}

/// Copies from older builds go; one an old service still runs is locked and goes next time.
#[cfg(windows)]
fn remove_other_copies(bin: &Path, keep: &Path) {
    let Ok(entries) = std::fs::read_dir(bin) else {
        return;
    };
    for entry in entries.flatten() {
        if entry.path() != keep {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

#[cfg(not(windows))]
fn program(exe: &Path, _dir: &Path) -> Result<PathBuf, String> {
    Ok(exe.to_path_buf())
}

/// Asks an out-of-date service to quit; it only does when nothing is running.
async fn retire(mut conn: Conn) -> bool {
    conn.request(&json!({ "op": "quit" }))
        .await
        .is_ok_and(|a| a["ok"] == true)
}

/// Polls until `done` holds or the time is up, whichever comes first.
async fn wait_until(limit: Duration, mut done: impl FnMut() -> bool) {
    let deadline = tokio::time::Instant::now() + limit;
    while !done() && tokio::time::Instant::now() < deadline {
        tokio::time::sleep(START_POLL).await;
    }
}

/// Starts a new service and connects once it answers.
async fn start_fresh(dir: &Path) -> Result<Conn, String> {
    make_folder(dir)?;
    spawn(dir)?;
    let deadline = tokio::time::Instant::now() + START_TIMEOUT;
    loop {
        match reach(dir).await {
            Ok(conn) => return Ok(conn),
            Err(e) if tokio::time::Instant::now() >= deadline => {
                return Err(format!("the Sweatshop service didn't start: {e}"));
            }
            Err(_) => tokio::time::sleep(START_POLL).await,
        }
    }
}

/// A connection to the service, starting it first when it isn't running. A service from an
/// older build is replaced as soon as it has nothing running; until then it keeps serving.
async fn connect(service: &Service) -> Result<Conn, String> {
    if let Ok(conn) = reach(&service.dir).await
        && conn.is_current()
    {
        return Ok(conn);
    }
    let _one = service.starting.lock().await;
    match reach(&service.dir).await {
        Ok(conn) if conn.is_current() => return Ok(conn),
        Ok(old) => {
            if !retire(old).await {
                return reach(&service.dir).await;
            }
            // The old service removes its file as it goes; wait for that before starting anew.
            let info = service::info_path(&service.dir);
            wait_until(START_TIMEOUT, || !info.exists()).await;
        }
        Err(_) => {}
    }
    start_fresh(&service.dir).await
}

/// How following a job ended.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Followed {
    /// It finished; its last events said how.
    Ended,
    /// The service that ran it stopped before it finished.
    Lost,
    /// No service knows the job.
    Unknown,
}

/// Passes a job's events to the window until it ends.
async fn pass_on(conn: &mut Conn, on_event: &Channel<Value>) -> Result<Followed, String> {
    loop {
        let message = conn.answer().await?;
        if message.get("event").is_none() {
            return followed(&message);
        }
        on_event
            .send(message)
            .map_err(|e| format!("the window stopped listening: {e}"))?;
    }
}

/// How the service's last message about a job says following it ended.
fn followed(message: &Value) -> Result<Followed, String> {
    if message["end"] == true {
        Ok(if message["lost"] == true {
            Followed::Lost
        } else {
            Followed::Ended
        })
    } else if message["unknown"] == true {
        Ok(Followed::Unknown)
    } else {
        Err(message["error"]
            .as_str()
            .unwrap_or("the Sweatshop service refused the order")
            .to_owned())
    }
}

/// Starts an order in the service and passes on its events until it ends. Closing the window
/// stops only the passing on; the order carries on and can be followed again.
#[tauri::command]
pub async fn agent_run(
    service: State<'_, Service>,
    provider: Provider,
    run: Value,
    on_event: Channel<Value>,
) -> Result<(), String> {
    let mut conn = connect(&service).await?;
    conn.send(&json!({ "op": "run", "provider": provider, "run": run }))
        .await?;
    pass_on(&mut conn, &on_event).await.map(drop)
}

/// Follows an order the service ran while the window was closed, from the event the window saw
/// last.
#[tauri::command]
pub async fn agent_watch(
    service: State<'_, Service>,
    job_id: String,
    from: usize,
    on_event: Channel<Value>,
) -> Result<Followed, String> {
    validate::job_id(&job_id)?;
    let Ok(mut conn) = reach(&service.dir).await else {
        // No service running: nothing it ran is still going, and no record of it to read.
        return Ok(Followed::Unknown);
    };
    conn.send(&json!({ "op": "watch", "jobId": job_id, "from": from }))
        .await?;
    pass_on(&mut conn, &on_event).await
}

#[tauri::command]
pub async fn stop_job(service: State<'_, Service>, job_id: String) -> Result<bool, String> {
    validate::job_id(&job_id)?;
    let Ok(mut conn) = reach(&service.dir).await else {
        return Ok(false);
    };
    let answer = conn
        .request(&json!({ "op": "stop", "jobId": job_id }))
        .await?;
    Ok(answer["ok"] == true)
}

/// Fires one helper of a running order without stopping the order. False when the order isn't
/// running any more.
#[tauri::command]
pub async fn stop_helper(
    service: State<'_, Service>,
    job_id: String,
    helper_id: String,
) -> Result<bool, String> {
    validate::job_id(&job_id)?;
    let Ok(mut conn) = reach(&service.dir).await else {
        return Ok(false);
    };
    let answer = conn
        .request(&json!({ "op": "fire", "jobId": job_id, "helperId": helper_id }))
        .await?;
    Ok(answer["ok"] == true)
}

/// Says something to a running order's foreman right away. False when the order isn't running,
/// or its foreman can't take it (the caller then queues the message).
#[tauri::command]
pub async fn say_to_foreman(
    service: State<'_, Service>,
    job_id: String,
    text: String,
    images: Vec<String>,
) -> Result<bool, String> {
    validate::job_id(&job_id)?;
    let Ok(mut conn) = reach(&service.dir).await else {
        return Ok(false);
    };
    let answer = conn
        .request(&json!({ "op": "say", "jobId": job_id, "text": text, "images": images }))
        .await?;
    Ok(answer["ok"] == true)
}

/// A change to the factory floor. The floor runs in the service, so this starts it if needed.
#[tauri::command]
pub async fn factory_act(service: State<'_, Service>, act: Value) -> Result<Value, String> {
    let mut conn = connect(&service).await?;
    let answer = conn
        .request(&json!({ "op": "factory", "act": act }))
        .await?;
    match answer.get("error").and_then(Value::as_str) {
        Some(error) => Err(error.to_owned()),
        None => Ok(answer),
    }
}

/// The jobs the factory is working right now, if the service is up; nothing runs without it.
pub async fn factory_active(service: &Service) -> Vec<PathBuf> {
    let Ok(mut conn) = reach(&service.dir).await else {
        return Vec::new();
    };
    let answer = conn
        .request(&json!({ "op": "factory", "act": { "do": "active" } }))
        .await;
    answer
        .ok()
        .and_then(|a| serde_json::from_value(a["active"].clone()).ok())
        .unwrap_or_default()
}

/// Asks the service to quit before an update replaces its program; refused while orders run.
pub async fn quit_for_update(app: &AppHandle) -> Result<(), String> {
    let service = app.state::<Service>();
    let Ok(mut conn) = reach(&service.dir).await else {
        return Ok(());
    };
    let answer = conn.request(&json!({ "op": "quit" })).await?;
    if answer["ok"] == true {
        Ok(())
    } else {
        Err(format!(
            "Not now: {}. Install once they're done.",
            answer["error"].as_str().unwrap_or("the service is busy")
        ))
    }
}

/// Keeps a connection open while the window is, so the service knows someone is looking.
pub fn attach(app: &tauri::App) -> Result<(), String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("can't find Sweatshop's data folder: {e}"))?;
    app.manage(Service::new(dir));
    let handle = app.handle().clone();
    tauri::async_runtime::spawn(async move {
        loop {
            let service = handle.state::<Service>();
            if let Ok(mut conn) = connect(&service).await
                && conn.send(&json!({ "op": "attach" })).await.is_ok()
            {
                // Waits until the service goes away; the window then starts or finds another.
                while conn.answer().await.is_ok() {}
            }
            tokio::time::sleep(REATTACH_AFTER).await;
        }
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_last_message_says_how_following_ended() {
        assert_eq!(
            followed(&json!({ "end": true, "lost": false })),
            Ok(Followed::Ended)
        );
        assert_eq!(
            followed(&json!({ "end": true, "lost": true })),
            Ok(Followed::Lost)
        );
        assert_eq!(followed(&json!({ "unknown": true })), Ok(Followed::Unknown));
        assert_eq!(
            followed(&json!({ "error": "job r1 is already running" })),
            Err("job r1 is already running".to_owned())
        );
    }
}
