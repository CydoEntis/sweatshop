//! The job's git side: one worktree and branch per job, the commit after each build, and
//! the push and pull request once the checks pass. Nothing leaves the machine before then.

use std::fs;
use std::path::{Path, PathBuf};

use crate::factory::config::{self, Config, FOLDER};
use crate::factory::forge::{Forge, PullRequest};
use crate::factory::job::{self, Job, Stage};
use crate::factory::shell::{self, git};
use crate::factory::state::{self, Limits};

/// Never committed: the jobs, their worktrees and the person's own settings.
const IGNORED: [&str; 3] = [
    ".factory/jobs/",
    ".factory/worktrees/",
    ".factory/local.json",
];

pub fn jobs_dir(repo: &Path) -> PathBuf {
    repo.join(FOLDER).join("jobs")
}

/// The branch work lands on: the setting, else origin's default branch.
pub async fn base_branch(repo: &Path, cfg: &Config) -> Result<String, String> {
    if let Some(base) = &cfg.base {
        return Ok(base.clone());
    }
    let head = git(
        repo,
        &["symbolic-ref", "--short", "refs/remotes/origin/HEAD"],
    )
    .await
    .unwrap_or_default();
    head.split_once('/')
        .map(|(_, branch)| branch.to_owned())
        .ok_or_else(|| {
            "can't tell which branch work lands on; set the base branch in the factory's settings"
                .into()
        })
}

/// Keeps the factory's own files out of git through git's never-committed ignore list,
/// so setting the factory up changes nothing a commit could pick up.
pub async fn ensure_ignored(repo: &Path) -> Result<(), String> {
    let common = git(repo, &["rev-parse", "--git-common-dir"])
        .await
        .map_err(|_| format!("{} isn't a git repository", repo.display()))?;
    let exclude = repo.join(common).join("info").join("exclude");
    let have = fs::read_to_string(&exclude).unwrap_or_default();
    let missing: Vec<&str> = IGNORED
        .iter()
        .copied()
        .filter(|line| !have.lines().any(|l| l.trim() == *line))
        .collect();
    if missing.is_empty() {
        return Ok(());
    }
    let mut text = have;
    if !text.is_empty() && !text.ends_with('\n') {
        text.push('\n');
    }
    text.push_str(&missing.join("\n"));
    text.push('\n');
    if let Some(dir) = exclude.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    fs::write(&exclude, text).map_err(|e| format!("couldn't write {}: {e}", exclude.display()))
}

async fn prepare(cfg: &Config, worktree: &Path) -> Result<(), String> {
    for command in &cfg.prepare {
        let ran = shell::shell(
            command,
            worktree,
            std::time::Duration::from_secs(cfg.check_timeout_s),
        )
        .await?;
        if !ran.ok() {
            let tail = shell::last_lines(&ran.output, 20);
            return Err(format!("`{command}` failed in the new worktree:\n{tail}"));
        }
    }
    Ok(())
}

/// One worktree and branch per job, cut from the base branch on origin.
pub async fn ensure_worktree(
    repo: &Path,
    cfg: &Config,
    job_dir: &Path,
    job: &Job,
) -> Result<(), String> {
    if job
        .worktree
        .as_deref()
        .is_some_and(|w| Path::new(w).is_dir())
    {
        return Ok(());
    }
    let base = base_branch(repo, cfg).await?;
    git(repo, &["fetch", "origin", &base]).await?;
    let branch = config::branch_name(cfg, job)?;
    let path = repo
        .join(FOLDER)
        .join("worktrees")
        .join(format!("{}-{}", job.id, job.slug));
    let shown = path.to_string_lossy().into_owned();
    let exists = git(
        repo,
        &[
            "rev-parse",
            "--verify",
            "--quiet",
            &format!("refs/heads/{branch}"),
        ],
    )
    .await
    .is_ok();
    if exists {
        git(repo, &["worktree", "add", &shown, &branch]).await?;
    } else {
        git(
            repo,
            &[
                "worktree",
                "add",
                "-b",
                &branch,
                &shown,
                &format!("origin/{base}"),
            ],
        )
        .await?;
    }
    if let Err(e) = prepare(cfg, &path).await {
        // Not recorded, so the next try starts clean and runs the commands again.
        let _ = git(repo, &["worktree", "remove", "--force", &shown]).await;
        return Err(e);
    }
    state::update(job_dir, |j| {
        j.branch = Some(branch);
        j.worktree = Some(shown);
    })?;
    Ok(())
}

/// Commits whatever the builder left in the worktree, with its summary as the message.
pub async fn commit_build(
    worktree: &Path,
    title: &str,
    summary: Option<&str>,
) -> Result<(), String> {
    if git(worktree, &["status", "--porcelain"]).await?.is_empty() {
        return Ok(());
    }
    git(worktree, &["add", "-A"]).await?;
    let subject = summary.filter(|s| !s.is_empty()).unwrap_or(title);
    let message = format!("{subject}\n\nFactory job: {title}");
    git(
        worktree,
        &["-c", "commit.gpgsign=false", "commit", "-q", "-m", &message],
    )
    .await?;
    Ok(())
}

/// True once the pull request exists and origin has the commits the checks tested.
pub async fn published(job: &Job) -> Result<bool, String> {
    let (Some(_), Some(worktree), Some(branch)) = (job.pr, &job.worktree, &job.branch) else {
        return Ok(false);
    };
    let worktree = Path::new(worktree);
    let pushed = git(
        worktree,
        &[
            "rev-parse",
            "--verify",
            "--quiet",
            &format!("refs/remotes/origin/{branch}"),
        ],
    )
    .await
    .unwrap_or_default();
    Ok(pushed == git(worktree, &["rev-parse", "HEAD"]).await?)
}

/// Pushes the branch and opens the draft pull request. Only after the checks pass.
pub async fn publish(
    repo: &Path,
    cfg: &Config,
    job_dir: &Path,
    forge: &impl Forge,
) -> Result<(), String> {
    let job = job::load(job_dir)?;
    if job.stage != Stage::Build || job.mark(job::GATE) != Some(job::Mark::Pass) {
        return Err("a job is published only in build, after its checks pass".into());
    }
    let (Some(worktree), Some(branch)) = (&job.worktree, &job.branch) else {
        return Err("this job has no worktree".into());
    };
    let worktree = Path::new(worktree);
    git(worktree, &["push", "-u", "origin", branch]).await?;
    if job.pr.is_some() {
        return Ok(());
    }
    let pr = match forge.pr_for_branch(worktree, branch).await? {
        Some(pr) => pr,
        None => {
            let base = base_branch(repo, cfg).await?;
            let body = pr_body(cfg, &job);
            let request = PullRequest {
                branch,
                base: &base,
                title: &job.title,
                body: &body,
            };
            forge.open_draft(worktree, request).await?
        }
    };
    state::update(job_dir, |j| j.pr = Some(pr))?;
    Ok(())
}

fn pr_body(cfg: &Config, job: &Job) -> String {
    let ticket = &job.ticket;
    let url = ticket.url.as_deref().unwrap_or("");
    let mut body = format!(
        "Factory job {} for {} ticket {}.",
        job.id, ticket.source, ticket.key
    );
    if !url.is_empty() {
        body.push_str(&format!("\n\n{url}"));
    }
    if let Some(footer) = &cfg.pr_footer {
        body.push_str("\n\n");
        body.push_str(&config::fill(
            footer,
            &[("key", &ticket.key), ("id", &job.id), ("url", url)],
        ));
    }
    body
}

/// Removes a finished job's worktree; the branch stays, so nothing committed is lost. A
/// worktree with uncommitted files is left where it is.
pub async fn cleanup(repo: &Path, job_dir: &Path) -> Result<(), String> {
    let job = job::load(job_dir)?;
    let Some(worktree) = &job.worktree else {
        return Ok(());
    };
    if Path::new(worktree).is_dir() && git(repo, &["worktree", "remove", worktree]).await.is_err() {
        return Ok(());
    }
    state::update(job_dir, |j| j.worktree = None)?;
    Ok(())
}

/// Marks the pull request ready and closes the job. Sweatshop never merges: the user does.
pub async fn finish(
    repo: &Path,
    limits: Limits,
    job_dir: &Path,
    forge: &impl Forge,
) -> Result<Job, String> {
    let job = job::load(job_dir)?;
    let decided = job::read_verdict(&job_dir.join(job.round_file(job::DECISION)));
    if job.stage != Stage::Approve || decided != Ok(job::Verdict::Pass) {
        return Err("a job finishes only from sign-off, after the approver passes it".into());
    }
    let Some(pr) = job.pr else {
        return Err("this job has no pull request".into());
    };
    forge.mark_ready(repo, pr).await?;
    let done = state::move_to(job_dir, Stage::Done, limits, None, false)?;
    cleanup(repo, job_dir).await?;
    Ok(done)
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::factory::state::tests::{temp, write};

    /// A repo with an origin to push to, on branch main.
    pub async fn repo_with_origin(name: &str) -> PathBuf {
        let root = temp(name);
        let origin = root.join("origin.git");
        let repo = root.join("repo");
        fs::create_dir_all(&repo).unwrap();
        git(
            &root,
            &[
                "init",
                "-q",
                "--bare",
                "-b",
                "main",
                &origin.to_string_lossy(),
            ],
        )
        .await
        .unwrap();
        for args in [
            vec!["init", "-q", "-b", "main"],
            vec!["config", "user.email", "factory@example.com"],
            vec!["config", "user.name", "Factory Test"],
            vec!["remote", "add", "origin", &origin.to_string_lossy()],
        ] {
            git(&repo, &args).await.unwrap();
        }
        write(&repo, "README.md", "hello\n");
        git(&repo, &["add", "-A"]).await.unwrap();
        git(
            &repo,
            &["-c", "commit.gpgsign=false", "commit", "-q", "-m", "start"],
        )
        .await
        .unwrap();
        git(&repo, &["push", "-q", "-u", "origin", "main"])
            .await
            .unwrap();
        git(&repo, &["remote", "set-head", "origin", "main"])
            .await
            .unwrap();
        repo
    }

    #[tokio::test]
    async fn the_factory_files_stay_out_of_git() {
        let repo = repo_with_origin("ignore").await;
        ensure_ignored(&repo).await.unwrap();
        ensure_ignored(&repo).await.unwrap();
        let exclude = fs::read_to_string(repo.join(".git/info/exclude")).unwrap();
        assert_eq!(exclude.matches(".factory/jobs/").count(), 1);
        write(&repo, ".factory/local.json", "{}");
        assert!(
            git(&repo, &["status", "--porcelain"])
                .await
                .unwrap()
                .is_empty()
        );
        assert_eq!(
            base_branch(&repo, &config_for(&repo)).await.unwrap(),
            "main"
        );
    }

    pub fn config_for(repo: &Path) -> Config {
        write(
            repo,
            ".factory/local.json",
            r#"{"tracker":"files","checks":[]}"#,
        );
        config::load(repo).unwrap()
    }
}
