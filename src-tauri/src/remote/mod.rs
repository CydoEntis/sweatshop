//! Reaching another machine over ssh, the way the boss's own terminal does: their
//! `~/.ssh/config`, keys and agent. Sweatshop never handles a password. A new host key is
//! trusted on first connection (`accept-new`); a changed one is refused.
//!
//! Everything sent to the far side is a POSIX `sh` script, quoted here, so a Windows, macOS or
//! Linux computer builds the same line. Nothing the boss typed becomes an ssh option or
//! unquoted shell code.

pub mod far;

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::process::Command;

use crate::agents::programs;

const CONNECT_TIMEOUT_SECS: u32 = 15;
const ALIVE_INTERVAL_SECS: u32 = 15;
const ALIVE_COUNT_MAX: u32 = 3;
const MAX_HOST: usize = 255;
const MAX_PATH: usize = 4096;
/// Quick questions (a folder list, git status) give up after this.
pub const QUICK: Duration = Duration::from_secs(40);

/// Where installers put the agents. ssh runs a non-login shell, which often misses them.
const EXTRA_PATH: &str = "$HOME/.local/bin:$HOME/.npm-global/bin:$HOME/.claude/local:$HOME/.bun/bin:$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin";
/// nvm keeps node, and so npm's global programs, in a folder per version.
const NVM_PATH: &str =
    r#"for d in "$HOME"/.nvm/versions/node/*/bin; do [ -d "$d" ] && PATH="$d:$PATH"; done"#;

/// Another computer, as the boss named it for ssh.
#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Machine {
    pub host: String,
    pub port: Option<u16>,
}

/// An ssh destination: a name from the ssh config, a host, or user@host. A leading `-` is how a
/// host turns into an ssh option, so the characters allowed are the ones host names use.
pub fn check_host(host: &str) -> Result<(), String> {
    let ok = !host.is_empty()
        && host.len() <= MAX_HOST
        && !host.starts_with('-')
        && host.matches('@').count() <= 1
        && host
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | '@'));
    if ok {
        Ok(())
    } else {
        Err(format!(
            "{host:?} isn't an ssh host: use a name from your ssh config, a host, or user@host"
        ))
    }
}

/// A folder on the far side: absolute, so it never depends on where ssh starts.
pub fn check_path(path: &str) -> Result<(), String> {
    let ok = path.starts_with('/')
        && path.len() <= MAX_PATH
        && !path.chars().any(char::is_control)
        && !path.split('/').any(|part| part == "..");
    if ok {
        Ok(())
    } else {
        Err(format!("{path:?} isn't a full folder path on that machine"))
    }
}

/// A word for `sh`: single-quoted, with any single quote closed, escaped and reopened.
pub fn quote(text: &str) -> String {
    format!("'{}'", text.replace('\'', r"'\''"))
}

/// `dir/rest`, for paths on the far side, which always use `/`.
pub fn join(dir: &str, rest: &str) -> String {
    format!(
        "{}/{}",
        dir.trim_end_matches('/'),
        rest.trim_start_matches('/')
    )
}

fn ssh_args(machine: &Machine) -> Vec<String> {
    let mut args: Vec<String> = [
        "BatchMode=yes",
        "StrictHostKeyChecking=accept-new",
        "ForwardAgent=no",
    ]
    .iter()
    .flat_map(|o| ["-o".to_owned(), (*o).to_owned()])
    .collect();
    for setting in [
        format!("ConnectTimeout={CONNECT_TIMEOUT_SECS}"),
        format!("ServerAliveInterval={ALIVE_INTERVAL_SECS}"),
        format!("ServerAliveCountMax={ALIVE_COUNT_MAX}"),
    ] {
        args.extend(["-o".to_owned(), setting]);
    }
    args.push("-T".to_owned());
    if let Some(port) = machine.port {
        args.extend(["-p".to_owned(), port.to_string()]);
    }
    // After `--` nothing can be read as an option, whatever the host says.
    args.extend(["--".to_owned(), machine.host.clone()]);
    args
}

/// The line ssh hands the far side's shell: `sh` running the script with the agents on PATH.
fn remote_line(script: &str) -> String {
    let full = format!("PATH=\"{EXTRA_PATH}:$PATH\"; {NVM_PATH}; export PATH; {script}");
    format!("exec sh -c {}", quote(&full))
}

/// ssh, ready to run `script` on the machine; the caller wires stdin, stdout and stderr.
pub fn command(machine: &Machine, script: &str) -> Result<Command, String> {
    check_host(&machine.host)?;
    let ssh = programs::find("ssh").ok_or(
        "ssh isn't installed or isn't on PATH. On Windows, add the OpenSSH Client feature in Settings → Optional features.",
    )?;
    let mut cmd = programs::command(&ssh);
    cmd.args(ssh_args(machine)).arg(remote_line(script));
    Ok(cmd)
}

/// ssh's own exit code when it couldn't connect or log in.
pub const SSH_FAILED: i32 = 255;

pub struct Ran {
    pub ok: bool,
    pub code: Option<i32>,
    pub out: Vec<u8>,
    pub err: String,
}

impl Ran {
    pub fn text(&self) -> String {
        String::from_utf8_lossy(&self.out).into_owned()
    }
}

/// Runs a script on the machine to the end, feeding it `input`.
pub async fn run(
    machine: &Machine,
    script: &str,
    input: Option<Vec<u8>>,
    limit: Duration,
) -> Result<Ran, String> {
    let mut cmd = command(machine, script)?;
    cmd.stdin(if input.is_some() {
        Stdio::piped()
    } else {
        Stdio::null()
    })
    .stdout(Stdio::piped())
    .stderr(Stdio::piped())
    .kill_on_drop(true);
    let mut child = cmd.spawn().map_err(|e| format!("couldn't run ssh: {e}"))?;
    let feed = child.stdin.take().zip(input).map(|(mut stdin, bytes)| {
        tokio::spawn(async move {
            // The script may stop reading early (a refusal); its error says why.
            let _ = stdin.write_all(&bytes).await;
        })
    });
    let out = tokio::time::timeout(limit, child.wait_with_output())
        .await
        .map_err(|_| format!("{} didn't answer in time", machine.host))?
        .map_err(|e| format!("ssh failed: {e}"))?;
    if let Some(feed) = feed {
        let _ = feed.await;
    }
    Ok(Ran {
        ok: out.status.success(),
        code: out.status.code(),
        out: out.stdout,
        err: String::from_utf8_lossy(&out.stderr).trim().to_owned(),
    })
}

/// Like `run`, but a failure becomes one sentence about what went wrong: ssh's own trouble
/// explained, or the tail of what the script said.
pub async fn run_ok(
    machine: &Machine,
    script: &str,
    input: Option<Vec<u8>>,
    limit: Duration,
) -> Result<Ran, String> {
    let ran = run(machine, script, input, limit).await?;
    if ran.ok {
        Ok(ran)
    } else if ran.code == Some(SSH_FAILED) || ran.err.is_empty() {
        Err(explain(&ran.err, &machine.host))
    } else {
        Err(programs::tail(&ran.err, 400))
    }
}

/// What ssh's error means, in one sentence with the fix.
pub fn explain(err: &str, host: &str) -> String {
    let lower = err.to_ascii_lowercase();
    if lower.contains("host key verification failed")
        || lower.contains("identification has changed")
    {
        format!(
            "{host}'s host key changed since you last connected, so ssh refused it. If you expected that, run `ssh-keygen -R {host}` and try again."
        )
    } else if lower.contains("permission denied") {
        format!(
            "{host} refused the login. Run `ssh {host}` in a terminal; once it logs in without a password, it works here."
        )
    } else if lower.contains("could not resolve hostname")
        || lower.contains("name or service not known")
    {
        format!("Couldn't find {host}. Check the name, or add it to your ssh config.")
    } else if lower.contains("timed out") {
        format!("{host} didn't answer. Is it on and on the network?")
    } else if lower.contains("connection refused") {
        format!("{host} refused the connection. Is ssh running there?")
    } else if err.is_empty() {
        format!("Something went wrong on {host}.")
    } else {
        programs::tail(err, 300)
    }
}

// ——— The agents on the far side ———

/// Where a job's process id is kept on the far side, so Shut up can stop it there.
fn pid_file(job_id: &str) -> String {
    format!(
        "\"$HOME/.sweatshop/jobs/\"{}",
        quote(&format!("{job_id}.pid"))
    )
}

/// ssh starting `program` in `dir` on the machine. Its process id is written down first, then
/// the shell becomes the program (`exec`), so the id stays the program's.
pub fn agent(
    machine: &Machine,
    dir: &str,
    job_id: &str,
    program: &str,
    args: &[String],
) -> Result<Command, String> {
    check_path(dir)?;
    let words = std::iter::once(program.to_owned())
        .chain(args.iter().map(|a| quote(a)))
        .collect::<Vec<_>>()
        .join(" ");
    let script = format!(
        "cd {d} || {{ echo \"Can't open {shown} on this machine\" >&2; exit 97; }}; command -v {program} >/dev/null 2>&1 || {{ echo \"{program} isn't installed on this machine, or isn't on PATH for ssh\" >&2; exit 127; }}; mkdir -p \"$HOME/.sweatshop/jobs\" && echo $$ > {pid}; find \"$HOME/.sweatshop/jobs\" -name '*.pid' -mtime +1 -exec rm -f {{}} + 2>/dev/null; exec {words}",
        d = quote(dir),
        shown = dir.replace(['"', '\\', '$', '`'], ""),
        pid = pid_file(job_id),
    );
    command(machine, &script)
}

/// Stops a job started with `agent`, and the programs it started.
pub async fn stop_agent(machine: &Machine, job_id: &str) {
    let script = format!(
        "f={f}; [ -f \"$f\" ] || exit 0; pid=$(cat \"$f\"); rm -f \"$f\"; pkill -TERM -P \"$pid\" 2>/dev/null; kill -TERM \"$pid\" 2>/dev/null; exit 0",
        f = pid_file(job_id)
    );
    // Best effort: the local ssh is killed either way, and the far side's program ends when it
    // next writes to the closed connection.
    let _ = run(machine, &script, None, QUICK).await;
}

/// The folder on the far side that holds pictures sent with an order.
const UPLOADS: &str = "\"$HOME/.sweatshop/uploads\"";
const UPLOAD_LIMIT: Duration = Duration::from_secs(600);

/// Copies a local file into a folder on the machine and returns its full path there. The
/// name gets " (2)", " (3)" … when the folder already has one, so nothing is overwritten.
pub async fn upload(
    machine: &Machine,
    local: &Path,
    dir: &str,
    name: &str,
) -> Result<String, String> {
    check_path(dir)?;
    upload_into(machine, local, &quote(dir), name).await
}

/// Copies a picture into Sweatshop's own folder on the machine, for Codex to read.
pub async fn upload_picture(machine: &Machine, local: &Path) -> Result<String, String> {
    let name = local
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "picture.png".into());
    upload_into(machine, local, UPLOADS, &name).await
}

/// `dir` is shell text already quoted by the caller.
async fn upload_into(
    machine: &Machine,
    local: &Path,
    dir: &str,
    name: &str,
) -> Result<String, String> {
    let bytes = tokio::fs::read(local)
        .await
        .map_err(|e| format!("can't read {}: {e}", local.display()))?;
    let (stem, ext) = split_name(name);
    let script = format!(
        "mkdir -p {dir} && cd {dir} || exit 3; stem={stem}; ext={ext}; name=\"$stem$ext\"; i=2; while [ -e \"$name\" ]; do name=\"$stem ($i)$ext\"; i=$((i+1)); done; cat > \"$name\" && printf '%s\\n' \"$(pwd -P)/$name\"",
        stem = quote(stem),
        ext = quote(ext),
    );
    let ran = run_ok(machine, &script, Some(bytes), UPLOAD_LIMIT).await?;
    let stored = ran.text().trim_end_matches('\n').to_owned();
    if check_path(&stored).is_err() {
        return Err(format!("{} didn't say where it put the file", machine.host));
    }
    Ok(stored)
}

/// "report.final.pdf" → ("report.final", ".pdf"); a name with no extension keeps all of it.
pub fn split_name(name: &str) -> (&str, &str) {
    match name.rfind('.') {
        Some(i) if i > 0 => name.split_at(i),
        _ => (name, ""),
    }
}

/// Reads a file on the machine into a local file.
pub async fn download(machine: &Machine, path: &str, to: &Path) -> Result<(), String> {
    check_path(path)?;
    let mut cmd = command(machine, &format!("cat {}", quote(path)))?;
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let mut child = cmd.spawn().map_err(|e| format!("couldn't run ssh: {e}"))?;
    let mut stdout = child.stdout.take().ok_or("ssh has no output")?;
    let mut file = tokio::fs::File::create(to)
        .await
        .map_err(|e| format!("can't write {}: {e}", to.display()))?;
    tokio::io::copy(&mut stdout, &mut file)
        .await
        .map_err(|e| format!("the download stopped: {e}"))?;
    let mut err = String::new();
    if let Some(mut stderr) = child.stderr.take() {
        let _ = stderr.read_to_string(&mut err).await;
    }
    let status = child.wait().await.map_err(|e| format!("ssh failed: {e}"))?;
    if status.success() {
        Ok(())
    } else {
        let _ = tokio::fs::remove_file(to).await;
        Err(explain(err.trim(), &machine.host))
    }
}

// ——— Folders on the far side ———

const MAX_DIRS: usize = 400;
/// Marks where the folder list starts, after the folder's own path and repo flag.
const LIST_MARK: &str = "--sweatshop-dirs--";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteDir {
    /// The folder's full path there, with links resolved.
    path: String,
    home: String,
    is_repo: bool,
    /// Folders inside it, hidden ones left out, sorted.
    dirs: Vec<String>,
}

/// One folder on the machine and the folders in it; its home folder when `path` is None.
#[tauri::command]
pub async fn remote_dirs(machine: Machine, path: Option<String>) -> Result<RemoteDir, String> {
    let target = match &path {
        Some(p) => {
            check_path(p)?;
            quote(p)
        }
        None => "\"$HOME\"".to_owned(),
    };
    let script = format!(
        "cd {target} 2>/dev/null || {{ echo \"That folder doesn't exist there\" >&2; exit 3; }}; pwd -P; (cd && pwd -P); if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then echo git; else echo -; fi; echo {LIST_MARK}; for d in *; do [ -d \"$d\" ] && printf '%s\\n' \"$d\"; done; true"
    );
    let ran = run_ok(&machine, &script, None, QUICK).await?;
    parse_dirs(&ran.text())
        .ok_or_else(|| format!("{} answered with something unexpected", machine.host))
}

fn parse_dirs(text: &str) -> Option<RemoteDir> {
    let mut lines = text.lines();
    let path = lines.next()?.to_owned();
    let home = lines.next()?.to_owned();
    let is_repo = lines.next()? == "git";
    if lines.next()? != LIST_MARK || check_path(&path).is_err() {
        return None;
    }
    let mut dirs: Vec<String> = lines
        .filter(|d| !d.is_empty() && *d != "*")
        .take(MAX_DIRS)
        .map(str::to_owned)
        .collect();
    dirs.sort_by_key(|d| d.to_lowercase());
    Some(RemoteDir {
        path,
        home,
        is_repo,
        dirs,
    })
}

/// A folder for "No project" chats on the machine.
pub async fn scratch(machine: &Machine) -> Result<String, String> {
    let ran = run_ok(
        machine,
        "mkdir -p \"$HOME/.sweatshop/scratch\" && cd \"$HOME/.sweatshop/scratch\" && pwd -P",
        None,
        QUICK,
    )
    .await?;
    let path = ran.text().trim_end_matches('\n').to_owned();
    check_path(&path)?;
    Ok(path)
}

// ——— What the boss's ssh config names ———

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SshHost {
    alias: String,
    host_name: Option<String>,
    user: Option<String>,
}

const MAX_INCLUDE_DEPTH: usize = 8;
const MAX_HOSTS: usize = 500;

fn home() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
}

/// The named hosts in `~/.ssh/config` and the files it includes. Patterns (`Host *`) and
/// negations are left out; nothing here interprets a value.
fn parse_config(text: &str, ssh_dir: &Path, depth: usize, hosts: &mut Vec<SshHost>) {
    let mut current: Vec<usize> = Vec::new();
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let (key, value) = match line.split_once(|c: char| c.is_whitespace() || c == '=') {
            Some((k, v)) => (
                k.to_ascii_lowercase(),
                v.trim().trim_start_matches('=').trim(),
            ),
            None => continue,
        };
        match key.as_str() {
            "host" => {
                current.clear();
                for alias in value.split_whitespace() {
                    let pattern = alias.contains(['*', '?', '!']);
                    if pattern || hosts.len() >= MAX_HOSTS || hosts.iter().any(|h| h.alias == alias)
                    {
                        continue;
                    }
                    hosts.push(SshHost {
                        alias: alias.to_owned(),
                        host_name: None,
                        user: None,
                    });
                    current.push(hosts.len() - 1);
                }
            }
            "match" => current.clear(),
            // ssh keeps the first value it reads for a host, so later blocks don't override it.
            "hostname" => current.iter().for_each(|&i| {
                hosts[i].host_name.get_or_insert_with(|| value.to_owned());
            }),
            "user" => current.iter().for_each(|&i| {
                hosts[i].user.get_or_insert_with(|| value.to_owned());
            }),
            "include" if depth < MAX_INCLUDE_DEPTH => {
                for word in value.split_whitespace() {
                    for file in include_files(word, ssh_dir) {
                        if let Ok(text) = std::fs::read_to_string(&file) {
                            parse_config(&text, ssh_dir, depth + 1, hosts);
                        }
                    }
                }
            }
            _ => {}
        }
    }
}

/// An `Include` word: relative paths start in `~/.ssh`, `~` is home, and a `*` in the file name
/// matches any file in that folder.
fn include_files(word: &str, ssh_dir: &Path) -> Vec<PathBuf> {
    let path = match word.strip_prefix("~/") {
        Some(rest) => match home() {
            Some(h) => h.join(rest),
            None => return Vec::new(),
        },
        None if Path::new(word).is_absolute() => PathBuf::from(word),
        None => ssh_dir.join(word),
    };
    let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
        return Vec::new();
    };
    if !name.contains('*') {
        return vec![path];
    }
    let (before, after) = name.split_once('*').unwrap_or((name, ""));
    let Some(dir) = path.parent() else {
        return Vec::new();
    };
    let mut found: Vec<PathBuf> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            p.file_name().and_then(|n| n.to_str()).is_some_and(|n| {
                n.starts_with(before) && n.ends_with(after) && n.len() >= before.len() + after.len()
            })
        })
        .collect();
    found.sort();
    found
}

#[tauri::command]
pub fn ssh_hosts() -> Vec<SshHost> {
    let Some(home) = home() else {
        return Vec::new();
    };
    let ssh_dir = home.join(".ssh");
    let mut hosts = Vec::new();
    if let Ok(text) = std::fs::read_to_string(ssh_dir.join("config")) {
        parse_config(&text, &ssh_dir, 0, &mut hosts);
    }
    hosts
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quoting_survives_quotes_and_dollars() {
        assert_eq!(quote("it's $HOME"), r"'it'\''s $HOME'");
        assert_eq!(quote(""), "''");
    }

    #[test]
    fn hosts_that_could_be_options_are_refused() {
        assert!(check_host("pi").is_ok());
        assert!(check_host("cody@192.168.1.50").is_ok());
        for bad in [
            "",
            "-oProxyCommand=x",
            "a b",
            "a;b",
            "a@b@c",
            "host:22",
            "$(x)",
        ] {
            assert!(check_host(bad).is_err(), "{bad} should be refused");
        }
    }

    #[test]
    fn far_paths_are_absolute_and_stay_put() {
        assert!(check_path("/home/me/app").is_ok());
        for bad in ["", "app", "~/app", "/home/../etc", "/a\nb"] {
            assert!(check_path(bad).is_err(), "{bad:?} should be refused");
        }
    }

    #[test]
    fn the_host_comes_after_every_option() {
        let args = ssh_args(&Machine {
            host: "pi".into(),
            port: Some(2222),
        });
        let dashes = args.iter().position(|a| a == "--").unwrap();
        assert_eq!(args[dashes + 1], "pi");
        assert_eq!(dashes + 2, args.len());
        assert!(args.contains(&"BatchMode=yes".to_owned()));
        assert!(args.contains(&"StrictHostKeyChecking=accept-new".to_owned()));
        assert!(args.windows(2).any(|w| w == ["-p", "2222"]));
    }

    #[test]
    fn the_whole_script_is_one_quoted_word() {
        let line = remote_line("echo 'hi'");
        assert!(line.starts_with("exec sh -c '"));
        assert!(line.ends_with('\''));
        assert!(line.contains(r"echo '\''hi'\''"));
    }

    #[test]
    fn names_split_at_the_last_dot() {
        assert_eq!(split_name("a.tar.gz"), ("a.tar", ".gz"));
        assert_eq!(split_name("Makefile"), ("Makefile", ""));
        assert_eq!(split_name(".env"), (".env", ""));
    }

    #[test]
    fn a_folder_listing_is_read_back() {
        let dir =
            parse_dirs("/home/me/app\n/home/me\ngit\n--sweatshop-dirs--\nsrc\nDocs\n*\n").unwrap();
        assert_eq!(dir.path, "/home/me/app");
        assert!(dir.is_repo);
        assert_eq!(dir.dirs, ["Docs", "src"]);
        assert!(parse_dirs("Can't\n").is_none());
    }

    #[test]
    fn the_config_lists_named_hosts_only() {
        let text = "Host *\n  User root\nHost pi build-box\n  HostName 192.168.1.9\n  User cody\nHost gh-*\nMatch all\n  User x\n";
        let mut hosts = Vec::new();
        parse_config(text, Path::new("/nowhere"), 0, &mut hosts);
        let names: Vec<_> = hosts.iter().map(|h| h.alias.as_str()).collect();
        assert_eq!(names, ["pi", "build-box"]);
        assert_eq!(hosts[0].host_name.as_deref(), Some("192.168.1.9"));
        assert_eq!(hosts[1].user.as_deref(), Some("cody"));
    }

    /// These run the real scripts through `ssh`. Point PATH at a stand-in that runs the line
    /// with the local `sh` (see `scripts/fake-ssh-dir/ssh`), or at a real ssh with SWEATSHOP_TEST_HOST.
    mod live {
        use super::super::*;

        fn machine() -> Machine {
            Machine {
                host: std::env::var("SWEATSHOP_TEST_HOST").unwrap_or_else(|_| "fake".into()),
                port: None,
            }
        }

        fn temp(name: &str) -> PathBuf {
            let dir =
                std::env::temp_dir().join(format!("sweatshop-live-{name}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(&dir).unwrap();
            dir
        }

        /// Read-only: lists the home folder and looks for the agents on a real machine.
        #[tokio::test]
        #[ignore = "needs ssh to a real machine in SWEATSHOP_TEST_HOST"]
        async fn a_real_machine_answers() {
            let home = remote_dirs(machine(), None).await.unwrap();
            assert_eq!(home.path, home.home);
            let found = run_ok(
                &machine(),
                "for p in claude codex git; do command -v $p || echo \"no $p\"; done",
                None,
                QUICK,
            )
            .await
            .unwrap();
            println!(
                "home {} with {} folders\n{}",
                home.home,
                home.dirs.len(),
                found.text()
            );
        }

        #[tokio::test]
        #[ignore = "needs ssh to a test machine"]
        async fn folders_files_and_odd_names_survive_the_trip() {
            let dir = temp("files");
            std::fs::create_dir_all(dir.join("it's here/sub")).unwrap();
            std::fs::create_dir_all(dir.join("b")).unwrap();
            let path = dir.to_string_lossy().into_owned();
            let listed = remote_dirs(machine(), Some(path.clone())).await.unwrap();
            assert_eq!(listed.dirs, ["b", "it's here"]);
            assert!(!listed.is_repo);

            let local = dir.join("b/report $x.txt");
            std::fs::write(&local, "hello\n").unwrap();
            let far = join(&path, "it's here");
            let first = upload(&machine(), &local, &far, "report $x.txt")
                .await
                .unwrap();
            let second = upload(&machine(), &local, &far, "report $x.txt")
                .await
                .unwrap();
            assert!(first.ends_with("/report $x.txt"), "{first}");
            assert!(second.ends_with("/report $x (2).txt"), "{second}");

            let back = dir.join("back.txt");
            download(&machine(), &second, &back).await.unwrap();
            assert_eq!(std::fs::read_to_string(&back).unwrap(), "hello\n");
            assert!(
                download(&machine(), &join(&path, "nope"), &back)
                    .await
                    .is_err()
            );
            std::fs::remove_dir_all(&dir).unwrap();
        }

        #[tokio::test]
        #[ignore = "needs ssh to a test machine"]
        async fn an_agent_gets_its_input_and_shut_up_stops_it() {
            let dir = temp("agent");
            let path = dir.to_string_lossy().into_owned();
            let mut cat = agent(&machine(), &path, "job-cat", "cat", &[]).unwrap();
            cat.stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .kill_on_drop(true);
            let mut child = cat.spawn().unwrap();
            let mut stdin = child.stdin.take().unwrap();
            stdin.write_all(b"order 'quoted'\n").await.unwrap();
            drop(stdin);
            let out = child.wait_with_output().await.unwrap();
            assert_eq!(String::from_utf8_lossy(&out.stdout), "order 'quoted'\n");

            let mut sleep =
                agent(&machine(), &path, "job-sleep", "sleep", &["30".to_owned()]).unwrap();
            sleep.stdin(Stdio::null()).kill_on_drop(true);
            let mut child = sleep.spawn().unwrap();
            tokio::time::sleep(Duration::from_millis(800)).await;
            stop_agent(&machine(), "job-sleep").await;
            let ended = tokio::time::timeout(Duration::from_secs(5), child.wait()).await;
            assert!(ended.is_ok(), "the far side's program kept running");

            let missing = agent(&machine(), &path, "job-x", "no-such-agent-here", &[])
                .unwrap()
                .output()
                .await
                .unwrap();
            assert_eq!(missing.status.code(), Some(127));
            std::fs::remove_dir_all(&dir).unwrap();
        }

        #[tokio::test]
        #[ignore = "needs ssh to a test machine"]
        async fn checkpoints_and_scrap_work_over_ssh() {
            let dir = temp("git");
            let path = dir.to_string_lossy().into_owned();
            run_ok(
                &machine(),
                &format!("cd {} && git init -q", quote(&path)),
                None,
                QUICK,
            )
            .await
            .unwrap();
            std::fs::write(dir.join("keep.txt"), "one\n").unwrap();
            let tree = crate::projects::git::git_checkpoint(path.clone(), Some(machine()))
                .await
                .unwrap()
                .unwrap();
            std::fs::write(dir.join("keep.txt"), "two\n").unwrap();
            std::fs::write(dir.join("new file.txt"), "x").unwrap();
            crate::projects::git::git_scrap(path.clone(), tree, Some(machine()))
                .await
                .unwrap();
            assert_eq!(
                std::fs::read_to_string(dir.join("keep.txt")).unwrap(),
                "one\n"
            );
            assert!(!dir.join("new file.txt").exists());
            std::fs::remove_dir_all(&dir).unwrap();
        }
    }
}
