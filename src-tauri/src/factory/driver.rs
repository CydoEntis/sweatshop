//! What happens to a job next. The order of the stations is here, in code with tests, not in
//! a prompt. Asked twice, it gives the same answer, which is how a job picks up again after a
//! crash or a usage limit: a station whose report was never written is asked for again.

use std::path::{Path, PathBuf};
use std::time::SystemTime;

use crate::factory::config::Config;
use crate::factory::git;
use crate::factory::job::{
    self, GATE, Job, Mark, NeedsHuman, Outcome, Reason, Risk, Stage, Verdict,
};
use crate::factory::pipeline::{Pipeline, Reviewer};
use crate::factory::prompts;
use crate::factory::shell;
use crate::factory::state::{self, Limits};
use crate::factory::tickets::Source;

#[derive(Clone, Debug, PartialEq)]
pub enum Role {
    /// Copies a Linear or Plane ticket in through the user's own connection to that tracker.
    Reader(String),
    Intake,
    Spec,
    Builder,
    Reviewer(String),
    Approver,
}

impl Role {
    /// The run by its station's name, as the floor shows it: Intake, Plan, Build, Review, Sign-off.
    pub fn words(&self) -> String {
        match self {
            Role::Reader(_) => "Intake, reading the ticket".into(),
            Role::Intake => "Intake".into(),
            Role::Spec => "Plan".into(),
            Role::Builder => "Build".into(),
            Role::Reviewer(name) => format!("Review, {name} reviewer"),
            Role::Approver => "Sign-off".into(),
        }
    }

    /// A short id for the run's record. These are older than the station names and live in run
    /// ids the service already keeps, so they stay as they were.
    pub fn id(&self) -> String {
        match self {
            Role::Reader(_) => "ticket-reader".into(),
            Role::Intake => "intake".into(),
            Role::Spec => "planner".into(),
            Role::Builder => "builder".into(),
            Role::Reviewer(name) => format!("review-{name}"),
            Role::Approver => "approver".into(),
        }
    }
}

/// One station's agent run.
#[derive(Clone, Debug, PartialEq)]
pub struct Task {
    pub role: Role,
    /// `<ticket> <role>`, as the floor names the run.
    pub label: String,
    pub cwd: PathBuf,
    pub prompt: String,
    /// Where the report goes, relative to the job folder; None for the ticket reader.
    pub writes: Option<String>,
    /// Commands the station may run on its own, besides reading git.
    pub commands: Vec<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Action {
    Agents(Vec<Task>),
    Gate,
    Publish,
    Finish,
    /// The job waits for the user.
    Ask(NeedsHuman),
    Finished(Option<Outcome>),
}

/// What the user may answer a job that waits on them, in order.
pub fn options(waiting: &NeedsHuman) -> Vec<(Stage, &'static str)> {
    let mut out = if waiting.reason == Reason::SpecApproval {
        vec![
            (Stage::Build, "Approve the plan"),
            (Stage::Spec, "Send the plan back"),
        ]
    } else {
        let label = match waiting.from {
            Stage::Intake => "Run intake again",
            Stage::Spec => "Write the plan again",
            _ => "Send it back to Build",
        };
        vec![(state::resume_targets(waiting)[0], label)]
    };
    out.push((Stage::Done, "Close the job"));
    out
}

pub struct Line<'a> {
    pub repo: &'a Path,
    pub cfg: &'a Config,
    pub pipeline: &'a Pipeline,
}

impl Line<'_> {
    fn limits(&self) -> Limits {
        Limits {
            round_cap: self.cfg.round_cap,
            pause_all: self.cfg.pause_all,
        }
    }

    fn task(
        &self,
        job: &Job,
        role: Role,
        cwd: &Path,
        prompt: String,
        writes: Option<String>,
    ) -> Task {
        let commands = if role == Role::Builder {
            self.cfg
                .checks
                .iter()
                .chain(&self.cfg.prepare)
                .cloned()
                .collect()
        } else {
            Vec::new()
        };
        Task {
            label: format!("{} {}", job.ticket.key, role.words()),
            role,
            cwd: cwd.to_path_buf(),
            prompt,
            writes,
            commands,
        }
    }

    fn park(&self, job_dir: &Path, note: String) -> Result<(), String> {
        state::move_to(job_dir, Stage::NeedsHuman, self.limits(), Some(note), false).map(drop)
    }

    fn worktree(job: &Job) -> Result<PathBuf, String> {
        job.worktree
            .as_deref()
            .map(PathBuf::from)
            .ok_or_else(|| "this job has no worktree".into())
    }

    /// The next thing to do for the job. An error means this job is stalled; the others go on.
    pub async fn advance(&self, job_dir: &Path) -> Result<Action, String> {
        touch_clock(job_dir)?;
        loop {
            let job = job::load(job_dir)?;
            if let Some(action) = self.step(job_dir, job).await? {
                return Ok(action);
            }
        }
    }

    /// One move: an action to take, or None when the job moved on its own.
    async fn step(&self, job_dir: &Path, job: Job) -> Result<Option<Action>, String> {
        let summary = |name: &str| job::summary(&job_dir.join(name));
        match job.stage {
            Stage::Done => {
                git::cleanup(self.repo, job_dir).await?;
                Ok(Some(Action::Finished(job.outcome)))
            }
            Stage::NeedsHuman => Ok(Some(Action::Ask(
                job.needs_human
                    .ok_or("job.json says it waits on you but not why")?,
            ))),
            Stage::Intake => {
                if !job_dir.join(job::ISSUE).is_file() {
                    if !Source::read_by_agent(&job.ticket.source) {
                        return Err("the job has no copy of its ticket".into());
                    }
                    let prompt = prompts::reader(&job, self.cfg);
                    return Ok(Some(Action::Agents(vec![self.task(
                        &job,
                        Role::Reader(job.ticket.source.clone()),
                        self.repo,
                        prompt,
                        None,
                    )])));
                }
                let out = job_dir.join(job::INTAKE);
                if !out.is_file() {
                    let prompt = prompts::intake(
                        &self.pipeline.intake,
                        job_dir,
                        &job,
                        &self.pipeline.flags(),
                    );
                    let task = self.task(
                        &job,
                        Role::Intake,
                        self.repo,
                        prompt,
                        Some(job::INTAKE.into()),
                    );
                    return Ok(Some(Action::Agents(vec![task])));
                }
                match job::read_verdict(&out)? {
                    Verdict::Pass => {
                        let (risk, flags) =
                            intake_lines(&std::fs::read_to_string(&out).unwrap_or_default())?;
                        let known = self.pipeline.flags();
                        let flags = flags.into_iter().filter(|f| known.contains(f)).collect();
                        state::set_intake(job_dir, risk, flags)?;
                        state::move_to(job_dir, Stage::Spec, self.limits(), None, false)?;
                    }
                    Verdict::Fail => {
                        state::move_to(job_dir, Stage::Done, self.limits(), None, false)?;
                    }
                    Verdict::Escalate => {
                        let note = summary(job::INTAKE).unwrap_or_else(|| {
                            "Intake has a question for the ticket's author.".into()
                        });
                        state::move_to(
                            job_dir,
                            Stage::NeedsHuman,
                            self.limits(),
                            Some(note),
                            false,
                        )?;
                    }
                }
                Ok(None)
            }
            Stage::Spec => {
                let out = job_dir.join(job::SPEC);
                if !out.is_file() {
                    let prompt = prompts::spec(&self.pipeline.spec, job_dir, &job);
                    let task =
                        self.task(&job, Role::Spec, self.repo, prompt, Some(job::SPEC.into()));
                    return Ok(Some(Action::Agents(vec![task])));
                }
                if job::read_verdict(&out)? != Verdict::Pass {
                    self.park(
                        job_dir,
                        summary(job::SPEC)
                            .unwrap_or_else(|| "Plan couldn't finish the plan.".into()),
                    )?;
                } else if job.risk == Some(Risk::High) || self.cfg.pause_all {
                    self.park(job_dir, "Approve the plan before the build starts.".into())?;
                } else {
                    state::move_to(job_dir, Stage::Build, self.limits(), None, false)?;
                }
                Ok(None)
            }
            Stage::Build => self.build(job_dir, job).await,
            Stage::Review => self.review(job_dir, job).await,
            Stage::Approve => {
                let out = job.round_file(job::DECISION);
                if !job_dir.join(&out).is_file() {
                    let base = git::base_branch(self.repo, self.cfg).await?;
                    let prompt = prompts::approver(&self.pipeline.approve, job_dir, &job, &base);
                    let task = self.task(
                        &job,
                        Role::Approver,
                        &Self::worktree(&job)?,
                        prompt,
                        Some(out),
                    );
                    return Ok(Some(Action::Agents(vec![task])));
                }
                if job::read_verdict(&job_dir.join(&out))? == Verdict::Pass {
                    return Ok(Some(Action::Finish));
                }
                self.park(
                    job_dir,
                    summary(&out).unwrap_or_else(|| "Sign-off has a decision for you.".into()),
                )?;
                Ok(None)
            }
        }
    }

    async fn build(&self, job_dir: &Path, job: Job) -> Result<Option<Action>, String> {
        if !job
            .worktree
            .as_deref()
            .is_some_and(|w| Path::new(w).is_dir())
        {
            git::ensure_worktree(self.repo, self.cfg, job_dir, &job).await?;
            return Ok(None);
        }
        let out = job.round_file(job::BUILD);
        if !job_dir.join(&out).is_file() {
            let prompt = prompts::builder(&self.pipeline.build, job_dir, &job);
            let task = self.task(
                &job,
                Role::Builder,
                &Self::worktree(&job)?,
                prompt,
                Some(out),
            );
            return Ok(Some(Action::Agents(vec![task])));
        }
        let checks = job_dir.join(job.round_file(job::CHECKS));
        let checks_say = job::summary(&checks).unwrap_or_default();
        let cap = self.cfg.round_cap;
        if job::read_verdict(&job_dir.join(&out))? != Verdict::Pass {
            self.park(
                job_dir,
                job::summary(&job_dir.join(&out))
                    .unwrap_or_else(|| "Build couldn't finish.".into()),
            )?;
            return Ok(None);
        }
        match job.mark(GATE) {
            None | Some(Mark::Running) => return Ok(Some(Action::Gate)),
            Some(Mark::Pass) if !git::published(&job).await? => return Ok(Some(Action::Publish)),
            Some(Mark::Pass) => {
                state::move_to(job_dir, Stage::Review, self.limits(), None, false).map(drop)?
            }
            Some(Mark::Fail) if state::fix_round_left(&job, cap) => {
                state::move_to(job_dir, Stage::Build, self.limits(), None, false).map(drop)?;
            }
            Some(Mark::Fail) => self.park(
                job_dir,
                format!("The checks still fail after {cap} fix rounds. {checks_say}")
                    .trim()
                    .to_owned(),
            )?,
            Some(Mark::Escalate) => self.park(
                job_dir,
                if checks_say.is_empty() {
                    "The checks stopped this change.".into()
                } else {
                    checks_say
                },
            )?,
        }
        Ok(None)
    }

    async fn review(&self, job_dir: &Path, job: Job) -> Result<Option<Action>, String> {
        let required: Vec<&Reviewer> = self.pipeline.reviewers_for(&job.flags).collect();
        let mut waiting = Vec::new();
        for reviewer in &required {
            if !matches!(job.mark(&reviewer.name), None | Some(Mark::Running)) {
                continue;
            }
            let file = job.round_file(&format!("review-{}.md", reviewer.name));
            let done = job_dir.join(&file).is_file();
            state::record(job_dir, &reviewer.name, !done)?;
            if !done {
                waiting.push((*reviewer, file));
            }
        }
        if !waiting.is_empty() {
            let base = git::base_branch(self.repo, self.cfg).await?;
            let worktree = Self::worktree(&job)?;
            let tasks = waiting
                .into_iter()
                .map(|(r, file)| {
                    let prompt = prompts::reviewer(&r.agent, &r.name, job_dir, &job, &base);
                    self.task(
                        &job,
                        Role::Reviewer(r.name.clone()),
                        &worktree,
                        prompt,
                        Some(file),
                    )
                })
                .collect();
            return Ok(Some(Action::Agents(tasks)));
        }
        let job = job::load(job_dir)?;
        let worktree = Self::worktree(&job)?;
        if !shell::git(&worktree, &["status", "--porcelain"])
            .await?
            .is_empty()
            || !git::published(&job).await?
        {
            return Err(format!(
                "the worktree changed during review; reviewers must change nothing. Put {} back to the pushed commit, then try again",
                worktree.display()
            ));
        }
        let results: Vec<(&str, Mark)> = required
            .iter()
            .map(|r| (r.name.as_str(), job.mark(&r.name).unwrap_or(Mark::Running)))
            .collect();
        let not_passed: Vec<&str> = results
            .iter()
            .filter(|(_, m)| *m != Mark::Pass)
            .map(|(n, _)| *n)
            .collect();
        let cap = self.cfg.round_cap;
        if let Some((name, _)) = results.iter().find(|(_, m)| *m == Mark::Escalate) {
            let file = job.round_file(&format!("review-{name}.md"));
            let note = job::summary(&job_dir.join(file))
                .unwrap_or_else(|| format!("The {name} reviewer has a question for you."));
            self.park(job_dir, note)?;
        } else if !not_passed.is_empty() && state::fix_round_left(&job, cap) {
            state::move_to(job_dir, Stage::Build, self.limits(), None, false)?;
        } else if !not_passed.is_empty() {
            self.park(
                job_dir,
                format!(
                    "Reviewers still fail after {cap} fix rounds: {}.",
                    not_passed.join(", ")
                ),
            )?;
        } else {
            state::move_to(job_dir, Stage::Approve, self.limits(), None, false)?;
        }
        Ok(None)
    }
}

/// The `risk:` and `flags:` lines of an intake report.
fn intake_lines(text: &str) -> Result<(Risk, Vec<String>), String> {
    let value = |name: &str| {
        text.lines().find_map(|l| {
            let (key, rest) = l.trim().split_once(':')?;
            (key.trim().trim_matches('*').eq_ignore_ascii_case(name))
                .then(|| rest.trim().trim_matches('*').trim().to_lowercase())
        })
    };
    let risk = match value("risk").as_deref() {
        Some("low") => Risk::Low,
        Some("medium") => Risk::Medium,
        Some("high") => Risk::High,
        _ => return Err("the intake report has no `risk: low|medium|high` line".into()),
    };
    let flags = value("flags")
        .unwrap_or_default()
        .split([',', ' '])
        .map(|f| f.trim().to_owned())
        .filter(|f| job::plain_name(f))
        .collect();
    Ok((risk, flags))
}

/// The job's clock: time since its ticket came in, while it is being worked.
fn touch_clock(job_dir: &Path) -> Result<(), String> {
    let job = job::load(job_dir)?;
    if matches!(job.stage, Stage::NeedsHuman | Stage::Done) {
        return Ok(());
    }
    let Ok(Ok(age)) = std::fs::metadata(job_dir.join(job::ISSUE))
        .and_then(|m| m.modified())
        .map(|t| SystemTime::now().duration_since(t))
    else {
        return Ok(());
    };
    state::update(job_dir, |j| j.elapsed_s = age.as_secs() as f64).map(drop)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn intake_lines_give_risk_and_flags() {
        let (risk, flags) = intake_lines("pass\nok\nRisk: High\nflags: ui, security").unwrap();
        assert_eq!(risk, Risk::High);
        assert_eq!(flags, ["ui", "security"]);
        assert_eq!(
            intake_lines("pass\nok\n**risk:** low\nflags:").unwrap().1,
            Vec::<String>::new()
        );
        assert!(intake_lines("pass\nok").is_err());
    }

    #[test]
    fn a_waiting_job_offers_its_way_on() {
        let waiting = NeedsHuman {
            from: Stage::Spec,
            reason: Reason::SpecApproval,
            note: None,
        };
        let labels: Vec<&str> = options(&waiting).iter().map(|(_, l)| *l).collect();
        assert_eq!(
            labels,
            ["Approve the plan", "Send the plan back", "Close the job"]
        );
        let capped = NeedsHuman {
            from: Stage::Review,
            reason: Reason::RoundCap,
            note: None,
        };
        assert_eq!(options(&capped)[0], (Stage::Build, "Send it back to Build"));
    }
}
