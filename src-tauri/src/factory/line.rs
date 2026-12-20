//! The line as the setup screen edits it: who works each station and which reviewers join.
//! Instructions written in Sweatshop go to `.factory/agents/`; the line itself to
//! `.factory/pipeline.json`, so the person never edits either by hand.

use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::factory::config::FOLDER;
use crate::factory::job::{GATE, plain_name};
use crate::factory::pipeline::{
    self, BUILT_IN, BUILT_IN_PREFIX, CODE_REVIEWER, CUSTOM_FOLDER, CUSTOM_PREFIX,
};

/// Written instructions longer than this are refused: they go into every run's message.
const MAX_INSTRUCTIONS: usize = 64 * 1024;
const MAX_REVIEWERS: usize = 8;
const SINGLE: [&str; 4] = ["intake", "spec", "build", "approve"];

/// Where a station's instructions come from.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Pick {
    /// One of Sweatshop's own, by its name: `builder`, `code-reviewer`.
    BuiltIn { name: String },
    /// Instructions written in Sweatshop.
    Custom { text: String },
    /// One of the repo's agent files in `.claude/agents/`, by its name.
    Repo { name: String },
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LineReviewer {
    pub name: String,
    /// The area intake flags to bring this reviewer in; None means every round.
    pub when: Option<String>,
    pub pick: Pick,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Line {
    pub intake: Pick,
    pub spec: Pick,
    pub build: Pick,
    pub review: Vec<LineReviewer>,
    pub approve: Pick,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuiltInAgent {
    name: &'static str,
    instructions: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LineView {
    line: Line,
    built_in: Vec<BuiltInAgent>,
    /// The agent files in the repo's `.claude/agents/`.
    repo_agents: Vec<String>,
}

fn pick_of(repo: &Path, agent: &str) -> Result<Pick, String> {
    if let Some(name) = pipeline::built_in_name(agent) {
        return Ok(Pick::BuiltIn { name: name.into() });
    }
    if agent.starts_with(CUSTOM_PREFIX) {
        let path = pipeline::agent_path(repo, agent)
            .ok_or_else(|| format!("{agent:?} isn't an agent name"))?;
        let text = fs::read_to_string(&path)
            .map_err(|e| format!("couldn't read {}: {e}", path.display()))?;
        return Ok(Pick::Custom {
            text: pipeline::without_front_matter(&text).trim().to_owned(),
        });
    }
    Ok(Pick::Repo {
        name: agent.to_owned(),
    })
}

fn agent_of(stage: &Value) -> Result<&str, String> {
    stage["agent"]
        .as_str()
        .ok_or_else(|| "a station in pipeline.json has no agent".to_owned())
}

/// The agent files the repo has, by name.
fn repo_agents(repo: &Path) -> Vec<String> {
    let Ok(entries) = fs::read_dir(repo.join(".claude").join("agents")) else {
        return Vec::new();
    };
    let mut names: Vec<String> = entries
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            name.strip_suffix(".md")
                .filter(|n| pipeline::file_name_ok(n))
                .map(str::to_owned)
        })
        .collect();
    names.sort();
    names
}

pub fn view(repo: &Path) -> Result<LineView, String> {
    let stages = pipeline::stages(repo)?;
    let single = |stage: &str| pick_of(repo, agent_of(&stages[stage])?);
    let mut review = Vec::new();
    for entry in stages["review"].as_array().into_iter().flatten() {
        let agent = agent_of(entry)?;
        review.push(LineReviewer {
            name: pipeline::reviewer_name_of(entry, agent),
            when: entry["when"].as_str().map(str::to_owned),
            pick: pick_of(repo, agent)?,
        });
    }
    Ok(LineView {
        line: Line {
            intake: single("intake")?,
            spec: single("spec")?,
            build: single("build")?,
            review,
            approve: single("approve")?,
        },
        built_in: BUILT_IN
            .iter()
            .map(|(name, instructions)| BuiltInAgent { name, instructions })
            .collect(),
        repo_agents: repo_agents(repo),
    })
}

fn check_reviewers(review: &[LineReviewer]) -> Result<(), String> {
    if review.len() > MAX_REVIEWERS {
        return Err(format!("at most {MAX_REVIEWERS} reviewers"));
    }
    for (i, r) in review.iter().enumerate() {
        if !plain_name(&r.name) || r.name == GATE {
            return Err(format!(
                "a reviewer's name is lowercase letters, digits and dashes, not {:?}",
                r.name
            ));
        }
        if review[..i].iter().any(|other| other.name == r.name) {
            return Err(format!("two reviewers are named {:?}", r.name));
        }
        if r.when.as_deref().is_some_and(|w| !plain_name(w)) {
            return Err(format!(
                "{}'s area is lowercase letters, digits and dashes",
                r.name
            ));
        }
    }
    if !review
        .iter()
        .any(|r| r.name == CODE_REVIEWER && r.when.is_none())
    {
        return Err("the code reviewer always runs; it can't be removed".into());
    }
    Ok(())
}

/// The name `pipeline.json` gives a pick, writing written instructions to their file as `file`.
fn agent_name(repo: &Path, pick: &Pick, file: &str) -> Result<String, String> {
    match pick {
        Pick::BuiltIn { name } => pipeline::built_in_name(name)
            .map(|n| format!("{BUILT_IN_PREFIX}{n}"))
            .ok_or_else(|| format!("Sweatshop has no {name:?} agent")),
        Pick::Repo { name } => {
            let path = pipeline::agent_path(repo, name)
                .ok_or_else(|| format!("{name:?} isn't an agent file name"))?;
            if path.is_file() {
                Ok(name.clone())
            } else {
                Err(format!("{} isn't there", path.display()))
            }
        }
        Pick::Custom { text } => {
            let text = text.trim();
            if text.is_empty() {
                return Err(format!("the {file} instructions are empty"));
            }
            if text.len() > MAX_INSTRUCTIONS || text.contains('\0') {
                return Err(format!(
                    "the {file} instructions are too long or hold odd characters"
                ));
            }
            let folder = repo.join(FOLDER).join(CUSTOM_FOLDER);
            fs::create_dir_all(&folder)
                .map_err(|e| format!("couldn't make {}: {e}", folder.display()))?;
            let path = folder.join(format!("{file}.md"));
            fs::write(&path, format!("{text}\n"))
                .map_err(|e| format!("couldn't write {}: {e}", path.display()))?;
            Ok(format!("{CUSTOM_PREFIX}{file}"))
        }
    }
}

/// Writes the line. When the result doesn't load, the old `pipeline.json` comes back.
pub fn save(repo: &Path, line: &Line) -> Result<(), String> {
    check_reviewers(&line.review)?;
    let mut stages = serde_json::Map::new();
    for (stage, pick) in SINGLE
        .iter()
        .zip([&line.intake, &line.spec, &line.build, &line.approve])
    {
        stages.insert(
            (*stage).into(),
            json!({ "agent": agent_name(repo, pick, stage)? }),
        );
    }
    let mut review = Vec::new();
    for r in &line.review {
        let agent = agent_name(repo, &r.pick, &format!("review-{}", r.name))?;
        let mut entry = json!({ "agent": agent, "name": r.name });
        if let Some(when) = &r.when {
            entry["when"] = json!(when);
        }
        review.push(entry);
    }
    stages.insert("review".into(), Value::Array(review));
    let path = pipeline::pipeline_path(repo);
    fs::create_dir_all(repo.join(FOLDER)).map_err(|e| format!("couldn't make .factory: {e}"))?;
    let old = fs::read_to_string(&path).ok();
    let text =
        serde_json::to_string_pretty(&json!({ "stages": stages })).map_err(|e| e.to_string())?;
    fs::write(&path, text + "\n").map_err(|e| format!("couldn't write {}: {e}", path.display()))?;
    pipeline::load(repo).map(|_| ()).inspect_err(|_| {
        let _ = match &old {
            Some(old) => fs::write(&path, old),
            None => fs::remove_file(&path),
        };
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::factory::state::tests::{temp, write};

    fn built(name: &str) -> Pick {
        Pick::BuiltIn { name: name.into() }
    }

    fn default_line(repo: &Path) -> Line {
        view(repo).unwrap().line
    }

    #[test]
    fn the_default_line_is_all_built_in() {
        let repo = temp("line-default");
        let line = default_line(&repo);
        assert_eq!(line.build, built("builder"));
        let names: Vec<&str> = line.review.iter().map(|r| r.name.as_str()).collect();
        assert_eq!(names, ["code", "security", "ui"]);
        assert_eq!(line.review[2].when.as_deref(), Some("ui"));
    }

    #[test]
    fn written_instructions_and_a_new_reviewer_round_trip() {
        let repo = temp("line-edit");
        write(&repo, ".factory/local.json", "{}");
        write(
            &repo,
            ".claude/agents/careful.md",
            "---\nname: careful\n---\nBe careful.",
        );
        let mut line = default_line(&repo);
        line.build = Pick::Custom {
            text: "Build it in small commits.".into(),
        };
        line.spec = Pick::Repo {
            name: "careful".into(),
        };
        line.review.push(LineReviewer {
            name: "perf".into(),
            when: Some("perf".into()),
            pick: Pick::Custom {
                text: "Look for slow loops.".into(),
            },
        });
        save(&repo, &line).unwrap();
        let again = view(&repo).unwrap();
        assert_eq!(again.line, line);
        assert_eq!(again.repo_agents, ["careful"]);
        let p = pipeline::load(&repo).unwrap();
        assert_eq!(p.build.instructions, "Build it in small commits.");
        assert_eq!(p.spec.instructions, "Be careful.");
        assert_eq!(p.flags(), ["perf", "security", "ui"]);
    }

    #[test]
    fn a_broken_line_is_refused_and_the_old_one_kept() {
        let repo = temp("line-bad");
        let mut line = default_line(&repo);
        save(&repo, &line).unwrap();
        let before = fs::read_to_string(pipeline::pipeline_path(&repo)).unwrap();
        line.review.retain(|r| r.name != "code");
        assert!(save(&repo, &line).unwrap_err().contains("always runs"));
        let mut line = default_line(&repo);
        line.build = Pick::Repo {
            name: "../../etc/passwd".into(),
        };
        assert!(
            save(&repo, &line)
                .unwrap_err()
                .contains("isn't an agent file")
        );
        line.build = Pick::Custom { text: "  ".into() };
        assert!(save(&repo, &line).unwrap_err().contains("empty"));
        assert_eq!(
            fs::read_to_string(pipeline::pipeline_path(&repo)).unwrap(),
            before
        );
    }
}
