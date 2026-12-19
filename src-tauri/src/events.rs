use serde::{Deserialize, Serialize};
use tauri::ipc::Channel;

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
    },
    /// Only what the provider reported: tokens always, dollars only when the provider sends them.
    Usage {
        tokens: u64,
        cost_usd: Option<f64>,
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
}

/// How much the foreman may do on its own; each provider maps it to its own settings.
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PermissionMode {
    AcceptEdits,
    Plan,
    BypassPermissions,
}

pub fn send(channel: &Channel<WorkEvent>, event: WorkEvent) -> Result<(), String> {
    channel
        .send(event)
        .map_err(|e| format!("the window stopped listening: {e}"))
}

/// How a job ended, before the last event goes to the window.
pub enum Finish {
    Done,
    Cancelled,
}

/// Sends the job's last events: its error if it failed, then cancelled or done.
pub fn finish(channel: &Channel<WorkEvent>, outcome: Result<Finish, String>) -> Result<(), String> {
    let last = match outcome {
        Ok(Finish::Done) => WorkEvent::Done,
        Ok(Finish::Cancelled) => WorkEvent::Cancelled,
        Err(message) => {
            send(channel, WorkEvent::Error { message })?;
            WorkEvent::Done
        }
    };
    send(channel, last)
}

const DETAIL_MAX_CHARS: usize = 90;

/// One line, cut to fit a work log entry.
pub fn shorten(text: &str) -> String {
    let one_line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if one_line.chars().count() <= DETAIL_MAX_CHARS {
        return one_line;
    }
    let cut: String = one_line.chars().take(DETAIL_MAX_CHARS).collect();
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
    fn details_become_one_line() {
        assert_eq!(shorten("a\n  b\tc"), "a b c");
    }
}
