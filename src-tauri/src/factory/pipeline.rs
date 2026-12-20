//! Who works each station: Sweatshop's built-in agents, instructions written in Sweatshop, or
//! the repo's own agent files, named in `.factory/pipeline.json`. Stations can't be added; a
//! repo swaps an agent or adds reviewers that join when intake flags their area. Files written
//! for Maiker Factory (`maiker:` names) still read.

use std::fs;
use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::factory::config::FOLDER;
use crate::factory::job::{GATE, plain_name};

pub const PIPELINE_FILE: &str = "pipeline.json";
const STAGES: [&str; 5] = ["intake", "spec", "build", "review", "approve"];
/// The prefix of a built-in agent's name.
pub const BUILT_IN_PREFIX: &str = "sweatshop:";
const OLD_BUILT_IN_PREFIX: &str = "maiker:";
/// The prefix of instructions written in Sweatshop, kept in `.factory/agents/`.
pub const CUSTOM_PREFIX: &str = "custom:";
pub const CUSTOM_FOLDER: &str = "agents";
/// The reviewer every round needs; it has no `when`.
pub const CODE_REVIEWER: &str = "code";
const MAX_AGENT_NAME: usize = 64;

pub const BUILT_IN: [(&str, &str); 7] = [
    ("intake", include_str!("stations/intake.md")),
    ("spec-writer", include_str!("stations/spec-writer.md")),
    ("builder", include_str!("stations/builder.md")),
    ("code-reviewer", include_str!("stations/code-reviewer.md")),
    (
        "reviewer-security",
        include_str!("stations/reviewer-security.md"),
    ),
    ("reviewer-ui", include_str!("stations/reviewer-ui.md")),
    ("approver", include_str!("stations/approver.md")),
];

#[derive(Clone, Debug, PartialEq)]
pub struct Agent {
    pub name: String,
    pub instructions: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Reviewer {
    pub name: String,
    pub agent: Agent,
    /// The flag that brings this reviewer in; None means every round.
    pub when: Option<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Pipeline {
    pub intake: Agent,
    pub spec: Agent,
    pub build: Agent,
    pub review: Vec<Reviewer>,
    pub approve: Agent,
}

impl Pipeline {
    /// The reviewers this job's flags call for.
    pub fn reviewers_for<'a>(&'a self, flags: &'a [String]) -> impl Iterator<Item = &'a Reviewer> {
        self.review
            .iter()
            .filter(|r| r.when.as_ref().is_none_or(|w| flags.contains(w)))
    }

    /// The areas intake can flag: one per specialist reviewer.
    pub fn flags(&self) -> Vec<String> {
        let mut flags: Vec<String> = self.review.iter().filter_map(|r| r.when.clone()).collect();
        flags.sort();
        flags.dedup();
        flags
    }
}

/// `maiker:code-reviewer` -> code, `reviewer-security` -> security, `a11y-reviewer` -> a11y.
fn reviewer_name(agent: &str) -> String {
    let last = agent.rsplit(':').next().unwrap_or(agent);
    let name = last.strip_prefix("reviewer-").unwrap_or(last);
    name.strip_suffix("-reviewer").unwrap_or(name).to_owned()
}

/// The built-in agent a name means, without its prefix: `sweatshop:builder` -> builder.
pub fn built_in_name(name: &str) -> Option<&'static str> {
    let bare = name
        .strip_prefix(BUILT_IN_PREFIX)
        .or_else(|| name.strip_prefix(OLD_BUILT_IN_PREFIX))
        .unwrap_or(name);
    let bare = if bare == "reviewer-code" {
        "code-reviewer"
    } else {
        bare
    };
    BUILT_IN.iter().find(|(n, _)| *n == bare).map(|(n, _)| *n)
}

fn built_in(name: &str) -> Option<Agent> {
    let bare = built_in_name(name)?;
    BUILT_IN
        .iter()
        .find(|(n, _)| *n == bare)
        .map(|(n, text)| Agent {
            name: format!("{BUILT_IN_PREFIX}{n}"),
            instructions: (*text).to_owned(),
        })
}

/// A name the repo's agent files can have: no paths, nothing odd.
pub fn file_name_ok(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= MAX_AGENT_NAME
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
}

/// Where an agent's file is: `.factory/agents/` for instructions written in Sweatshop,
/// `.claude/agents/` for the repo's own.
pub fn agent_path(repo: &Path, name: &str) -> Option<PathBuf> {
    let (folder, file) = match name.strip_prefix(CUSTOM_PREFIX) {
        Some(file) => (repo.join(FOLDER).join(CUSTOM_FOLDER), file),
        None => (repo.join(".claude").join("agents"), name),
    };
    file_name_ok(file).then(|| folder.join(format!("{file}.md")))
}

pub fn without_front_matter(text: &str) -> &str {
    let Some(rest) = text.strip_prefix("---") else {
        return text;
    };
    rest.split_once("\n---").map_or(text, |(_, body)| body)
}

/// A built-in agent, instructions written in Sweatshop, or the repo's own agent file.
fn agent(repo: &Path, name: &str) -> Result<Agent, String> {
    if let Some(found) = built_in(name) {
        return Ok(found);
    }
    let Some(path) = agent_path(repo, name) else {
        return Err(format!(
            "the pipeline names agent {name:?}; Sweatshop runs its own agents, ones written in it, and the repo's files in .claude/agents"
        ));
    };
    let text = fs::read_to_string(&path).map_err(|_| {
        format!(
            "the pipeline names agent {name:?} but {} isn't there",
            path.display()
        )
    })?;
    Ok(Agent {
        name: name.to_owned(),
        instructions: without_front_matter(&text).trim().to_owned(),
    })
}

fn default_stages() -> Value {
    serde_json::json!({
        "intake": { "agent": "sweatshop:intake" },
        "spec": { "agent": "sweatshop:spec-writer" },
        "build": { "agent": "sweatshop:builder" },
        "review": [
            { "agent": "sweatshop:code-reviewer" },
            { "agent": "sweatshop:reviewer-security", "when": "security" },
            { "agent": "sweatshop:reviewer-ui", "when": "ui" },
        ],
        "approve": { "agent": "sweatshop:approver" },
    })
}

pub fn pipeline_path(repo: &Path) -> PathBuf {
    repo.join(FOLDER).join(PIPELINE_FILE)
}

/// The stations as `pipeline.json` names them, over the defaults.
pub fn stages(repo: &Path) -> Result<Value, String> {
    let path = pipeline_path(repo);
    let mut stages = default_stages();
    if let Ok(text) = fs::read_to_string(&path) {
        let given: Value = serde_json::from_str(&text)
            .map_err(|e| format!("{} isn't valid JSON: {e}", path.display()))?;
        let Some(given) = given.get("stages").and_then(Value::as_object) else {
            return Err(format!("{} needs a \"stages\" object", path.display()));
        };
        for (stage, value) in given {
            if !STAGES.contains(&stage.as_str()) {
                return Err(format!(
                    "{}: there is no {stage:?} station to change",
                    path.display()
                ));
            }
            stages[stage] = value.clone();
        }
    }
    Ok(stages)
}

/// A reviewer's name: the one given, or one made from its agent's.
pub fn reviewer_name_of(entry: &Value, agent_name: &str) -> String {
    entry["name"]
        .as_str()
        .map_or_else(|| reviewer_name(agent_name), str::to_owned)
}

pub fn load(repo: &Path) -> Result<Pipeline, String> {
    let path = pipeline_path(repo);
    let stages = stages(repo)?;
    let bad = || {
        format!(
            "{}: each station needs an \"agent\", and review a list of them",
            path.display()
        )
    };
    let single = |stage: &str| -> Result<Agent, String> {
        agent(repo, stages[stage]["agent"].as_str().ok_or_else(bad)?)
    };
    let mut review: Vec<Reviewer> = Vec::new();
    for entry in stages["review"].as_array().ok_or_else(bad)? {
        let agent_name = entry["agent"].as_str().ok_or_else(bad)?;
        let name = reviewer_name_of(entry, agent_name);
        if !plain_name(&name) || name == GATE || review.iter().any(|r| r.name == name) {
            return Err(format!(
                "{}: reviewer name {name:?} is invalid or used twice; set \"name\"",
                path.display()
            ));
        }
        let when = entry["when"].as_str().map(str::to_owned);
        if when.as_deref().is_some_and(|w| !plain_name(w)) {
            return Err(format!(
                "{}: {name}'s \"when\" must be a plain flag",
                path.display()
            ));
        }
        review.push(Reviewer {
            name,
            agent: agent(repo, agent_name)?,
            when,
        });
    }
    if !review
        .iter()
        .any(|r| r.name == CODE_REVIEWER && r.when.is_none())
    {
        return Err(format!(
            "{}: review needs a reviewer named \"code\" that always runs",
            path.display()
        ));
    }
    Ok(Pipeline {
        intake: single("intake")?,
        spec: single("spec")?,
        build: single("build")?,
        review,
        approve: single("approve")?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::factory::state::tests::{temp, write};

    #[test]
    fn the_default_line_has_three_reviewers() {
        let p = load(&temp("pipe-default")).unwrap();
        let names: Vec<&str> = p.review.iter().map(|r| r.name.as_str()).collect();
        assert_eq!(names, ["code", "security", "ui"]);
        assert_eq!(p.flags(), ["security", "ui"]);
        let flags = vec!["ui".to_owned()];
        let picked: Vec<&str> = p.reviewers_for(&flags).map(|r| r.name.as_str()).collect();
        assert_eq!(picked, ["code", "ui"]);
        assert!(p.build.instructions.contains("You build one job"));
    }

    #[test]
    fn a_repo_swaps_in_its_own_agents() {
        let repo = temp("pipe-own");
        write(
            &repo,
            ".claude/agents/my-builder.md",
            "---\nname: my-builder\n---\nBuild carefully.",
        );
        write(
            &repo,
            ".claude/agents/a11y-reviewer.md",
            "Check accessibility.",
        );
        write(
            &repo,
            ".factory/pipeline.json",
            r#"{"stages":{"build":{"agent":"my-builder"},"review":[{"agent":"maiker:reviewer-code"},{"agent":"a11y-reviewer","when":"ui"}]}}"#,
        );
        let p = load(&repo).unwrap();
        assert_eq!(p.build.instructions, "Build carefully.");
        assert_eq!(p.review[0].name, "code");
        assert_eq!(p.review[1].name, "a11y");
    }

    #[test]
    fn bad_pipelines_are_refused() {
        let repo = temp("pipe-bad");
        let try_with = |text: &str| {
            write(&repo, ".factory/pipeline.json", text);
            load(&repo).unwrap_err()
        };
        assert!(try_with(r#"{"stages":{"deploy":{"agent":"x"}}}"#).contains("no \"deploy\""));
        assert!(
            try_with(r#"{"stages":{"review":[{"agent":"maiker:reviewer-ui","when":"ui"}]}}"#)
                .contains("named \"code\"")
        );
        assert!(
            try_with(r#"{"stages":{"build":{"agent":"../../etc/passwd"}}}"#)
                .contains("Sweatshop runs")
        );
        assert!(try_with(r#"{"stages":{"build":{"agent":"missing"}}}"#).contains("isn't there"));
    }
}
