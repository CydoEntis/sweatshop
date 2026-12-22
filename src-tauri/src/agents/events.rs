use serde::{Deserialize, Serialize};

/// What a running job reports to the window, one message at a time.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum WorkEvent {
    Text {
        text: String,
    },
    /// A new foreman message started, so the window can break the text into paragraphs.
    Paragraph,
    /// The foreman's own work: a command, an edit, a search.
    Tool {
        name: String,
        detail: String,
    },
    Session {
        id: String,
    },
    /// The foreman hired a helper agent for part of the job.
    Hire {
        id: String,
        task: String,
    },
    /// What a crew member is doing right now.
    CrewAction {
        id: String,
        detail: String,
    },
    CrewDone {
        id: String,
        outcome: CrewOutcome,
        summary: Option<String>,
        /// The agent's own words for why it ended early (its raw status), never made up here.
        reason: Option<String>,
    },
    /// A crew member started a tool call: what it is, what it touches, and the change for an edit.
    CrewStep {
        id: String,
        call_id: String,
        verb: String,
        target: String,
        /// Changed lines, each starting with "+ " or "- ".
        diff: Vec<String>,
    },
    /// A crew member's tool call finished, with the end of its output.
    CrewStepDone {
        id: String,
        call_id: String,
        output: Option<String>,
        failed: bool,
    },
    /// A crew member said something between tool calls.
    CrewThought {
        id: String,
        text: String,
    },
    /// Every token a crew member has used so far.
    CrewTokens {
        id: String,
        tokens: u64,
    },
    /// Only what the provider reported: tokens always, dollars only when the provider sends them.
    Usage {
        tokens: u64,
        cost_usd: Option<f64>,
    },
    /// How full the conversation's context is: what the last request carried, and the model's window when known.
    Context {
        tokens: Option<u64>,
        window: Option<u64>,
    },
    /// The agent shortened the conversation, with the context size before and after when it says.
    Compacted {
        before: Option<u64>,
        after: Option<u64>,
    },
    /// The boss said something to the foreman while it worked, and it was handed over.
    Said {
        text: String,
        images: Vec<String>,
    },
    Error {
        message: String,
    },
    Cancelled,
    Done,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum CrewOutcome {
    Done,
    Failed,
    Stopped,
    /// The boss fired this one helper while it worked.
    Fired,
}

/// How much the foreman may do on its own; each provider maps it to its own settings.
#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum PermissionMode {
    /// Only what the order's guard allows: a run with no screen can't ask for more. Codex
    /// reads only.
    Guarded,
    AcceptEdits,
    Auto,
    Plan,
    BypassPermissions,
}

/// How hard the foreman thinks; both providers take these names as they are.
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Effort {
    Low,
    Medium,
    High,
    Xhigh,
    Max,
}

impl Effort {
    pub fn flag(self) -> &'static str {
        match self {
            Effort::Low => "low",
            Effort::Medium => "medium",
            Effort::High => "high",
            Effort::Xhigh => "xhigh",
            Effort::Max => "max",
        }
    }
}

/// Where a running job's events go: the service's record of the job, which the window reads.
pub trait Sink: Sync {
    fn emit(&self, event: WorkEvent) -> Result<(), String>;
}

/// How a job ended, before the last event goes to the window.
pub enum Finish {
    Done,
    Cancelled,
}

/// Sends the job's last events: its error if it failed, then cancelled or done.
pub fn finish(sink: &dyn Sink, outcome: Result<Finish, String>) -> Result<(), String> {
    let last = match outcome {
        Ok(Finish::Done) => WorkEvent::Done,
        Ok(Finish::Cancelled) => WorkEvent::Cancelled,
        Err(message) => {
            sink.emit(WorkEvent::Error { message })?;
            WorkEvent::Done
        }
    };
    sink.emit(last)
}

const DETAIL_MAX_CHARS: usize = 90;
/// A command is kept longer than other details: the session shows it whole when opened.
const COMMAND_MAX_CHARS: usize = 600;
/// A helper's edit keeps at most this many changed lines.
pub const MAX_DIFF_LINES: usize = 120;
/// A command's output keeps its last this many lines.
pub const MAX_OUTPUT_LINES: usize = 40;
const MAX_LINE_CHARS: usize = 200;

/// The last lines of a tool's output, each cut to a sensible width.
pub fn output_tail(text: &str) -> Option<String> {
    let lines: Vec<&str> = text.lines().filter(|l| !l.trim().is_empty()).collect();
    if lines.is_empty() {
        return None;
    }
    let start = lines.len().saturating_sub(MAX_OUTPUT_LINES);
    Some(
        lines[start..]
            .iter()
            .map(|l| l.chars().take(MAX_LINE_CHARS).collect::<String>())
            .collect::<Vec<_>>()
            .join("\n"),
    )
}

/// A helper's tool call as its session shows it: the verb, what it touches, and for an edit
/// the changed lines.
pub type Step = (&'static str, String, Vec<String>);

/// One changed line, `sign` being "+" or "-", cut to a sensible width.
pub fn change_line(sign: &str, line: &str) -> String {
    let cut: String = line.chars().take(MAX_LINE_CHARS).collect();
    format!("{sign} {cut}")
}

/// An edit as changed lines: what went out, then what came in.
pub fn diff_lines(removed: &str, added: &str) -> Vec<String> {
    let mut lines: Vec<String> = removed.lines().map(|l| change_line("-", l)).collect();
    lines.extend(added.lines().map(|l| change_line("+", l)));
    lines.truncate(MAX_DIFF_LINES);
    lines
}

/// One line, cut to fit a work log entry.
pub fn shorten(text: &str) -> String {
    shorten_to(text, DETAIL_MAX_CHARS)
}

/// A shell command as one line, kept long enough to show what really ran.
pub fn shorten_command(text: &str) -> String {
    shorten_to(text, COMMAND_MAX_CHARS)
}

fn shorten_to(text: &str, max: usize) -> String {
    let one_line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if one_line.chars().count() <= max {
        return one_line;
    }
    let cut: String = one_line.chars().take(max).collect();
    format!("{cut}…")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn long_details_are_cut_on_characters() {
        let short = shorten(&"é".repeat(200));
        assert_eq!(short.chars().count(), DETAIL_MAX_CHARS + 1);
    }

    #[test]
    fn output_keeps_the_last_lines() {
        let text: String = (1..=60).map(|n| format!("line {n}\n")).collect();
        let tail = output_tail(&text).unwrap();
        assert!(tail.starts_with("line 21"));
        assert!(tail.ends_with("line 60"));
        assert_eq!(output_tail("  \n"), None);
    }

    #[test]
    fn diffs_show_removed_then_added() {
        assert_eq!(diff_lines("a\nb", "c"), vec!["- a", "- b", "+ c"]);
    }

    #[test]
    fn details_become_one_line() {
        assert_eq!(shorten("a\n  b\tc"), "a b c");
    }
}
