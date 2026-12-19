//! Chat with OpenAI's API, streamed. Requests go from here, so the key never enters the window.

use std::time::Duration;

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::ipc::Channel;
use tauri::{AppHandle, State};

use crate::events::WorkEvent;
use crate::jobs::Jobs;
use crate::{key, validate};

const API_BASE: &str = "https://api.openai.com/v1";
const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
/// Long enough for a slow model to think before its first token, short enough to notice a dead stream.
const READ_TIMEOUT: Duration = Duration::from_secs(180);
const MAX_MESSAGES: usize = 400;
const NOT_CHAT_MODELS: [&str; 9] = [
    "audio",
    "realtime",
    "tts",
    "transcribe",
    "image",
    "search",
    "embedding",
    "moderation",
    "instruct",
];

pub fn http_client() -> reqwest::Client {
    reqwest::Client::builder()
        .connect_timeout(CONNECT_TIMEOUT)
        .read_timeout(READ_TIMEOUT)
        .build()
        .expect("the HTTP client settings are fixed and valid")
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    System,
    User,
    Assistant,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct ChatMessage {
    role: Role,
    content: String,
}

fn require_key(app: &AppHandle) -> Result<String, String> {
    key::load(app)?.ok_or_else(|| "no OpenAI API key: add one in Settings".into())
}

/// The message in an OpenAI error body, without echoing anything we sent.
fn api_error(status: reqwest::StatusCode, body: &str) -> String {
    if status == reqwest::StatusCode::UNAUTHORIZED {
        return "OpenAI rejected the API key".into();
    }
    let detail = serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|v| v["error"]["message"].as_str().map(str::to_owned))
        .unwrap_or_else(|| {
            status
                .canonical_reason()
                .unwrap_or("unknown error")
                .to_owned()
        });
    format!("OpenAI said {}: {detail}", status.as_u16())
}

#[tauri::command]
pub async fn list_models(
    app: AppHandle,
    http: State<'_, reqwest::Client>,
) -> Result<Vec<String>, String> {
    let key = require_key(&app)?;
    let response = http
        .get(format!("{API_BASE}/models"))
        .bearer_auth(key)
        .send()
        .await
        .map_err(|e| format!("couldn't reach OpenAI: {e}"))?;
    let status = response.status();
    let body = response
        .text()
        .await
        .map_err(|e| format!("couldn't read OpenAI's reply: {e}"))?;
    if !status.is_success() {
        return Err(api_error(status, &body));
    }
    let v: Value = serde_json::from_str(&body)
        .map_err(|e| format!("OpenAI sent a model list we can't read: {e}"))?;
    let mut ids: Vec<String> = v["data"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|m| m["id"].as_str())
        .filter(|id| is_chat_model(id))
        .map(str::to_owned)
        .collect();
    ids.sort_unstable_by(|a, b| b.cmp(a));
    Ok(ids)
}

fn is_chat_model(id: &str) -> bool {
    let family = id.starts_with("gpt-")
        || id.starts_with("chatgpt-")
        || (id.starts_with('o') && id.chars().nth(1).is_some_and(|c| c.is_ascii_digit()));
    family && !NOT_CHAT_MODELS.iter().any(|word| id.contains(word))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatRun {
    job_id: String,
    model: String,
    messages: Vec<ChatMessage>,
}

#[tauri::command]
pub async fn chat_stream(
    app: AppHandle,
    jobs: State<'_, Jobs>,
    http: State<'_, reqwest::Client>,
    run: ChatRun,
    on_event: Channel<WorkEvent>,
) -> Result<(), String> {
    validate::job_id(&run.job_id)?;
    validate::model(&run.model)?;
    if run.messages.is_empty() || run.messages.len() > MAX_MESSAGES {
        return Err(format!("a chat needs 1 to {MAX_MESSAGES} messages"));
    }
    for message in &run.messages {
        if message.content.chars().count() > validate::MAX_PROMPT_CHARS {
            return Err("one message in the chat is too long".into());
        }
    }
    let key = require_key(&app)?;
    let mut cancel = jobs.register(&run.job_id)?;
    let request = async {
        let body = json!({
            "model": run.model,
            "messages": run.messages,
            "stream": true,
            "stream_options": { "include_usage": true },
        });
        let response = http
            .post(format!("{API_BASE}/chat/completions"))
            .bearer_auth(&key)
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("couldn't reach OpenAI: {e}"))?;
        let status = response.status();
        if !status.is_success() {
            let body = response.text().await.unwrap_or_default();
            return Err(api_error(status, &body));
        }
        let mut stream = response.bytes_stream();
        let mut pending: Vec<u8> = Vec::new();
        while let Some(chunk) = stream.next().await {
            let chunk = chunk.map_err(|e| format!("the stream from OpenAI broke: {e}"))?;
            pending.extend_from_slice(&chunk);
            // Lines are cut on bytes so a character split across two chunks is joined first.
            while let Some(end) = pending.iter().position(|&b| b == b'\n') {
                let line: Vec<u8> = pending.drain(..=end).collect();
                let line = String::from_utf8_lossy(&line);
                match parse_sse_line(line.trim_end()) {
                    SseLine::Events(events) => {
                        for event in events {
                            on_event
                                .send(event)
                                .map_err(|e| format!("the window stopped listening: {e}"))?;
                        }
                    }
                    SseLine::End => return Ok(()),
                }
            }
        }
        Ok(())
    };
    let outcome = tokio::select! {
        _ = &mut cancel => Ok(false),
        result = request => result.map(|()| true),
    };
    jobs.finish(&run.job_id);
    let last = match outcome {
        Ok(true) => WorkEvent::Done,
        Ok(false) => WorkEvent::Cancelled,
        Err(message) => {
            on_event
                .send(WorkEvent::Error { message })
                .map_err(|e| format!("the window stopped listening: {e}"))?;
            WorkEvent::Done
        }
    };
    on_event
        .send(last)
        .map_err(|e| format!("the window stopped listening: {e}"))
}

#[derive(Debug, PartialEq)]
enum SseLine {
    Events(Vec<WorkEvent>),
    End,
}

/// Reads one line of OpenAI's server-sent event stream.
fn parse_sse_line(line: &str) -> SseLine {
    let Some(data) = line.strip_prefix("data:").map(str::trim_start) else {
        // Blank separators, comments and "event:" lines carry no chat data.
        return SseLine::Events(Vec::new());
    };
    if data == "[DONE]" {
        return SseLine::End;
    }
    let Ok(v) = serde_json::from_str::<Value>(data) else {
        return SseLine::Events(vec![WorkEvent::Error {
            message: "OpenAI sent a chunk we can't read".into(),
        }]);
    };
    let mut events = Vec::new();
    if let Some(message) = v["error"]["message"].as_str() {
        events.push(WorkEvent::Error {
            message: message.to_owned(),
        });
    }
    if let Some(text) = v["choices"][0]["delta"]["content"]
        .as_str()
        .filter(|t| !t.is_empty())
    {
        events.push(WorkEvent::Text {
            text: text.to_owned(),
        });
    }
    if let Some(tokens) = v["usage"]["total_tokens"].as_u64() {
        events.push(WorkEvent::Usage {
            tokens,
            cost_usd: None,
        });
    }
    SseLine::Events(events)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn content_deltas_become_text() {
        let line = r#"data: {"choices":[{"delta":{"content":"Hi"}}]}"#;
        assert_eq!(
            parse_sse_line(line),
            SseLine::Events(vec![WorkEvent::Text { text: "Hi".into() }])
        );
    }

    #[test]
    fn the_last_chunk_reports_usage() {
        let line = r#"data: {"choices":[],"usage":{"prompt_tokens":5,"completion_tokens":7,"total_tokens":12}}"#;
        assert_eq!(
            parse_sse_line(line),
            SseLine::Events(vec![WorkEvent::Usage {
                tokens: 12,
                cost_usd: None
            }])
        );
    }

    #[test]
    fn done_ends_the_stream() {
        assert_eq!(parse_sse_line("data: [DONE]"), SseLine::End);
    }

    #[test]
    fn other_lines_are_skipped() {
        assert_eq!(parse_sse_line(""), SseLine::Events(Vec::new()));
        assert_eq!(parse_sse_line(": keep-alive"), SseLine::Events(Vec::new()));
    }

    #[test]
    fn errors_in_the_stream_are_reported() {
        let line = r#"data: {"error":{"message":"overloaded"}}"#;
        assert_eq!(
            parse_sse_line(line),
            SseLine::Events(vec![WorkEvent::Error {
                message: "overloaded".into()
            }])
        );
    }

    #[test]
    fn only_chat_models_are_listed() {
        assert!(is_chat_model("gpt-5.2"));
        assert!(is_chat_model("o4-mini"));
        assert!(!is_chat_model("gpt-4o-realtime-preview"));
        assert!(!is_chat_model("text-embedding-3-large"));
        assert!(!is_chat_model("omni-moderation-latest"));
        assert!(!is_chat_model("dall-e-3"));
    }

    #[test]
    fn a_bad_key_never_echoes_the_body() {
        let message = api_error(
            reqwest::StatusCode::UNAUTHORIZED,
            r#"{"error":{"message":"Incorrect API key provided: sk-abc"}}"#,
        );
        assert_eq!(message, "OpenAI rejected the API key");
    }
}
