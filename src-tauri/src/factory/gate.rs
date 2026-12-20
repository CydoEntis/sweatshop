//! The checks station: runs the repository's own commands on the job's worktree and writes
//! the round's `checks.md`. Protected paths are enforced here, from the diff, rather than by
//! asking agents to stay away from them.

use std::fs;
use std::path::Path;
use std::time::Duration;

use crate::factory::config::Config;
use crate::factory::git::base_branch;
use crate::factory::job::{self, GATE, Stage, Verdict};
use crate::factory::shell::{self, git};
use crate::factory::state;

/// Lines of each check's output kept in checks.md.
const TAIL: usize = 60;

/// Shell-style matching as Maiker Factory does it: `*` also crosses folders, `?` is one
/// character.
pub fn glob(pattern: &str, path: &str) -> bool {
    fn go(p: &[char], s: &[char]) -> bool {
        match p.split_first() {
            None => s.is_empty(),
            Some(('*', rest)) => (0..=s.len()).any(|i| go(rest, &s[i..])),
            Some(('?', rest)) => !s.is_empty() && go(rest, &s[1..]),
            Some((c, rest)) => s.first() == Some(c) && go(rest, &s[1..]),
        }
    }
    let p: Vec<char> = pattern.chars().collect();
    let s: Vec<char> = path.chars().collect();
    go(&p, &s)
}

struct Result {
    verdict: Verdict,
    line: String,
    sections: Vec<String>,
}

async fn run_checks(cfg: &Config, worktree: &Path) -> std::result::Result<Result, String> {
    let limit = Duration::from_secs(cfg.check_timeout_s);
    let mut failed = Vec::new();
    let mut sections = Vec::new();
    for command in &cfg.checks {
        let ran = shell::shell(command, worktree, limit).await?;
        if !ran.ok() {
            failed.push(format!("`{command}`"));
        }
        let code = ran
            .code
            .map_or_else(|| "timeout".to_owned(), |c| c.to_string());
        let tail = shell::last_lines(&ran.output, TAIL);
        sections.push(format!(
            "## `{command}`\n\nExit: {code}\n\n```\n{tail}\n```\n"
        ));
    }
    let line = if !failed.is_empty() {
        format!(
            "{} of {} checks failed: {}.",
            failed.len(),
            cfg.checks.len(),
            failed.join(", ")
        )
    } else if cfg.checks.is_empty() {
        "No checks are set up, so nothing was run.".to_owned()
    } else {
        format!("All {} checks passed.", cfg.checks.len())
    };
    let verdict = if failed.is_empty() {
        Verdict::Pass
    } else {
        Verdict::Fail
    };
    Ok(Result {
        verdict,
        line,
        sections,
    })
}

/// Runs the checks on the job's worktree and records the verdict in the current round.
pub async fn run(
    repo: &Path,
    cfg: &Config,
    job_dir: &Path,
) -> std::result::Result<Verdict, String> {
    let job = job::load(job_dir)?;
    let Some(worktree) = job.worktree.clone().filter(|_| job.stage == Stage::Build) else {
        return Err(format!(
            "the checks run during build; this job is in {}",
            job.stage.name()
        ));
    };
    let worktree = Path::new(&worktree);
    let base = format!("origin/{}", base_branch(repo, cfg).await?);
    state::record(job_dir, GATE, true)?;

    let diff = git(
        worktree,
        &["diff", "--name-only", &format!("{base}...HEAD")],
    )
    .await?;
    let changed: Vec<&str> = diff.lines().filter(|l| !l.is_empty()).collect();
    let protected: Vec<&str> = changed
        .iter()
        .copied()
        .filter(|f| cfg.protected_paths.iter().any(|p| glob(p, f)))
        .collect();
    let result = if !protected.is_empty() {
        Result {
            verdict: Verdict::Escalate,
            line: format!(
                "The change touches protected paths: {}.",
                protected.join(", ")
            ),
            sections: Vec::new(),
        }
    } else if changed.is_empty() {
        Result {
            verdict: Verdict::Fail,
            line: "The branch has no changes against the base branch.".into(),
            sections: Vec::new(),
        }
    } else if !git(worktree, &["status", "--porcelain"]).await?.is_empty() {
        Result {
            verdict: Verdict::Fail,
            line: "The worktree has files that weren't committed.".into(),
            sections: Vec::new(),
        }
    } else {
        run_checks(cfg, worktree).await?
    };

    let commit = git(worktree, &["rev-parse", "HEAD"]).await?;
    let word = format!("{:?}", result.verdict).to_lowercase();
    let text = format!(
        "{word}\n{}\n\nCommit: {commit}\n\n{}",
        result.line,
        result.sections.join("\n")
    );
    let out = job_dir.join(job.round_file(job::CHECKS));
    if let Some(dir) = out.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    fs::write(&out, text).map_err(|e| format!("couldn't write {}: {e}", out.display()))?;
    state::record(job_dir, GATE, false)?;
    Ok(result.verdict)
}

#[cfg(test)]
mod tests {
    use super::glob;

    #[test]
    fn globs_match_like_the_plugin() {
        assert!(glob("migrations/*", "migrations/2024/001.sql"));
        assert!(glob("*.lock", "Cargo.lock"));
        assert!(glob("src/?.rs", "src/a.rs"));
        assert!(!glob("src/?.rs", "src/ab.rs"));
        assert!(!glob("docs/*", "src/docs/x.md"));
    }
}
