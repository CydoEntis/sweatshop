//! GitHub, through the user's own `gh` login: the pull request a job ends in, and GitHub
//! issues as tickets. Behind a trait so the line can be tested without GitHub.

use std::future::Future;
use std::path::Path;

use serde_json::Value;

use crate::factory::shell::{self, NETWORK_LIMIT};

pub struct PullRequest<'a> {
    pub branch: &'a str,
    pub base: &'a str,
    pub title: &'a str,
    pub body: &'a str,
}

#[derive(Debug, PartialEq)]
pub struct Issue {
    pub title: String,
    pub url: Option<String>,
    /// The issue's text and its comments, as the factory's copy of the ticket.
    pub text: String,
}

pub trait Forge: Send + Sync + 'static {
    fn pr_for_branch(
        &self,
        dir: &Path,
        branch: &str,
    ) -> impl Future<Output = Result<Option<u64>, String>> + Send;
    fn open_draft(
        &self,
        dir: &Path,
        pr: PullRequest<'_>,
    ) -> impl Future<Output = Result<u64, String>> + Send;
    fn mark_ready(&self, dir: &Path, pr: u64) -> impl Future<Output = Result<(), String>> + Send;
    fn issue(&self, dir: &Path, number: u64) -> impl Future<Output = Result<Issue, String>> + Send;
}

pub struct Gh;

async fn gh(dir: &Path, args: &[&str]) -> Result<String, String> {
    shell::tool_ok("gh", args, dir, NETWORK_LIMIT).await
}

/// The number at the end of a pull request's address, as `gh pr create` prints it.
fn pr_number(printed: &str) -> Option<u64> {
    let (_, after) = printed.rsplit_once("/pull/")?;
    after
        .trim()
        .split(|c: char| !c.is_ascii_digit())
        .next()?
        .parse()
        .ok()
}

fn issue_from(value: &Value) -> Result<Issue, String> {
    let title = value["title"]
        .as_str()
        .ok_or("GitHub sent an issue with no title")?;
    let mut text = format!(
        "# {title}\n\n{}\n",
        value["body"].as_str().unwrap_or("").trim()
    );
    for comment in value["comments"].as_array().into_iter().flatten() {
        let who = comment["author"]["login"].as_str().unwrap_or("someone");
        let body = comment["body"].as_str().unwrap_or("").trim();
        text.push_str(&format!("\n## Comment from {who}\n\n{body}\n"));
    }
    Ok(Issue {
        title: title.to_owned(),
        url: value["url"].as_str().map(str::to_owned),
        text,
    })
}

impl Forge for Gh {
    async fn pr_for_branch(&self, dir: &Path, branch: &str) -> Result<Option<u64>, String> {
        let found = shell::tool(
            "gh",
            &["pr", "view", branch, "--json", "number", "-q", ".number"],
            dir,
            NETWORK_LIMIT,
        )
        .await?;
        Ok(found
            .ok()
            .then(|| found.stdout.trim().parse().ok())
            .flatten())
    }

    async fn open_draft(&self, dir: &Path, pr: PullRequest<'_>) -> Result<u64, String> {
        let printed = gh(
            dir,
            &[
                "pr", "create", "--draft", "--head", pr.branch, "--base", pr.base, "--title",
                pr.title, "--body", pr.body,
            ],
        )
        .await?;
        pr_number(&printed)
            .ok_or_else(|| format!("couldn't read a pull request number from gh: {printed:?}"))
    }

    async fn mark_ready(&self, dir: &Path, pr: u64) -> Result<(), String> {
        let number = pr.to_string();
        let draft = gh(
            dir,
            &["pr", "view", &number, "--json", "isDraft", "-q", ".isDraft"],
        )
        .await?;
        if draft == "true" {
            gh(dir, &["pr", "ready", &number]).await?;
        }
        Ok(())
    }

    async fn issue(&self, dir: &Path, number: u64) -> Result<Issue, String> {
        let number = number.to_string();
        let json = gh(
            dir,
            &[
                "issue",
                "view",
                &number,
                "--json",
                "title,body,url,comments",
            ],
        )
        .await?;
        let value: Value = serde_json::from_str(&json)
            .map_err(|e| format!("GitHub sent an issue Sweatshop can't read: {e}"))?;
        issue_from(&value)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pull_request_numbers_come_from_the_address() {
        assert_eq!(pr_number("https://github.com/o/r/pull/42\n"), Some(42));
        assert_eq!(
            pr_number("Warning: x\nhttps://github.com/o/r/pull/7"),
            Some(7)
        );
        assert_eq!(pr_number("nothing"), None);
    }

    #[test]
    fn an_issue_keeps_its_comments() {
        let value = serde_json::json!({
            "title": "Login breaks", "body": "It 500s.", "url": "https://github.com/o/r/issues/3",
            "comments": [{ "author": { "login": "sam" }, "body": "Only on Safari." }]
        });
        let issue = issue_from(&value).unwrap();
        assert_eq!(issue.title, "Login breaks");
        assert!(issue.text.contains("It 500s.") && issue.text.contains("Comment from sam"));
    }
}
