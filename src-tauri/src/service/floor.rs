//! The factory's stations run as the service's own jobs, so the window can follow a station
//! like any chat. Each station gets only the tools its job needs: reviewers and planners read,
//! the builder edits its worktree and runs the commands the user allowed, and the ticket
//! reader gets nothing but the read tools of the user's tracker connection.

use std::sync::Arc;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};

use serde_json::json;

use crate::agents::claude;
use crate::agents::events::{PermissionMode, Sink, WorkEvent, finish};
use crate::agents::run::Guard;
use crate::factory::driver::{Role, Task};
use crate::factory::runner::{StationRun, Stations};
use crate::factory::settings::{self, RepoSettings};
use crate::factory::tickets::tracker_read_tools;
use crate::service::{Order, Provider, RecordSink, Shared};

const READ_GIT: [&str; 6] = [
    "Bash(git diff:*)",
    "Bash(git log:*)",
    "Bash(git show:*)",
    "Bash(git status:*)",
    "Bash(git grep:*)",
    "Bash(git blame:*)",
];
const READ_TOOLS: [&str; 4] = ["Read", "Grep", "Glob", "Bash"];
const BUILD_TOOLS: [&str; 6] = ["Read", "Grep", "Glob", "Bash", "Edit", "Write"];

pub struct Floor {
    pub shared: Arc<Shared>,
}

/// A command as a rule Claude Code allows without asking: the command and anything after it.
fn command_rule(command: &str) -> String {
    if command.contains('(') {
        command.to_owned()
    } else {
        format!("Bash({}:*)", command.trim())
    }
}

fn strings(list: &[&str]) -> Vec<String> {
    list.iter().map(|s| (*s).to_owned()).collect()
}

impl Floor {
    async fn guard(
        &self,
        task: &Task,
        repo: &RepoSettings,
    ) -> Result<(Guard, PermissionMode), String> {
        Ok(match &task.role {
            Role::Reader(tracker) => {
                let allow = if repo.provider == Provider::Claude {
                    let tools = claude::mcp_tools(&task.cwd.to_string_lossy()).await?;
                    let found = tracker_read_tools(&tools, tracker);
                    if found.is_empty() {
                        return Err(format!(
                            "Claude Code has no {tracker} connection in this folder. Connect {tracker} in Claude Code, or paste the ticket's text."
                        ));
                    }
                    found
                } else {
                    Vec::new()
                };
                (
                    Guard {
                        tools: Vec::new(),
                        allow,
                        mcp: true,
                    },
                    PermissionMode::Guarded,
                )
            }
            Role::Builder => {
                let mut allow = strings(&READ_GIT);
                allow.extend(
                    task.commands
                        .iter()
                        .chain(&repo.allow)
                        .map(|c| command_rule(c)),
                );
                (
                    Guard {
                        tools: strings(&BUILD_TOOLS),
                        allow,
                        mcp: false,
                    },
                    PermissionMode::AcceptEdits,
                )
            }
            _ => (
                Guard {
                    tools: strings(&READ_TOOLS),
                    allow: strings(&READ_GIT),
                    mcp: false,
                },
                PermissionMode::Guarded,
            ),
        })
    }

    async fn station(
        &self,
        task: &Task,
        run_id: &str,
        repo: &RepoSettings,
    ) -> Result<StationRun, String> {
        let (guard, mode) = self.guard(task, repo).await?;
        let sandbox = settings::floor(&self.shared.dir)?.sandbox;
        let order = json!({
            "jobId": run_id,
            "folder": task.cwd.to_string_lossy(),
            "prompt": task.prompt,
            "model": repo.model,
            "effort": repo.effort,
            "permissionMode": mode,
            "guard": guard,
            "sandbox": sandbox,
        });
        let order = Order::parse(repo.provider, order)?;
        let mut control = self.shared.cancels.register(run_id)?;
        if let Err(e) = self.shared.begin(run_id) {
            self.shared.cancels.finish(run_id);
            return Err(e);
        }
        let sink = Capture {
            record: RecordSink {
                shared: self.shared.clone(),
                job_id: run_id.to_owned(),
            },
            text: Mutex::new(String::new()),
            error: Mutex::new(None),
            tokens: AtomicU64::new(0),
        };
        let outcome = order.execute(&sink, &mut control).await;
        self.shared.cancels.finish(run_id);
        let failed = outcome.as_ref().err().cloned();
        let _ = finish(&sink.record, outcome);
        self.shared.end(run_id);
        let text = sink.text.into_inner().unwrap_or_else(|e| e.into_inner());
        let error = failed.or_else(|| sink.error.into_inner().unwrap_or_else(|e| e.into_inner()));
        let report = match error {
            Some(e) if text.trim().is_empty() => Err(e),
            _ => Ok(text),
        };
        Ok(StationRun {
            report,
            tokens: sink.tokens.load(Ordering::SeqCst),
        })
    }
}

impl Stations for Floor {
    async fn run(&self, task: &Task, run_id: &str, repo: &RepoSettings) -> StationRun {
        self.station(task, run_id, repo)
            .await
            .unwrap_or_else(|e| StationRun {
                report: Err(e),
                tokens: 0,
            })
    }
}

/// Records the station's events as usual, and keeps its last message and token count.
struct Capture {
    record: RecordSink,
    text: Mutex<String>,
    error: Mutex<Option<String>>,
    tokens: AtomicU64,
}

impl Sink for Capture {
    fn emit(&self, event: WorkEvent) -> Result<(), String> {
        match &event {
            WorkEvent::Paragraph => self.text.lock().unwrap_or_else(|e| e.into_inner()).clear(),
            WorkEvent::Text { text } => self
                .text
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .push_str(text),
            WorkEvent::Usage { tokens, .. } => self.tokens.store(*tokens, Ordering::SeqCst),
            WorkEvent::Error { message } => {
                *self.error.lock().unwrap_or_else(|e| e.into_inner()) = Some(message.clone());
            }
            _ => {}
        }
        self.record.emit(event)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::factory::forge::{Forge, Issue, PullRequest};
    use crate::factory::git::tests::repo_with_origin;
    use crate::factory::job::{self, Stage};
    use crate::factory::runner::Factory;
    use crate::factory::settings;
    use crate::factory::state::tests::{temp, write};
    use std::path::Path;

    struct NoHub;

    impl Forge for NoHub {
        async fn pr_for_branch(&self, _: &Path, _: &str) -> Result<Option<u64>, String> {
            Ok(None)
        }
        async fn open_draft(&self, _: &Path, _: PullRequest<'_>) -> Result<u64, String> {
            Ok(1)
        }
        async fn mark_ready(&self, _: &Path, _: u64) -> Result<(), String> {
            Ok(())
        }
        async fn issue(&self, _: &Path, _: u64) -> Result<Issue, String> {
            Err("no GitHub here".into())
        }
    }

    /// The whole line with the real Claude Code on a small model. It spends a little of the
    /// user's usage, so it runs only when asked: `cargo test live_line -- --ignored`.
    #[tokio::test]
    #[ignore = "runs Claude Code for real"]
    async fn live_line() {
        let repo = repo_with_origin("live-line").await;
        write(
            &repo,
            ".factory/local.json",
            r#"{"tracker":"files","checks":["grep -q hello greeting.txt"]}"#,
        );
        write(
            &repo,
            ".factory/tickets/T-1.md",
            "# Add a greeting file\n\nAdd greeting.txt at the top of the repo containing the single line: hello factory",
        );
        crate::factory::git::ensure_ignored(&repo).await.unwrap();
        let data = temp("live-line-data");
        let repo_settings = RepoSettings {
            path: repo.to_string_lossy().into_owned(),
            provider: Provider::Claude,
            model: Some("haiku".into()),
            effort: None,
            allow: vec![],
        };
        settings::save_repo(&data, repo_settings.clone()).unwrap();
        let shared = Arc::new(Shared::new(data.clone()));
        let floor = Factory::new(data, Floor { shared }, NoHub);
        let job_dir = floor.hand_in(&repo, "T-1", false).await.remove(0).unwrap();
        let worked = floor.work_job(&repo_settings, &job_dir).await;
        let job = job::load(&job_dir).unwrap();
        let notes = settings::notes(&job_dir);
        assert_eq!(job.stage, Stage::Done, "{job:?} {notes:?} {worked:?}");
        let log = crate::factory::shell::git(
            &repo,
            &[
                "show",
                "origin/factory/001-add-a-greeting-file:greeting.txt",
            ],
        )
        .await
        .unwrap();
        assert!(log.contains("hello factory"));
    }

    #[test]
    fn commands_become_rules() {
        assert_eq!(command_rule("pnpm test"), "Bash(pnpm test:*)");
        assert_eq!(command_rule("Bash(make:*)"), "Bash(make:*)");
    }
}
