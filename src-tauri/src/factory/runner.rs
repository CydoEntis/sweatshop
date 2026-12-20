//! The floor: the background service's loop that works every job on every factory repo.
//! It asks the driver what each job needs, runs the stations, and stops a job only for the
//! user. A job that breaks stalls alone; a usage limit pauses the whole floor until it resets.

use std::collections::{HashMap, HashSet};
use std::future::Future;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use tokio::sync::Notify;

use crate::agents::sandbox::Mode;
use crate::factory::config::{self, Config};
use crate::factory::driver::{Action, Line, Role, Task};
use crate::factory::forge::Forge;
use crate::factory::job::{self, Stage};
use crate::factory::settings::{self, JobNotes, RepoSettings, Run};
use crate::factory::state::{self, Limits};
use crate::factory::{gate, git, pipeline, tickets};

/// How often the floor looks for work when nothing wakes it.
const TICK: Duration = Duration::from_secs(60);
/// After a usage limit, the floor tries again this much later.
const LIMIT_WAIT_S: u64 = 20 * 60;
/// A station that ends without a usable report gets this many tries.
const TRIES: u32 = 2;
const LIMIT_WORDS: [&str; 6] = [
    "usage limit",
    "limit reached",
    "rate limit",
    "hit your limit",
    "quota",
    "limit will reset",
];

/// How one station's run ended.
pub struct StationRun {
    /// The agent's last message, or why the run failed.
    pub report: Result<String, String>,
    pub tokens: u64,
}

/// Runs a station's agent. The service runs real ones; tests play them.
pub trait Stations: Send + Sync + 'static {
    fn run(
        &self,
        task: &Task,
        run_id: &str,
        repo: &RepoSettings,
    ) -> impl Future<Output = StationRun> + Send;
}

/// What the user decided about a job that waits on them.
pub enum Decision {
    GoOn {
        to: Stage,
        note: Option<String>,
    },
    /// The ticket's text, for a job whose ticket couldn't be read.
    Paste(String),
    /// Try a stalled job again.
    Retry,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn hit_limit(text: &str) -> bool {
    let lower = text.to_lowercase();
    LIMIT_WORDS.iter().any(|w| lower.contains(w))
}

/// The report with its verdict alone on line 1, as Maiker Factory reads it.
fn clean_report(text: &str) -> Option<String> {
    let verdict = job::verdict_of(text)?;
    let rest: Vec<&str> = text
        .trim()
        .lines()
        .skip_while(|l| l.trim().is_empty())
        .skip(1)
        .collect();
    let word = format!("{verdict:?}").to_lowercase();
    Some(format!("{word}\n{}\n", rest.join("\n").trim()))
}

pub struct Factory<S, F> {
    data: PathBuf,
    stations: S,
    forge: F,
    wake: Notify,
    active: Mutex<HashSet<PathBuf>>,
    tries: Mutex<HashMap<(PathBuf, String), u32>>,
    /// Jobs being worked, so the service stays up while the floor is busy.
    pub busy: Arc<AtomicUsize>,
}

impl<S: Stations, F: Forge> Factory<S, F> {
    pub fn new(data: PathBuf, stations: S, forge: F) -> Arc<Self> {
        Arc::new(Factory {
            data,
            stations,
            forge,
            wake: Notify::new(),
            active: Mutex::new(HashSet::new()),
            tries: Mutex::new(HashMap::new()),
            busy: Arc::new(AtomicUsize::new(0)),
        })
    }

    pub fn wake(&self) {
        self.wake.notify_one();
    }

    /// Works the floor until the service quits.
    pub async fn run(self: Arc<Self>) {
        loop {
            if let Err(e) = self.pass() {
                crate::service::note(&self.data, &format!("factory: {e}"));
            }
            tokio::select! {
                () = self.wake.notified() => {}
                () = tokio::time::sleep(TICK) => {}
            }
        }
    }

    /// Starts every job that can move, up to each repo's number at once.
    fn pass(self: &Arc<Self>) -> Result<(), String> {
        if self.held()? {
            return Ok(());
        }
        for repo in settings::repos(&self.data)? {
            let root = PathBuf::from(&repo.path);
            let Ok(cfg) = config::load(&root) else {
                continue;
            };
            let mut free = cfg.concurrency.saturating_sub(self.active_in(&root));
            for job_dir in settings::job_dirs(&git::jobs_dir(&root)) {
                if free == 0 {
                    break;
                }
                if self.can_start(&job_dir) {
                    free -= 1;
                    lock(&self.active).insert(job_dir.clone());
                    self.busy.fetch_add(1, Ordering::SeqCst);
                    tokio::spawn(self.clone().work(repo.clone(), job_dir));
                }
            }
        }
        Ok(())
    }

    fn active_in(&self, repo: &Path) -> usize {
        lock(&self.active)
            .iter()
            .filter(|j| j.starts_with(repo))
            .count()
    }

    fn can_start(&self, job_dir: &Path) -> bool {
        if lock(&self.active).contains(job_dir) || settings::notes(job_dir).stalled.is_some() {
            return false;
        }
        job::load(job_dir).is_ok_and(|j| !matches!(j.stage, Stage::Done | Stage::NeedsHuman))
    }

    async fn work(self: Arc<Self>, repo: RepoSettings, job_dir: PathBuf) {
        if let Err(why) = self.work_job(&repo, &job_dir).await {
            let _ = settings::change_notes(&job_dir, |n| n.stalled = Some(why));
        }
        lock(&self.active).remove(&job_dir);
        self.busy.fetch_sub(1, Ordering::SeqCst);
        self.wake();
    }

    /// Moves the job until it comes to rest. An error stalls this job only.
    pub(crate) async fn work_job(
        self: &Arc<Self>,
        repo: &RepoSettings,
        job_dir: &Path,
    ) -> Result<(), String> {
        loop {
            if self.held()? {
                return Ok(());
            }
            let root = PathBuf::from(&repo.path);
            let mut cfg = config::load(&root)?;
            cfg.round_cap += settings::notes(job_dir).rounds_seen;
            let pipeline = pipeline::load(&root)?;
            let line = Line {
                repo: &root,
                cfg: &cfg,
                pipeline: &pipeline,
            };
            match line.advance(job_dir).await? {
                Action::Agents(tasks) => {
                    if !self.run_stations(repo, job_dir, tasks).await? {
                        return Ok(());
                    }
                }
                Action::Gate => drop(gate::run(&root, &cfg, job_dir).await?),
                Action::Publish => git::publish(&root, &cfg, job_dir, &self.forge).await?,
                Action::Finish => {
                    drop(git::finish(&root, limits(&cfg), job_dir, &self.forge).await?)
                }
                Action::Ask(_) => return Ok(()),
                Action::Finished(_) => return mark_finished(job_dir),
            }
        }
    }

    /// Runs the stations side by side and files their reports. False when a usage limit
    /// stopped them, so the job waits with the rest of the floor.
    async fn run_stations(
        self: &Arc<Self>,
        repo: &RepoSettings,
        job_dir: &Path,
        tasks: Vec<Task>,
    ) -> Result<bool, String> {
        let mut set = tokio::task::JoinSet::new();
        for task in tasks {
            let me = self.clone();
            let repo = repo.clone();
            let job_dir = job_dir.to_path_buf();
            set.spawn(async move {
                let run_id = run_id(&job_dir, &task);
                let _ = settings::change_notes(&job_dir, |n| {
                    n.runs.push(Run {
                        label: task.label.clone(),
                        run_id: run_id.clone(),
                        provider: repo.provider,
                        started: settings::now(),
                        tokens: 0,
                    });
                });
                let ran = me.stations.run(&task, &run_id, &repo).await;
                let _ = settings::change_notes(&job_dir, |n| {
                    if let Some(run) = n.runs.iter_mut().find(|r| r.run_id == run_id) {
                        run.tokens = ran.tokens;
                    }
                });
                (task, ran)
            });
        }
        let mut tokens = 0;
        let mut limited = None;
        let mut problem = None;
        while let Some(done) = set.join_next().await {
            let (task, ran) = done.map_err(|e| format!("a station crashed: {e}"))?;
            tokens += ran.tokens;
            match self.file(job_dir, &task, ran.report).await {
                Ok(()) => {}
                Err(Filed::Limit(why)) => limited = Some(why),
                Err(Filed::Failed(why)) => problem = Some(why),
            }
        }
        if tokens > 0 {
            state::update(job_dir, |j| j.tokens += tokens)?;
        }
        if let Some(why) = limited {
            let until = settings::now() + LIMIT_WAIT_S;
            let mut floor = settings::floor(&self.data)?;
            floor.waiting_until = Some(until);
            floor.waiting_why = Some(why);
            settings::save_floor(&self.data, &floor)?;
            return Ok(false);
        }
        problem.map_or(Ok(true), Err)
    }

    /// Files one station's report where the job expects it.
    async fn file(
        &self,
        job_dir: &Path,
        task: &Task,
        report: Result<String, String>,
    ) -> Result<(), Filed> {
        let text = match report {
            Err(why) if matches!(task.role, Role::Reader(_)) && !hit_limit(&why) => {
                return self
                    .file_ticket(job_dir, &format!("missing\n{why}"))
                    .map_err(Filed::Failed);
            }
            Ok(text) if hit_limit(&text) && job::verdict_of(&text).is_none() => {
                return Err(Filed::Limit(text));
            }
            Err(why) if hit_limit(&why) => return Err(Filed::Limit(why)),
            Ok(text) => text,
            Err(why) => {
                return self.try_again(
                    job_dir,
                    task,
                    format!("the {} stopped: {why}", task.role.words()),
                );
            }
        };
        if matches!(task.role, Role::Reader(_)) {
            return self.file_ticket(job_dir, &text).map_err(Filed::Failed);
        }
        let Some(writes) = &task.writes else {
            return Ok(());
        };
        let Some(clean) = clean_report(&text) else {
            return self.try_again(
                job_dir,
                task,
                format!("the {}'s report had no verdict", task.role.words()),
            );
        };
        let path = job_dir.join(writes);
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir).map_err(|e| Filed::Failed(e.to_string()))?;
        }
        std::fs::write(&path, &clean)
            .map_err(|e| Filed::Failed(format!("couldn't save {}: {e}", path.display())))?;
        if task.role == Role::Builder {
            let job = job::load(job_dir).map_err(Filed::Failed)?;
            let summary = job::summary(&path);
            git::commit_build(&task.cwd, &job.title, summary.as_deref())
                .await
                .map_err(Filed::Failed)?;
        }
        Ok(())
    }

    fn try_again(&self, job_dir: &Path, task: &Task, why: String) -> Result<(), Filed> {
        let key = (job_dir.to_path_buf(), task.label.clone());
        let mut tries = lock(&self.tries);
        let count = tries.entry(key.clone()).or_insert(0);
        *count += 1;
        if *count >= TRIES {
            tries.remove(&key);
            return Err(Filed::Failed(why));
        }
        Ok(())
    }

    fn file_ticket(&self, job_dir: &Path, answer: &str) -> Result<(), String> {
        match tickets::read_answer(answer) {
            Ok((title, text)) => {
                tickets::write_issue(job_dir, &text)?;
                state::update(job_dir, |j| j.title = title).map(drop)
            }
            Err(why) => {
                let key = job::load(job_dir)?.ticket.key;
                let note = format!("Couldn't read {key}: {why} Paste the ticket's text to go on.");
                state::park_unread(job_dir, note).map(drop)
            }
        }
    }

    /// Carries out what the user decided about one job.
    pub fn decide(&self, job_dir: &Path, decision: Decision) -> Result<(), String> {
        if lock(&self.active).contains(job_dir) {
            return Err("that job is being worked right now".into());
        }
        match decision {
            Decision::GoOn { to, note } => go_on(job_dir, to, note)?,
            Decision::Paste(text) => {
                let job = job::load(job_dir)?;
                if job.stage != Stage::NeedsHuman || job_dir.join(job::ISSUE).is_file() {
                    return Err("this job already has its ticket".into());
                }
                tickets::write_issue(job_dir, &text)?;
                state::resume(job_dir, Stage::Intake)?;
            }
            Decision::Retry => {}
        }
        settings::change_notes(job_dir, |n: &mut JobNotes| n.stalled = None)?;
        self.wake();
        Ok(())
    }

    /// Paused by the user, waiting out a usage limit, or the day's budget spent.
    fn held(&self) -> Result<bool, String> {
        let floor = settings::floor(&self.data)?;
        if floor.paused || floor.waiting() {
            return Ok(true);
        }
        Ok(match floor.budget {
            Some(budget) => settings::spent_today(&self.data)? >= budget,
            None => false,
        })
    }

    pub fn set_budget(&self, budget: Option<u64>) -> Result<(), String> {
        let mut floor = settings::floor(&self.data)?;
        floor.budget = budget;
        settings::save_floor(&self.data, &floor)?;
        self.wake();
        Ok(())
    }

    pub fn set_sandbox(&self, mode: Mode) -> Result<(), String> {
        let mut floor = settings::floor(&self.data)?;
        floor.sandbox = mode;
        settings::save_floor(&self.data, &floor)
    }

    pub fn set_paused(&self, paused: bool) -> Result<(), String> {
        let mut floor = settings::floor(&self.data)?;
        floor.paused = paused;
        if !paused {
            floor.waiting_until = None;
            floor.waiting_why = None;
        }
        settings::save_floor(&self.data, &floor)?;
        self.wake();
        Ok(())
    }

    /// Makes a job for each ticket the user handed in. Each line of the answer is a job
    /// folder or why that ticket didn't come in.
    pub async fn hand_in(
        &self,
        repo: &Path,
        text: &str,
        pasted: bool,
    ) -> Vec<Result<PathBuf, String>> {
        let cfg = match config::load(repo) {
            Ok(cfg) => cfg,
            Err(e) => return vec![Err(e)],
        };
        let mut out = Vec::new();
        if pasted {
            out.push(tickets::hand_in_text(repo, text));
        } else {
            for one in tickets::split(text) {
                out.push(
                    tickets::hand_in(repo, &cfg, &self.forge, one)
                        .await
                        .map_err(|e| format!("{one}: {e}")),
                );
            }
        }
        self.wake();
        out
    }

    /// Makes a job for a ticket picked from the list, with the text the window read.
    pub fn hand_in_picked(&self, repo: &Path, picked: &tickets::Picked) -> Result<PathBuf, String> {
        let made = tickets::hand_in_picked(repo, picked);
        self.wake();
        made
    }

    /// Jobs that will move once the floor can: the service stays up for them, so work goes on
    /// with the window closed. A floor the user paused keeps nothing up.
    pub fn has_work(&self) -> bool {
        if settings::floor(&self.data).is_ok_and(|f| f.paused) {
            return false;
        }
        settings::repos(&self.data)
            .unwrap_or_default()
            .iter()
            .flat_map(|r| settings::job_dirs(&git::jobs_dir(Path::new(&r.path))))
            .any(|dir| {
                settings::notes(&dir).stalled.is_none()
                    && job::load(&dir)
                        .is_ok_and(|j| !matches!(j.stage, Stage::Done | Stage::NeedsHuman))
            })
    }

    pub fn active(&self) -> Vec<PathBuf> {
        lock(&self.active).iter().cloned().collect()
    }
}

enum Filed {
    Limit(String),
    Failed(String),
}

fn limits(cfg: &Config) -> Limits {
    Limits {
        round_cap: cfg.round_cap,
        pause_all: cfg.pause_all,
    }
}

fn mark_finished(job_dir: &Path) -> Result<(), String> {
    settings::change_notes(job_dir, |n| {
        n.finished.get_or_insert_with(settings::now);
    })
}

/// Takes the job on as the user said, keeping what they said for the agents.
fn go_on(job_dir: &Path, to: Stage, note: Option<String>) -> Result<(), String> {
    let seen = job::load(job_dir)?
        .rounds
        .iter()
        .filter(|r| !r.is_empty())
        .count();
    state::resume(job_dir, to)?;
    if to == Stage::Done {
        mark_finished(job_dir)?;
    }
    settings::change_notes(job_dir, |n| {
        n.rounds_seen = u32::try_from(seen).unwrap_or(u32::MAX)
    })?;
    if let Some(note) = note.filter(|n| !n.trim().is_empty()) {
        use std::io::Write;
        let mut file = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(job_dir.join(job::FEEDBACK))
            .map_err(|e| e.to_string())?;
        writeln!(file, "## Sent on to {}\n\n{}\n", to.name(), note.trim())
            .map_err(|e| e.to_string())?;
    }
    // A stage sent back is written again from scratch; the old one stays for the record.
    let stale = job_dir.join(format!("{}.md", to.name()));
    if matches!(to, Stage::Intake | Stage::Spec) && stale.is_file() {
        let old = job_dir.join(format!("{}.superseded.md", to.name()));
        std::fs::rename(&stale, old).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// The service's id for one station's run: the job, the station and the round.
fn run_id(job_dir: &Path, task: &Task) -> String {
    let job = job_dir
        .file_name()
        .map_or_else(String::new, |n| n.to_string_lossy().into_owned());
    let repo = job_dir
        .ancestors()
        .nth(3)
        .map_or(0, |r| hash(&r.to_string_lossy()));
    let round = job::load(job_dir).map_or(0, |j| j.rounds.len());
    let id: String = format!(
        "factory-{repo:08x}-{job}-{}-r{round}-{}",
        task.role.id(),
        settings::now()
    );
    id.chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
        .take(120)
        .collect()
}

fn hash(text: &str) -> u32 {
    text.bytes().fold(2_166_136_261u32, |h, b| {
        (h ^ u32::from(b)).wrapping_mul(16_777_619)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::factory::forge::{Issue, PullRequest};
    use crate::factory::git::tests::repo_with_origin;
    use crate::factory::job::{Outcome, Reason};
    use crate::factory::state::tests::{temp, write};
    use crate::service::Provider;
    use std::sync::atomic::AtomicU32;

    /// Agents that answer like real ones would: the builder adds a file, and the first
    /// `fail_reviews` code reviews fail.
    struct Actors {
        fail_reviews: AtomicU32,
        seen: Mutex<Vec<String>>,
    }

    impl Stations for Actors {
        async fn run(&self, task: &Task, _run_id: &str, _repo: &RepoSettings) -> StationRun {
            lock(&self.seen).push(task.role.id());
            let report = match &task.role {
                Role::Reader(_) => "found\nRead title\nThe ticket text.".to_owned(),
                Role::Intake => "pass\nClear ticket.\nrisk: low\nflags:".to_owned(),
                Role::Spec => "pass\nPlan: add hello.txt.".to_owned(),
                Role::Builder => {
                    let round = lock(&self.seen).iter().filter(|r| *r == "builder").count();
                    std::fs::write(task.cwd.join("hello.txt"), format!("hello {round}\n")).unwrap();
                    "pass\nAdd hello.txt".to_owned()
                }
                Role::Reviewer(_) if self.fail_reviews.load(Ordering::SeqCst) > 0 => {
                    self.fail_reviews.fetch_sub(1, Ordering::SeqCst);
                    "fail\nhello.txt says the wrong thing.".to_owned()
                }
                Role::Reviewer(_) => "**Verdict: pass**\nLooks right.".to_owned(),
                Role::Approver => "pass\nReady.".to_owned(),
            };
            StationRun {
                report: Ok(report),
                tokens: 10,
            }
        }
    }

    struct FakeHub {
        ready: AtomicU32,
        bodies: Mutex<Vec<String>>,
    }

    impl Forge for FakeHub {
        async fn pr_for_branch(&self, _: &Path, _: &str) -> Result<Option<u64>, String> {
            Ok(None)
        }
        async fn open_draft(&self, _: &Path, pr: PullRequest<'_>) -> Result<u64, String> {
            lock(&self.bodies).push(pr.body.to_owned());
            Ok(41)
        }
        async fn mark_ready(&self, _: &Path, pr: u64) -> Result<(), String> {
            assert_eq!(pr, 41);
            self.ready.fetch_add(1, Ordering::SeqCst);
            Ok(())
        }
        async fn issue(&self, _: &Path, n: u64) -> Result<Issue, String> {
            Ok(Issue {
                title: format!("Issue {n}"),
                url: None,
                text: "Do it.".into(),
            })
        }
    }

    async fn floor_for(
        name: &str,
        fail_reviews: u32,
    ) -> (Arc<Factory<Actors, FakeHub>>, RepoSettings, PathBuf) {
        let repo = repo_with_origin(name).await;
        write(
            &repo,
            ".factory/local.json",
            r#"{"tracker":"files","checks":["test -f hello.txt"],"pr_footer":"Closes {key}"}"#,
        );
        write(
            &repo,
            ".factory/tickets/T-1.md",
            "# Say hello\n\nAdd hello.txt.",
        );
        crate::factory::git::ensure_ignored(&repo).await.unwrap();
        let data = temp(&format!("{name}-data"));
        let settings = RepoSettings {
            path: repo.to_string_lossy().into_owned(),
            provider: Provider::Claude,
            model: None,
            effort: None,
            allow: vec![],
        };
        settings::save_repo(&data, settings.clone()).unwrap();
        let actors = Actors {
            fail_reviews: AtomicU32::new(fail_reviews),
            seen: Mutex::new(Vec::new()),
        };
        let floor = Factory::new(
            data,
            actors,
            FakeHub {
                ready: AtomicU32::new(0),
                bodies: Mutex::new(Vec::new()),
            },
        );
        (floor, settings, repo)
    }

    #[tokio::test]
    async fn a_ticket_goes_down_the_line_to_a_ready_pull_request() {
        let (floor, settings, repo) = floor_for("line-e2e", 1).await;
        let made = floor.hand_in(&repo, "T-1", false).await;
        let job_dir = made[0].clone().unwrap();
        floor.work_job(&settings, &job_dir).await.unwrap();
        let job = job::load(&job_dir).unwrap();
        assert_eq!(
            (job.stage, job.outcome, job.pr),
            (Stage::Done, Some(Outcome::Ready), Some(41))
        );
        // The failed review sent it back once: two rounds, the second one clean.
        assert_eq!(job.rounds.len(), 2);
        assert_eq!(job.rounds[0].get("code"), Some(&job::Mark::Fail));
        assert!(
            job.worktree.is_none(),
            "a finished job's worktree is removed"
        );
        assert_eq!(floor.forge.ready.load(Ordering::SeqCst), 1);
        assert!(lock(&floor.forge.bodies)[0].ends_with("Closes T-1"));
        assert_eq!(job.tokens, 10 * 7);
        let seen = lock(&floor.stations.seen).clone();
        assert_eq!(
            seen,
            [
                "intake",
                "planner",
                "builder",
                "review-code",
                "builder",
                "review-code",
                "approver"
            ]
        );
        // The branch reached origin with the builder's commit.
        let pushed = crate::factory::shell::git(
            &repo,
            &["log", "--format=%s", "origin/factory/001-say-hello"],
        )
        .await
        .unwrap();
        assert!(pushed.starts_with("Add hello.txt"));
        assert!(job::read_verdict(&job_dir.join("round-2/review-code.md")).is_ok());
    }

    #[tokio::test]
    async fn high_risk_waits_and_the_users_word_moves_it() {
        let (floor, settings, repo) = floor_for("line-pause", 0).await;
        write(
            &repo,
            ".factory/local.json",
            r#"{"tracker":"files","checks":[],"pause":"all"}"#,
        );
        let job_dir = floor.hand_in(&repo, "T-1", false).await[0].clone().unwrap();
        floor.work_job(&settings, &job_dir).await.unwrap();
        let job = job::load(&job_dir).unwrap();
        assert_eq!(job.stage, Stage::NeedsHuman);
        assert_eq!(job.needs_human.unwrap().reason, Reason::SpecApproval);
        floor
            .decide(
                &job_dir,
                Decision::GoOn {
                    to: Stage::Spec,
                    note: Some("Use a greeting file.".into()),
                },
            )
            .unwrap();
        assert!(job_dir.join("spec.superseded.md").is_file());
        assert!(
            std::fs::read_to_string(job_dir.join(job::FEEDBACK))
                .unwrap()
                .contains("greeting")
        );
        assert!(
            floor
                .decide(
                    &job_dir,
                    Decision::GoOn {
                        to: Stage::Build,
                        note: None
                    }
                )
                .is_err()
        );
    }

    #[tokio::test]
    async fn the_days_budget_holds_the_line() {
        let (floor, settings, repo) = floor_for("line-budget", 0).await;
        floor.set_budget(Some(5)).unwrap();
        let job_dir = floor.hand_in(&repo, "T-1", false).await[0].clone().unwrap();
        floor.work_job(&settings, &job_dir).await.unwrap();
        // Intake spent 10 tokens, past the budget: the job holds its place after it.
        assert!(job_dir.join(job::INTAKE).is_file());
        assert_eq!(settings::notes(&job_dir).runs.len(), 1);
        assert_eq!(settings::notes(&job_dir).runs[0].tokens, 10);
        assert!(floor.has_work());
        floor.set_budget(None).unwrap();
        floor.work_job(&settings, &job_dir).await.unwrap();
        assert_eq!(job::load(&job_dir).unwrap().stage, Stage::Done);
        assert!(settings::notes(&job_dir).finished.is_some());
        assert!(!floor.has_work());
    }

    #[tokio::test]
    async fn an_unread_ticket_waits_for_its_text() {
        let (floor, settings, repo) = floor_for("line-paste", 0).await;
        write(
            &repo,
            ".factory/local.json",
            r#"{"tracker":"linear","checks":[]}"#,
        );
        let job_dir = floor.hand_in(&repo, "ENG-5", false).await[0]
            .clone()
            .unwrap();
        // The reader copies it in, and the ticket's title becomes the job's.
        floor.work_job(&settings, &job_dir).await.unwrap();
        assert_eq!(job::load(&job_dir).unwrap().title, "Read title");
        let other = floor.hand_in(&repo, "ENG-6", false).await[0]
            .clone()
            .unwrap();
        floor
            .file_ticket(&other, "missing\nNo Linear tools.")
            .unwrap();
        let job = job::load(&other).unwrap();
        assert!(
            job.needs_human
                .unwrap()
                .note
                .unwrap()
                .contains("No Linear tools.")
        );
        floor
            .decide(&other, Decision::Paste("# Pasted\n\nDo the thing.".into()))
            .unwrap();
        assert_eq!(job::load(&other).unwrap().stage, Stage::Intake);
    }

    #[test]
    fn limits_are_told_apart_from_failures() {
        assert!(hit_limit("Claude AI usage limit reached|1700000000"));
        assert!(hit_limit("You've hit your limit · resets 3pm"));
        assert!(!hit_limit("error: tests failed"));
    }

    #[test]
    fn reports_get_a_bare_verdict_line() {
        assert_eq!(
            clean_report("\n**Verdict: PASS**\nAll good.\n\nDetails").unwrap(),
            "pass\nAll good.\n\nDetails\n"
        );
        assert!(clean_report("I think it's fine").is_none());
    }
}
