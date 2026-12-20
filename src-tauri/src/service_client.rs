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
    pub fn new(dir: PathBuf) -> Self {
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
}

fn read_info(dir: &Path) -> Result<Info, String> {
    let text = std::fs::read_to_string(service::info_path(dir))
        .map_err(|e| format!("no Sweatshop service file: {e}"))?;
    serde_json::from_str(&text).map_err(|e| format!("the service file is damaged: {e}"))
}

/// Connects to a running service and says hello; fails when none is running.
pub async fn reach(dir: &Path) -> Result<Conn, String> {
    let info = read_info(dir)?;
    let stream = tokio::time::timeout(
        CONNECT_TIMEOUT,
        TcpStream::connect(("127.0.0.1", info.port)),
    )
    .await
    .map_err(|_| "the Sweatshop service didn't answer".to_owned())?
    .map_err(|e| format!("couldn't reach the Sweatshop service: {e}"))?;
    let (read, write) = stream.into_split();
    let mut conn = Conn {
        lines: BufReader::new(read).lines(),
        write,
        build: String::new(),
    };
    conn.send(&json!({ "op": "hello", "token": info.token }))
        .await?;
    let hello = tokio::time::timeout(CONNECT_TIMEOUT, conn.answer())
        .await
        .map_err(|_| "the Sweatshop service didn't answer".to_owned())??;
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
    std::fs::create_dir_all(&bin).map_err(|e| format!("couldn't make {}: {e}", bin.display()))?;
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    service::build_id().hash(&mut hasher);
    let copy = bin.join(format!("sweatshop-service-{:016x}.exe", hasher.finish()));
    if !copy.exists() {
        // Copied under another name first, so a half-written copy never runs.
        let part = copy.with_extension("part");
        std::fs::copy(exe, &part)
            .map_err(|e| format!("couldn't copy Sweatshop for its service: {e}"))?;
        std::fs::rename(&part, &copy)
            .map_err(|e| format!("couldn't copy Sweatshop for its service: {e}"))?;
    }
    // Copies from older builds go; one an old service still runs is locked and goes next time.
    if let Ok(entries) = std::fs::read_dir(&bin) {
        for entry in entries.flatten() {
            if entry.path() != copy {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }
    Ok(copy)
}

#[cfg(not(windows))]
fn program(exe: &Path, _dir: &Path) -> Result<PathBuf, String> {
    Ok(exe.to_path_buf())
}

/// Asks an out-of-date service to quit; it only does when nothing is running.
async fn retire(mut conn: Conn) -> bool {
    conn.send(&json!({ "op": "quit" })).await.is_ok()
        && conn.answer().await.is_ok_and(|a| a["ok"] == true)
}

/// A connection to the service, starting it first when it isn't running. A service from an
/// older build is replaced as soon as it has nothing running; until then it keeps serving.
pub async fn connect(service: &Service) -> Result<Conn, String> {
    if let Ok(conn) = reach(&service.dir).await
        && conn.build == service::build_id()
    {
        return Ok(conn);
    }
    let _one = service.starting.lock().await;
    match reach(&service.dir).await {
        Ok(conn) if conn.build == service::build_id() => return Ok(conn),
        Ok(old) => {
            if !retire(old).await {
                return reach(&service.dir).await;
            }
            // The old service removes its file as it goes; wait for that before starting anew.
            let deadline = tokio::time::Instant::now() + START_TIMEOUT;
            while service::info_path(&service.dir).exists()
                && tokio::time::Instant::now() < deadline
            {
                tokio::time::sleep(START_POLL).await;
            }
        }
        Err(_) => {}
    }
    std::fs::create_dir_all(&service.dir)
        .map_err(|e| format!("couldn't make {}: {e}", service.dir.display()))?;
    spawn(&service.dir)?;
    let deadline = tokio::time::Instant::now() + START_TIMEOUT;
    loop {
        match reach(&service.dir).await {
            Ok(conn) => return Ok(conn),
            Err(e) if tokio::time::Instant::now() >= deadline => {
                return Err(format!("the Sweatshop service didn't start: {e}"));
            }
            Err(_) => tokio::time::sleep(START_POLL).await,
        }
    }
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
        if message.get("event").is_some() {
            on_event
                .send(message)
                .map_err(|e| format!("the window stopped listening: {e}"))?;
        } else if message["end"] == true {
            return Ok(if message["lost"] == true {
                Followed::Lost
            } else {
                Followed::Ended
            });
        } else if message["unknown"] == true {
            return Ok(Followed::Unknown);
        } else {
            return Err(message["error"]
                .as_str()
                .unwrap_or("the Sweatshop service refused the order")
                .to_owned());
        }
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
    conn.send(&json!({ "op": "stop", "jobId": job_id })).await?;
    Ok(conn.answer().await?["ok"] == true)
}

/// Asks the service to quit before an update replaces its program; refused while orders run.
pub async fn quit_for_update(app: &AppHandle) -> Result<(), String> {
    let service = app.state::<Service>();
    let Ok(mut conn) = reach(&service.dir).await else {
        return Ok(());
    };
    conn.send(&json!({ "op": "quit" })).await?;
    let answer = conn.answer().await?;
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
