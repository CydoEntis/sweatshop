//! Checks on values that arrive from the window before they reach a process or a request.

const MAX_JOB_ID: usize = 128;
const MAX_MODEL: usize = 96;
const MAX_SESSION_ID: usize = 64;
const MAX_SKILL_NAME: usize = 96;
pub const MAX_PROMPT_CHARS: usize = 200_000;

/// Not empty, at most `max` bytes, and only characters `allowed` lets through.
pub fn plain(text: &str, max: usize, allowed: impl Fn(char) -> bool) -> bool {
    !text.is_empty() && text.len() <= max && text.chars().all(allowed)
}

/// `Ok` when the check passed, otherwise the error `err` words.
pub fn check(ok: bool, err: impl FnOnce() -> String) -> Result<(), String> {
    if ok { Ok(()) } else { Err(err()) }
}

pub fn job_id(id: &str) -> Result<(), String> {
    check(
        plain(id, MAX_JOB_ID, |c| {
            c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | ':')
        }),
        || "invalid job id".into(),
    )
}

/// Model names go on a command line, so only the characters real names use are allowed.
pub fn model(name: &str) -> Result<(), String> {
    let ok = !name.starts_with('-')
        && plain(name, MAX_MODEL, |c| {
            c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | ':' | '[' | ']')
        });
    check(ok, || format!("invalid model name: {name:?}"))
}

pub fn session_id(id: &str) -> Result<(), String> {
    check(
        plain(id, MAX_SESSION_ID, |c| c.is_ascii_hexdigit() || c == '-'),
        || "invalid session id".into(),
    )
}

pub fn prompt(text: &str) -> Result<(), String> {
    if text.trim().is_empty() {
        return Err("the prompt is empty".into());
    }
    if text.chars().count() > MAX_PROMPT_CHARS {
        return Err(format!("the prompt is over {MAX_PROMPT_CHARS} characters"));
    }
    Ok(())
}

/// A skill or command name as the agent reports it: `code-review`, `plugin:skill`, `v1.2`.
pub fn skill_name(name: &str) -> Result<(), String> {
    check(
        plain(name, MAX_SKILL_NAME, |c| {
            c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | ':' | '.')
        }),
        || "invalid skill name".into(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn model_names_reject_flags_and_shell_characters() {
        assert!(model("sonnet").is_ok());
        assert!(model("claude-opus-5-5[1m]").is_ok());
        assert!(model("gpt-6.3").is_ok());
        assert!(model("--dangerously").is_err());
        assert!(model("x; rm -rf /").is_err());
        assert!(model("").is_err());
    }

    #[test]
    fn session_ids_are_uuid_shaped() {
        assert!(session_id("a8569b79-127f-4830-ae58-3a47d69ba97e").is_ok());
        assert!(session_id("../etc").is_err());
    }

    #[test]
    fn job_ids_allow_card_suffixes() {
        assert!(job_id("r-12ab:3").is_ok());
        assert!(job_id("bad id").is_err());
    }

    #[test]
    fn blank_prompts_are_refused() {
        assert!(prompt("  \n").is_err());
        assert!(prompt("do it").is_ok());
    }

    #[test]
    fn plain_words_are_short_and_from_the_allowed_set() {
        let digits = |c: char| c.is_ascii_digit();
        assert!(plain("123", 3, digits));
        assert!(!plain("1234", 3, digits));
        assert!(!plain("", 3, digits));
        assert!(!plain("1a", 3, digits));
    }
}
