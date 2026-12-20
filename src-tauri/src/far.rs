//! An agent on another machine that outlives the ssh connection. It runs there in the
//! background, reading its input from a file and writing its output to one; Sweatshop follows
//! the output over ssh and, when the connection drops (wifi, a VPN, a laptop lid), connects
//! again and carries on from the last whole line it read.
//!
//! The files live in `~/.sweatshop/jobs` on the far side: `<job>.in`, `.out`, `.err`, `.exit`
//! (the agent's exit code, once it has ended) and `.pid`.

use std::process::Stdio;
use std::time::Duration;

use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, ChildStdout};

use crate::remote::{self, Machine, quote};

/// How long to keep trying to reach the machine again before giving up on the job.
const RECONNECT_FOR: Duration = Duration::from_secs(2 * 60 * 60);
const FIRST_RETRY: Duration = Duration::from_secs(1);
const LONGEST_RETRY: Duration = Duration::from_secs(20);
const STDERR_TAIL_BYTES: u32 = 2000;
/// The follow script's own exit codes: the job's files are gone, or the agent died without
/// writing its exit code (the machine restarted, or something killed it).
const NO_JOB: i32 = 96;
const DIED: i32 = 95;

/// How the agent's input reaches it: all of it up front (it reads to the end of its input), or
/// line by line for as long as it runs.
pub enum Input {
    Whole(Vec<u8>),
    Lines,
}

/// How the agent ended, once the output has been read to the end.
pub struct Ended {
    pub code: Option<i32>,
    pub stderr: String,
}

pub struct FarJob {
    machine: Machine,
    job_id: String,
    /// Bytes of the output already read as whole lines.
    offset: u64,
    reader: Option<(Child, BufReader<ChildStdout>)>,
    /// The start of a line whose end hasn't arrived yet.
    partial: Vec<u8>,
    writer: Option<(Child, ChildStdin)>,
}

fn job_path(job_id: &str) -> String {
    format!("\"$HOME/.sweatshop/jobs/\"{}", quote(job_id))
}

/// Starts `program` in `dir` in the background on the machine and returns once it's running.
pub async fn start(
    machine: &Machine,
    dir: &str,
    job_id: &str,
    program: &str,
    args: &[String],
    input: Input,
) -> Result<FarJob, String> {
    remote::check_path(dir)?;
    let words = std::iter::once(quote(program))
        .chain(args.iter().map(|a| quote(a)))
        .collect::<Vec<_>>()
        .join(" ");
    // The agent's command line reaches the inner shell as arguments ("$@"), so nothing in it is
    // ever parsed as shell code twice.
    let feed = match input {
        Input::Whole(_) => {
            r#"j=$1; shift; "$@" < "$j.in" > "$j.out" 2> "$j.err"; echo $? > "$j.exit""#
        }
        Input::Lines => {
            r#"j=$1; shift; tail -n +1 -f "$j.in" | "$@" > "$j.out" 2> "$j.err"; echo $? > "$j.exit""#
        }
    };
    let script = format!(
        "d=\"$HOME/.sweatshop/jobs\"; mkdir -p \"$d\" || exit 98; j={j}; \
         cd {dir} || {{ echo \"Can't open {shown} on this machine\" >&2; exit 97; }}; \
         command -v {program} >/dev/null 2>&1 || {{ echo \"{program} isn't installed on this machine, or isn't on PATH for ssh\" >&2; exit 127; }}; \
         find \"$d\" -type f -mtime +3 -exec rm -f {{}} + 2>/dev/null; \
         rm -f \"$j.out\" \"$j.err\" \"$j.exit\"; cat > \"$j.in\" || exit 98; : > \"$j.out\"; \
         nohup sh -c {feed} sh \"$j\" {words} > /dev/null 2>&1 < /dev/null & echo $! > \"$j.pid\"",
        j = job_path(job_id),
        dir = quote(dir),
        shown = dir.replace(['"', '\\', '$', '`'], ""),
        feed = quote(feed),
    );
    let bytes = match input {
        Input::Whole(bytes) => bytes,
        Input::Lines => Vec::new(),
    };
    let ran = remote::run(machine, &script, Some(bytes), remote::QUICK).await?;
    if !ran.ok {
        return Err(match ran.code {
            Some(remote::SSH_FAILED) => remote::explain(ran.err.trim(), &machine.host),
            _ => ran.err.trim().to_owned(),
        });
    }
    Ok(FarJob {
        machine: machine.clone(),
        job_id: job_id.to_owned(),
        offset: 0,
        reader: None,
        partial: Vec::new(),
        writer: None,
    })
}

impl FarJob {
    /// ssh printing the output from `offset` on as it grows, ending once the agent has.
    fn follow(&self) -> Result<(Child, BufReader<ChildStdout>), String> {
        let script = format!(
            "j={j}; off={off}; [ -f \"$j.out\" ] || exit {NO_JOB}; \
             while :; do \
               ended=0; [ -f \"$j.exit\" ] && ended=1; \
               size=$(wc -c < \"$j.out\"); size=$((size + 0)); \
               if [ \"$size\" -gt \"$off\" ]; then tail -c +$((off + 1)) \"$j.out\" | head -c $((size - off)); off=$size; fi; \
               [ $ended = 1 ] && exit 0; \
               kill -0 \"$(cat \"$j.pid\" 2>/dev/null)\" 2>/dev/null || [ -f \"$j.exit\" ] || exit {DIED}; \
               sleep 0.25; \
             done",
            j = job_path(&self.job_id),
            off = self.offset,
        );
        let mut child = remote::command(&self.machine, &script)?
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .spawn()
            .map_err(|e| format!("couldn't run ssh: {e}"))?;
        let out = child.stdout.take().ok_or("ssh has no output")?;
        Ok((child, BufReader::new(out)))
    }

    /// The next whole line of output, or None once the agent has ended and all of it is read.
    /// A dropped connection is retried for a long while before it counts as a failure. Safe to
    /// cancel: a half-read line is kept for the next call.
    pub async fn next_line(&mut self) -> Result<Option<String>, String> {
        let mut retry = FIRST_RETRY;
        let mut gave_up_at = None;
        loop {
            if self.reader.is_none() {
                match self.follow() {
                    Ok(reader) => self.reader = Some(reader),
                    Err(e) => return Err(e),
                }
            }
            let Some((child, out)) = self.reader.as_mut() else {
                continue;
            };
            let read = out
                .read_until(b'\n', &mut self.partial)
                .await
                .map_err(|e| format!("couldn't read from {}: {e}", self.machine.host));
            match read {
                Ok(n) if n > 0 && self.partial.ends_with(b"\n") => {
                    self.offset += self.partial.len() as u64;
                    let line = String::from_utf8_lossy(&self.partial).trim_end().to_owned();
                    self.partial.clear();
                    return Ok(Some(line));
                }
                // More of a line on its way, or an error reading the pipe: look at how ssh ended.
                Ok(n) if n > 0 => continue,
                _ => {}
            }
            // The output ended: the agent finished, or the connection dropped.
            let status = child.wait().await.ok().and_then(|s| s.code());
            let mut err = String::new();
            if let Some(mut stderr) = child.stderr.take() {
                // Only for the message below; an unreadable stderr leaves it empty.
                let _ = stderr.read_to_string(&mut err).await;
            }
            self.reader = None;
            // A line cut off by the drop is read again whole from the offset.
            self.partial.clear();
            match status {
                Some(0) => return Ok(None),
                Some(NO_JOB) => {
                    return Err(format!("the job's files on {} are gone", self.machine.host));
                }
                Some(DIED) => {
                    return Err(format!(
                        "the agent on {} stopped without finishing (the machine may have restarted)",
                        self.machine.host
                    ));
                }
                _ => {
                    let since = *gave_up_at.get_or_insert_with(tokio::time::Instant::now);
                    if since.elapsed() >= RECONNECT_FOR {
                        return Err(format!(
                            "lost {} for too long: {}",
                            self.machine.host,
                            remote::explain(err.trim(), &self.machine.host)
                        ));
                    }
                    tokio::time::sleep(retry).await;
                    retry = (retry * 2).min(LONGEST_RETRY);
                }
            }
        }
    }

    /// Adds a line to the agent's input, connecting again if the connection dropped.
    pub async fn write_line(&mut self, line: &str) -> Result<(), String> {
        let mut bytes = line.as_bytes().to_vec();
        bytes.push(b'\n');
        let mut retry = FIRST_RETRY;
        let started = tokio::time::Instant::now();
        loop {
            if self.writer.is_none() {
                let script = format!("cat >> {}.in", job_path(&self.job_id));
                let mut child = remote::command(&self.machine, &script)?
                    .stdin(Stdio::piped())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .kill_on_drop(true)
                    .spawn()
                    .map_err(|e| format!("couldn't run ssh: {e}"))?;
                let stdin = child.stdin.take().ok_or("ssh has no input")?;
                self.writer = Some((child, stdin));
            }
            let Some((_, stdin)) = self.writer.as_mut() else {
                continue;
            };
            let sent = stdin.write_all(&bytes).await.is_ok() && stdin.flush().await.is_ok();
            if sent {
                return Ok(());
            }
            self.writer = None;
            if started.elapsed() >= RECONNECT_FOR {
                return Err(format!("lost {} for too long", self.machine.host));
            }
            tokio::time::sleep(retry).await;
            retry = (retry * 2).min(LONGEST_RETRY);
        }
    }

    /// The agent's exit code and the end of what it wrote to stderr, once it has ended.
    pub async fn ended(&self) -> Result<Ended, String> {
        let script = format!(
            "j={j}; cat \"$j.exit\" 2>/dev/null; echo; tail -c {STDERR_TAIL_BYTES} \"$j.err\" 2>/dev/null",
            j = job_path(&self.job_id)
        );
        let ran = remote::run(&self.machine, &script, None, remote::QUICK).await?;
        let text = ran.text();
        let (code, stderr) = text.split_once('\n').unwrap_or((&text, ""));
        Ok(Ended {
            code: code.trim().parse().ok(),
            stderr: stderr.to_owned(),
        })
    }

    /// Stops the agent and what it started, and lets go of the connections.
    pub async fn stop(&mut self) {
        self.reader = None;
        self.writer = None;
        remote::stop_agent(&self.machine, &self.job_id).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Runs the real scripts through `ssh`: point PATH at `scripts/fake-ssh-dir` (it runs the
    /// line here with `sh`), or set SWEATSHOP_TEST_HOST to a machine you reach with ssh.
    fn machine() -> Machine {
        Machine {
            host: std::env::var("SWEATSHOP_TEST_HOST").unwrap_or_else(|_| "fake".into()),
            port: None,
        }
    }

    fn here() -> String {
        std::env::temp_dir().display().to_string()
    }

    #[tokio::test]
    #[ignore = "needs ssh, or scripts/fake-ssh-dir on PATH"]
    async fn a_job_reads_its_input_and_survives_its_connection_dropping() {
        let id = format!("far-test-{}", std::process::id());
        let script = "read order; echo \"got $order\"; sleep 2; echo done".to_owned();
        let mut job = start(
            &machine(),
            &here(),
            &id,
            "sh",
            &["-c".into(), script],
            Input::Whole(b"roads\n".to_vec()),
        )
        .await
        .unwrap();
        assert_eq!(job.next_line().await.unwrap().as_deref(), Some("got roads"));
        // The connection drops mid-job: the next read connects again from where it was.
        job.reader = None;
        assert_eq!(job.next_line().await.unwrap().as_deref(), Some("done"));
        assert_eq!(job.next_line().await.unwrap(), None);
        assert_eq!(job.ended().await.unwrap().code, Some(0));
    }

    #[tokio::test]
    #[ignore = "needs ssh, or scripts/fake-ssh-dir on PATH"]
    async fn a_job_takes_input_line_by_line_and_stops() {
        let id = format!("far-lines-{}", std::process::id());
        let mut job = start(
            &machine(),
            &here(),
            &id,
            "sh",
            &[
                "-c".into(),
                "while read l; do echo \"echo $l\"; done".into(),
            ],
            Input::Lines,
        )
        .await
        .unwrap();
        job.write_line("one").await.unwrap();
        assert_eq!(job.next_line().await.unwrap().as_deref(), Some("echo one"));
        job.writer = None;
        job.write_line("two").await.unwrap();
        assert_eq!(job.next_line().await.unwrap().as_deref(), Some("echo two"));
        job.stop().await;
    }
}
