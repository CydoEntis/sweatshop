//! The only writer of `job.json`. Every change to a job goes through here, and a move the
//! factory's rules don't list is refused with the job left as it was. The rules are Maiker
//! Factory's, so a job moves the same way whichever of the two works it.

use std::fs;
use std::path::{Path, PathBuf};

use crate::factory::job::{
    self, DECISION, GATE, INTAKE, Job, Mark, NeedsHuman, Outcome, Reason, Risk, SPEC, Stage,
    Ticket, Verdict,
};

const SLUG_CHARS: usize = 40;

/// What a move needs from the repository's settings.
#[derive(Clone, Copy, Debug)]
pub struct Limits {
    pub round_cap: u32,
    /// Every job waits for the user to approve its spec, not only high-risk ones.
    pub pause_all: bool,
}

fn need(job_dir: &Path, name: &str, wanted: &[Verdict]) -> Result<(), String> {
    let got = job::read_verdict(&job_dir.join(name))?;
    if wanted.contains(&got) {
        Ok(())
    } else {
        Err(format!("{name} says {got:?}; this move needs {wanted:?}").to_lowercase())
    }
}

fn park(job: &mut Job, reason: Reason, note: Option<String>) {
    job.needs_human = Some(NeedsHuman {
        from: job.stage,
        reason,
        note,
    });
}

/// Each entry into build is a new round, unless the current round is still empty.
fn enter_build(job: &mut Job) {
    if job.rounds.last().is_none_or(|r| !r.is_empty()) {
        job.rounds.push(Default::default());
    }
}

pub fn fix_round_left(job: &Job, cap: u32) -> bool {
    job.rounds.len().saturating_sub(1) < cap as usize
}

fn pauses(job: &Job, limits: Limits) -> bool {
    job.risk == Some(Risk::High) || limits.pause_all
}

/// The current round's reviewer results, once every reviewer has finished.
fn reviews(job: &Job) -> Result<Vec<(String, Mark)>, String> {
    let results: Vec<(String, Mark)> = job
        .current_round()
        .into_iter()
        .flatten()
        .filter(|(k, _)| k.as_str() != GATE)
        .map(|(k, v)| (k.clone(), *v))
        .collect();
    if results.is_empty() {
        return Err("no review results are recorded for this round".into());
    }
    let running: Vec<&str> = results
        .iter()
        .filter(|(_, v)| *v == Mark::Running)
        .map(|(k, _)| k.as_str())
        .collect();
    if !running.is_empty() {
        return Err(format!("reviewers still running: {}", running.join(", ")));
    }
    Ok(results)
}

fn any(results: &[(String, Mark)], mark: Mark) -> bool {
    results.iter().any(|(_, v)| *v == mark)
}

/// Checks one move and changes the job to match; anything not listed is illegal.
fn apply(
    job: &mut Job,
    job_dir: &Path,
    to: Stage,
    limits: Limits,
    note: Option<String>,
    merged: bool,
) -> Result<(), String> {
    use Stage::*;
    let build_file = job.round_file(job::BUILD);
    let decision_file = job.round_file(DECISION);
    match (job.stage, to) {
        (Intake, Spec) => {
            need(job_dir, INTAKE, &[Verdict::Pass])?;
            if job.risk.is_none() {
                return Err("risk is not set".into());
            }
        }
        (Intake, Done) => {
            need(job_dir, INTAKE, &[Verdict::Fail])?;
            job.outcome = Some(Outcome::Rejected);
        }
        (Intake, NeedsHuman) => {
            need(job_dir, INTAKE, &[Verdict::Escalate])?;
            park(job, Reason::Escalated, note);
        }
        (Spec, Build) => {
            need(job_dir, SPEC, &[Verdict::Pass])?;
            if pauses(job, limits) {
                return Err("this job waits for the user to approve its plan".into());
            }
            enter_build(job);
        }
        (Spec, NeedsHuman) => {
            if job::read_verdict(&job_dir.join(SPEC))? != Verdict::Pass {
                park(job, Reason::Escalated, note);
            } else if pauses(job, limits) {
                park(job, Reason::SpecApproval, note);
            } else {
                return Err("the spec passed and this job doesn't wait: move it to build".into());
            }
        }
        (Build, Review) => {
            need(job_dir, &build_file, &[Verdict::Pass])?;
            if job.pr.is_none() || job.branch.is_none() {
                return Err("pr and branch must be set before review".into());
            }
            if job.mark(GATE) != Some(Mark::Pass) {
                return Err("the checks haven't passed in this round".into());
            }
        }
        (Build, Build) => {
            if job.mark(GATE) != Some(Mark::Fail) {
                return Err("a new build round starts only after the checks fail".into());
            }
            if !fix_round_left(job, limits.round_cap) {
                return Err("no fix round is left: the job needs the user".into());
            }
            enter_build(job);
        }
        (Build, NeedsHuman) => {
            let gate = job.mark(GATE);
            if job::read_verdict(&job_dir.join(&build_file))? != Verdict::Pass
                || gate == Some(Mark::Escalate)
            {
                park(job, Reason::Escalated, note);
            } else if gate == Some(Mark::Fail) && !fix_round_left(job, limits.round_cap) {
                park(job, Reason::RoundCap, note);
            } else {
                return Err("nothing in this round needs the user".into());
            }
        }
        (Review, Approve) => {
            let results = reviews(job)?;
            if !results.iter().any(|(k, _)| k == "code") {
                return Err("the code reviewer hasn't run in this round".into());
            }
            let failed: Vec<&str> = results
                .iter()
                .filter(|(_, v)| *v != Mark::Pass)
                .map(|(k, _)| k.as_str())
                .collect();
            if !failed.is_empty() {
                return Err(format!("reviewers didn't pass: {}", failed.join(", ")));
            }
        }
        (Review, Build) => {
            let results = reviews(job)?;
            if any(&results, Mark::Escalate) {
                return Err("a reviewer escalated: the job needs the user".into());
            }
            if !any(&results, Mark::Fail) {
                return Err("no reviewer failed: move the job to approve".into());
            }
            if !fix_round_left(job, limits.round_cap) {
                return Err("no fix round is left: the job needs the user".into());
            }
            enter_build(job);
        }
        (Review, NeedsHuman) => {
            let results = reviews(job)?;
            if any(&results, Mark::Escalate) {
                park(job, Reason::Escalated, note);
            } else if any(&results, Mark::Fail) && !fix_round_left(job, limits.round_cap) {
                park(job, Reason::RoundCap, note);
            } else {
                return Err("nothing in this round needs the user".into());
            }
        }
        (Approve, Done) => {
            need(job_dir, &decision_file, &[Verdict::Pass])?;
            job.outcome = Some(if merged {
                if !job.auto_merge {
                    return Err("auto-merge is off for this job; the user merges".into());
                }
                if job.risk == Some(Risk::High) {
                    return Err("a high-risk job is never merged by itself".into());
                }
                Outcome::Merged
            } else {
                Outcome::Ready
            });
        }
        (Approve, NeedsHuman) => {
            need(job_dir, &decision_file, &[Verdict::Fail, Verdict::Escalate])?;
            park(job, Reason::Escalated, note);
        }
        (NeedsHuman, _) => {
            return Err("a job leaves needs-human only when the user decides".into());
        }
        (from, to) => {
            return Err(format!("illegal move: {} -> {}", from.name(), to.name()));
        }
    }
    if merged && (job.stage, to) != (Approve, Done) {
        return Err("merged applies only to approve -> done".into());
    }
    job.stage = to;
    Ok(())
}

/// Makes one legal move, or refuses and changes nothing.
pub fn move_to(
    job_dir: &Path,
    to: Stage,
    limits: Limits,
    note: Option<String>,
    merged: bool,
) -> Result<Job, String> {
    let mut job = job::load(job_dir)?;
    apply(&mut job, job_dir, to, limits, note, merged)?;
    job::save(job_dir, &mut job)?;
    Ok(job)
}

fn resume_to(from: Stage) -> Stage {
    match from {
        Stage::Intake => Stage::Intake,
        Stage::Spec => Stage::Spec,
        _ => Stage::Build,
    }
}

/// Where a waiting job can go on the user's word.
pub fn resume_targets(waiting: &NeedsHuman) -> Vec<Stage> {
    let mut targets = vec![resume_to(waiting.from)];
    if waiting.reason == Reason::SpecApproval {
        targets.push(Stage::Build);
    }
    targets.push(Stage::Done);
    targets
}

/// Takes a job out of needs-human. Only the user's decision calls this.
pub fn resume(job_dir: &Path, to: Stage) -> Result<Job, String> {
    let mut job = job::load(job_dir)?;
    let Some(waiting) = job
        .needs_human
        .clone()
        .filter(|_| job.stage == Stage::NeedsHuman)
    else {
        return Err(format!(
            "only a job waiting on you can go on; this one is in {}",
            job.stage.name()
        ));
    };
    if !resume_targets(&waiting).contains(&to) {
        return Err(format!("this job can't go on to {}", to.name()));
    }
    match to {
        Stage::Build => enter_build(&mut job),
        Stage::Done => job.outcome = Some(Outcome::Closed),
        _ => {}
    }
    job.needs_human = None;
    job.stage = to;
    job::save(job_dir, &mut job)?;
    Ok(job)
}

/// Parks a job whose ticket couldn't be read, so the user can paste it in.
pub fn park_unread(job_dir: &Path, note: String) -> Result<Job, String> {
    let mut job = job::load(job_dir)?;
    if job.stage != Stage::Intake || job_dir.join(job::ISSUE).is_file() {
        return Err("only a job still waiting for its ticket can ask for it".into());
    }
    park(&mut job, Reason::Escalated, Some(note));
    job.stage = Stage::NeedsHuman;
    job::save(job_dir, &mut job)?;
    Ok(job)
}

pub fn slug(title: &str) -> String {
    let mut out = String::new();
    for c in title.to_lowercase().chars() {
        if c.is_ascii_lowercase() || c.is_ascii_digit() {
            out.push(c);
        } else if !out.ends_with('-') {
            out.push('-');
        }
    }
    let cut: String = out.trim_matches('-').chars().take(SLUG_CHARS).collect();
    let cut = cut.trim_matches('-');
    if cut.is_empty() {
        "job".into()
    } else {
        cut.into()
    }
}

fn number_of(name: &str) -> Option<u32> {
    let (digits, _) = name.split_once('-')?;
    digits
        .parse()
        .ok()
        .filter(|_| digits.chars().all(|c| c.is_ascii_digit()))
}

/// Creates the next job folder, at intake. Refuses a ticket that already has a job.
pub fn init(jobs_dir: &Path, title: &str, ticket: Ticket) -> Result<PathBuf, String> {
    let made = |e: std::io::Error| format!("couldn't make {}: {e}", jobs_dir.display());
    fs::create_dir_all(jobs_dir).map_err(made)?;
    loop {
        let mut highest = 0;
        for entry in fs::read_dir(jobs_dir).map_err(made)?.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            let Some(n) = number_of(&name) else { continue };
            highest = highest.max(n);
            // A broken job stalls itself; it mustn't block new ones.
            if let Ok(other) = job::load(&entry.path())
                && (other.ticket.source == ticket.source && other.ticket.key == ticket.key)
            {
                return Err(format!(
                    "{} {} already has a job: {name}",
                    ticket.source, ticket.key
                ));
            }
        }
        let id = format!("{:03}", highest + 1);
        let slug = slug(title);
        let dir = jobs_dir.join(format!("{id}-{slug}"));
        match fs::create_dir(&dir) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(made(e)),
        }
        let mut new = Job {
            schema: job::SCHEMA,
            id,
            slug,
            title: title.to_owned(),
            ticket,
            stage: Stage::Intake,
            risk: None,
            flags: Vec::new(),
            auto_merge: false,
            pr: None,
            branch: None,
            worktree: None,
            rounds: Vec::new(),
            tokens: 0,
            elapsed_s: 0.0,
            needs_human: None,
            outcome: None,
            files: Vec::new(),
        };
        job::save(&dir, &mut new)?;
        return Ok(dir);
    }
}

/// Changes a job in place and saves it.
pub fn update(job_dir: &Path, change: impl FnOnce(&mut Job)) -> Result<Job, String> {
    let mut job = job::load(job_dir)?;
    change(&mut job);
    job::save(job_dir, &mut job)?;
    Ok(job)
}

/// Risk and flags are set only during intake, so a later stage can't lower the risk to skip
/// the pause.
pub fn set_intake(job_dir: &Path, risk: Risk, flags: Vec<String>) -> Result<Job, String> {
    let mut job = job::load(job_dir)?;
    if job.stage != Stage::Intake {
        return Err(format!(
            "risk is set only during intake; this job is in {}",
            job.stage.name()
        ));
    }
    job.risk = Some(risk);
    job.flags = flags;
    job::save(job_dir, &mut job)?;
    Ok(job)
}

/// Copies the gate's or a reviewer's verdict from its round file into the current round.
pub fn record(job_dir: &Path, name: &str, running: bool) -> Result<Job, String> {
    let mut job = job::load(job_dir)?;
    let (stage, file) = if name == GATE {
        (Stage::Build, job::CHECKS.to_owned())
    } else if job::plain_name(name) {
        (Stage::Review, format!("review-{name}.md"))
    } else {
        return Err(format!("{name:?} isn't a reviewer name"));
    };
    if job.stage != stage {
        return Err(format!(
            "{name} is recorded during {}; this job is in {}",
            stage.name(),
            job.stage.name()
        ));
    }
    let mark = if running {
        Mark::Running
    } else {
        job::read_verdict(&job_dir.join(job.round_file(&file)))?.into()
    };
    let Some(round) = job.rounds.last_mut() else {
        return Err("this job has no round to record in".into());
    };
    round.insert(name.to_owned(), mark);
    job::save(job_dir, &mut job)?;
    Ok(job)
}

#[cfg(test)]
pub mod tests {
    use super::*;

    pub fn temp(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("sweatshop-factory-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    pub fn ticket(key: &str) -> Ticket {
        Ticket {
            source: "files".into(),
            key: key.into(),
            url: None,
        }
    }

    pub fn write(dir: &Path, name: &str, text: &str) {
        let path = dir.join(name);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }

    const LIMITS: Limits = Limits {
        round_cap: 2,
        pause_all: false,
    };

    fn at_build(name: &str) -> PathBuf {
        let jobs = temp(name);
        let dir = init(&jobs, "Fix the login", ticket("T-1")).unwrap();
        write(&dir, INTAKE, "pass\nok\nrisk: low\nflags:");
        set_intake(&dir, Risk::Low, vec![]).unwrap();
        move_to(&dir, Stage::Spec, LIMITS, None, false).unwrap();
        write(&dir, SPEC, "pass\nspec");
        move_to(&dir, Stage::Build, LIMITS, None, false).unwrap();
        dir
    }

    #[test]
    fn new_jobs_count_up_and_refuse_a_taken_ticket() {
        let jobs = temp("init");
        let a = init(&jobs, "Add Dark Mode!", ticket("T-1")).unwrap();
        assert!(a.ends_with("001-add-dark-mode"));
        let b = init(&jobs, "", ticket("T-2")).unwrap();
        assert!(b.ends_with("002-job"));
        assert!(
            init(&jobs, "again", ticket("T-1"))
                .unwrap_err()
                .contains("already has a job")
        );
    }

    #[test]
    fn a_job_runs_the_whole_line() {
        let dir = at_build("line");
        let job = job::load(&dir).unwrap();
        assert_eq!((job.stage, job.rounds.len()), (Stage::Build, 1));
        write(&dir, "round-1/build.md", "pass\nbuilt");
        write(&dir, "round-1/checks.md", "pass\nall green");
        record(&dir, GATE, false).unwrap();
        // Review waits for the pull request.
        assert!(move_to(&dir, Stage::Review, LIMITS, None, false).is_err());
        update(&dir, |j| {
            j.pr = Some(7);
            j.branch = Some("factory/001".into());
        })
        .unwrap();
        move_to(&dir, Stage::Review, LIMITS, None, false).unwrap();
        record(&dir, "code", true).unwrap();
        assert!(move_to(&dir, Stage::Approve, LIMITS, None, false).is_err());
        write(&dir, "round-1/review-code.md", "pass\nfine");
        record(&dir, "code", false).unwrap();
        move_to(&dir, Stage::Approve, LIMITS, None, false).unwrap();
        write(&dir, "round-1/decision.md", "pass\nship it");
        assert!(move_to(&dir, Stage::Done, LIMITS, None, true).is_err());
        let done = move_to(&dir, Stage::Done, LIMITS, None, false).unwrap();
        assert_eq!(done.outcome, Some(Outcome::Ready));
        assert!(done.files.contains(&"round-1/review-code.md".to_owned()));
    }

    #[test]
    fn failed_checks_get_two_fix_rounds_then_the_user() {
        let dir = at_build("cap");
        for round in 1..=3 {
            write(&dir, &format!("round-{round}/build.md"), "pass\nbuilt");
            write(&dir, &format!("round-{round}/checks.md"), "fail\nred");
            record(&dir, GATE, false).unwrap();
            if round < 3 {
                move_to(&dir, Stage::Build, LIMITS, None, false).unwrap();
            }
        }
        assert!(move_to(&dir, Stage::Build, LIMITS, None, false).is_err());
        let job = move_to(
            &dir,
            Stage::NeedsHuman,
            LIMITS,
            Some("still red".into()),
            false,
        )
        .unwrap();
        let waiting = job.needs_human.unwrap();
        assert_eq!(waiting.reason, Reason::RoundCap);
        assert_eq!(resume_targets(&waiting), vec![Stage::Build, Stage::Done]);
    }

    #[test]
    fn high_risk_waits_for_the_spec_to_be_approved() {
        let jobs = temp("pause");
        let dir = init(&jobs, "Payments", ticket("T-9")).unwrap();
        write(&dir, INTAKE, "pass\nok");
        set_intake(&dir, Risk::High, vec!["security".into()]).unwrap();
        move_to(&dir, Stage::Spec, LIMITS, None, false).unwrap();
        assert!(set_intake(&dir, Risk::Low, vec![]).is_err());
        write(&dir, SPEC, "pass\nspec");
        assert!(move_to(&dir, Stage::Build, LIMITS, None, false).is_err());
        let job = move_to(&dir, Stage::NeedsHuman, LIMITS, None, false).unwrap();
        assert_eq!(
            job.needs_human.as_ref().unwrap().reason,
            Reason::SpecApproval
        );
        assert!(move_to(&dir, Stage::Build, LIMITS, None, false).is_err());
        let job = resume(&dir, Stage::Build).unwrap();
        assert_eq!(
            (job.stage, job.rounds.len(), job.needs_human),
            (Stage::Build, 1, None)
        );
    }

    #[test]
    fn a_rejected_ticket_is_done_and_a_closed_one_too() {
        let jobs = temp("reject");
        let dir = init(&jobs, "Nope", ticket("T-3")).unwrap();
        write(&dir, INTAKE, "fail\nnot code");
        assert_eq!(
            move_to(&dir, Stage::Done, LIMITS, None, false)
                .unwrap()
                .outcome,
            Some(Outcome::Rejected)
        );
        let other = init(&jobs, "Unread", ticket("T-4")).unwrap();
        park_unread(&other, "couldn't read it".into()).unwrap();
        let job = resume(&other, Stage::Done).unwrap();
        assert_eq!(job.outcome, Some(Outcome::Closed));
    }

    #[test]
    fn slugs_are_short_and_plain() {
        assert_eq!(slug("  Fix: the LOGIN page!! "), "fix-the-login-page");
        assert_eq!(slug("ü"), "job");
        assert!(slug(&"word ".repeat(20)).len() <= SLUG_CHARS);
    }
}
