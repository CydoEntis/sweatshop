//! One factory job: its `job.json`, the step files its stations wrote, and their verdicts.
//!
//! `job.json` is Maiker Factory's public contract (schema 1). The plugin, its board and
//! Sweatshop read each other's jobs, so the shape only changes with a schema bump.

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};

pub const SCHEMA: u32 = 1;
pub const JOB_FILE: &str = "job.json";
pub const ISSUE: &str = "issue.md";
pub const FEEDBACK: &str = "feedback.md";
pub const INTAKE: &str = "intake.md";
pub const SPEC: &str = "spec.md";
pub const BUILD: &str = "build.md";
pub const CHECKS: &str = "checks.md";
pub const DECISION: &str = "decision.md";
/// The name a round uses for the checks, beside the reviewers' names.
pub const GATE: &str = "gate";
/// A step file's one-sentence summary is cut to this many characters.
const SUMMARY_CHARS: usize = 300;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Stage {
    Intake,
    Spec,
    Build,
    Review,
    Approve,
    NeedsHuman,
    Done,
}

impl Stage {
    pub fn name(self) -> &'static str {
        match self {
            Stage::Intake => "intake",
            Stage::Spec => "spec",
            Stage::Build => "build",
            Stage::Review => "review",
            Stage::Approve => "approve",
            Stage::NeedsHuman => "needs-human",
            Stage::Done => "done",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Risk {
    Low,
    Medium,
    High,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Verdict {
    Pass,
    Fail,
    Escalate,
}

/// The gate's or one reviewer's result in a round.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mark {
    Running,
    Pass,
    Fail,
    Escalate,
}

impl From<Verdict> for Mark {
    fn from(v: Verdict) -> Mark {
        match v {
            Verdict::Pass => Mark::Pass,
            Verdict::Fail => Mark::Fail,
            Verdict::Escalate => Mark::Escalate,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Outcome {
    Ready,
    Merged,
    Rejected,
    Closed,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Reason {
    SpecApproval,
    Escalated,
    RoundCap,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Ticket {
    pub source: String,
    pub key: String,
    pub url: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct NeedsHuman {
    pub from: Stage,
    pub reason: Reason,
    pub note: Option<String>,
}

pub type Round = BTreeMap<String, Mark>;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Job {
    pub schema: u32,
    pub id: String,
    pub slug: String,
    pub title: String,
    pub ticket: Ticket,
    pub stage: Stage,
    pub risk: Option<Risk>,
    pub flags: Vec<String>,
    pub auto_merge: bool,
    pub pr: Option<u64>,
    pub branch: Option<String>,
    pub worktree: Option<String>,
    pub rounds: Vec<Round>,
    pub tokens: u64,
    pub elapsed_s: f64,
    pub needs_human: Option<NeedsHuman>,
    pub outcome: Option<Outcome>,
    pub files: Vec<String>,
}

impl Job {
    /// A step file of the current round, relative to the job folder.
    pub fn round_file(&self, name: &str) -> String {
        format!("round-{}/{name}", self.rounds.len())
    }

    pub fn current_round(&self) -> Option<&Round> {
        self.rounds.last()
    }

    pub fn mark(&self, name: &str) -> Option<Mark> {
        self.current_round().and_then(|r| r.get(name).copied())
    }
}

/// Reviewer and flag names: lower case words joined by dashes.
pub fn plain_name(name: &str) -> bool {
    let mut chars = name.chars();
    chars.next().is_some_and(|c| c.is_ascii_lowercase())
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

fn slug_ok(slug: &str) -> bool {
    !slug.is_empty()
        && slug.split('-').all(|part| {
            !part.is_empty()
                && part
                    .chars()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
        })
}

/// What the JSON types can't say about a job.
pub fn validate(job: &Job) -> Result<(), String> {
    if job.schema != SCHEMA {
        return Err(format!(
            "job.json uses schema {}; this Sweatshop reads schema {SCHEMA}",
            job.schema
        ));
    }
    if job.id.len() < 3 || !job.id.chars().all(|c| c.is_ascii_digit()) {
        return Err(format!(
            "job.json: id {:?} must be 3 or more digits",
            job.id
        ));
    }
    if !slug_ok(&job.slug) {
        return Err(format!("job.json: slug {:?} is not a slug", job.slug));
    }
    if let Some(bad) = job.flags.iter().find(|f| !plain_name(f)) {
        return Err(format!("job.json: flag {bad:?} is not a plain name"));
    }
    if job.pr == Some(0) {
        return Err("job.json: pr must be 1 or more".into());
    }
    if let Some(waiting) = &job.needs_human
        && matches!(waiting.from, Stage::NeedsHuman | Stage::Done)
    {
        return Err("job.json: needs_human.from must be a working stage".into());
    }
    for round in &job.rounds {
        if let Some(bad) = round.keys().find(|k| *k != GATE && !plain_name(k)) {
            return Err(format!("job.json: {bad:?} is not a reviewer name"));
        }
    }
    if !job.elapsed_s.is_finite() || job.elapsed_s < 0.0 {
        return Err("job.json: elapsed_s must be 0 or more".into());
    }
    Ok(())
}

pub fn load(job_dir: &Path) -> Result<Job, String> {
    let path = job_dir.join(JOB_FILE);
    let text = fs::read_to_string(&path).map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => format!("no job.json in {}", job_dir.display()),
        _ => format!("couldn't read {}: {e}", path.display()),
    })?;
    let job: Job = serde_json::from_str(&text)
        .map_err(|e| format!("{} isn't a job Sweatshop can read: {e}", path.display()))?;
    validate(&job)?;
    Ok(job)
}

/// The step files that exist, in the order a reader goes through them.
fn step_files(job_dir: &Path, rounds: usize) -> Vec<String> {
    let mut names: Vec<String> = [ISSUE, FEEDBACK, INTAKE, SPEC]
        .iter()
        .map(|s| (*s).to_owned())
        .collect();
    for n in 1..=rounds {
        names.push(format!("round-{n}/{BUILD}"));
        names.push(format!("round-{n}/{CHECKS}"));
        names.extend(reviews_in(job_dir, n));
        names.push(format!("round-{n}/{DECISION}"));
    }
    names.retain(|n| job_dir.join(n).is_file());
    names
}

/// A round's review files, relative to the job folder, sorted by name.
pub fn reviews_in(job_dir: &Path, round: usize) -> Vec<String> {
    let dir = job_dir.join(format!("round-{round}"));
    let mut found: Vec<String> = fs::read_dir(&dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| n.starts_with("review-") && n.ends_with(".md"))
        .map(|n| format!("round-{round}/{n}"))
        .collect();
    found.sort();
    found
}

/// Validates, then replaces job.json in one rename so a reader never sees half a file.
pub fn save(job_dir: &Path, job: &mut Job) -> Result<(), String> {
    job.files = step_files(job_dir, job.rounds.len());
    validate(job)?;
    let mut text = serde_json::to_string_pretty(job).map_err(|e| e.to_string())?;
    text.push('\n');
    let tmp = job_dir.join(format!(".job.{}.tmp", std::process::id()));
    let written = fs::write(&tmp, text).and_then(|()| fs::rename(&tmp, job_dir.join(JOB_FILE)));
    written.map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("couldn't save {}: {e}", job_dir.join(JOB_FILE).display())
    })
}

fn lines(text: &str) -> impl Iterator<Item = &str> {
    text.lines().map(str::trim).filter(|l| !l.is_empty())
}

/// The verdict on the first non-empty line of a step file's text.
pub fn verdict_of(text: &str) -> Option<Verdict> {
    let marks = |c: char| matches!(c, '*' | '`' | '.' | ' ' | '#');
    let first = lines(text).next()?.to_lowercase();
    let first = first.trim_matches(marks);
    let word = first
        .strip_prefix("verdict:")
        .unwrap_or(first)
        .trim_matches(marks);
    match word {
        "pass" => Some(Verdict::Pass),
        "fail" => Some(Verdict::Fail),
        "escalate" => Some(Verdict::Escalate),
        _ => None,
    }
}

pub fn read_verdict(path: &Path) -> Result<Verdict, String> {
    let name = path
        .file_name()
        .map_or_else(String::new, |n| n.to_string_lossy().into_owned());
    let text = fs::read_to_string(path).map_err(|_| format!("{name} is missing"))?;
    verdict_of(&text).ok_or_else(|| {
        let first = lines(&text).next().unwrap_or("");
        format!("{name} must start with pass, fail or escalate, not {first:?}")
    })
}

/// Line 2 of a step file: the station's one-sentence summary.
pub fn summary(path: &Path) -> Option<String> {
    let text = fs::read_to_string(path).ok()?;
    let line = lines(&text).nth(1)?;
    Some(line.chars().take(SUMMARY_CHARS).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn verdicts_read_the_first_line() {
        assert_eq!(verdict_of("\n  pass\nAll good"), Some(Verdict::Pass));
        assert_eq!(verdict_of("Verdict: FAIL\nno"), Some(Verdict::Fail));
        assert_eq!(verdict_of("**escalate**\nask"), Some(Verdict::Escalate));
        assert_eq!(verdict_of("Looks fine\npass"), None);
        assert_eq!(verdict_of(""), None);
    }

    #[test]
    fn names_and_slugs() {
        assert!(plain_name("ui") && plain_name("a11y-check"));
        assert!(!plain_name("UI") && !plain_name("-x") && !plain_name(""));
        assert!(slug_ok("multiple-walls") && !slug_ok("a--b") && !slug_ok("-a"));
    }

    #[test]
    fn a_job_from_maiker_factory_reads() {
        let text = r#"{
          "schema": 1, "id": "005", "slug": "multiple-walls", "title": "Multiple walls",
          "ticket": { "source": "github", "key": "412", "url": null },
          "stage": "build", "risk": "high", "flags": ["ui", "security"], "auto_merge": false,
          "pr": 10, "branch": "factory/005-multiple-walls", "worktree": "/w",
          "rounds": [{ "gate": "pass", "code": "pass", "ui": "fail" }, { "gate": "running" }],
          "tokens": 148200, "elapsed_s": 360, "needs_human": null, "outcome": null,
          "files": ["issue.md"]
        }"#;
        let job: Job = serde_json::from_str(text).unwrap();
        validate(&job).unwrap();
        assert_eq!(job.mark(GATE), Some(Mark::Running));
        assert_eq!(job.round_file("build.md"), "round-2/build.md");
    }
}
