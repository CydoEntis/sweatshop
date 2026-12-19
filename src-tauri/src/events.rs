use serde::Serialize;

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
    /// A new assistant message started, so the window can break the text into paragraphs.
    Paragraph,
    Tool {
        name: String,
        detail: String,
        subagent: bool,
    },
    Session {
        id: String,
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
