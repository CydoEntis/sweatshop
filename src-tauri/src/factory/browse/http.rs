//! Requests to a tracker's API. Answers are read as JSON, and a refusal says what to do.

use std::sync::OnceLock;
use std::time::Duration;

use reqwest::{Client, RequestBuilder, StatusCode, redirect};
use serde_json::Value;

/// A tracker that never answers must not leave the picker spinning.
const LIMIT: Duration = Duration::from_secs(30);
const MAX_REASON: usize = 200;

pub fn client() -> Result<&'static Client, String> {
    static CLIENT: OnceLock<Result<Client, String>> = OnceLock::new();
    CLIENT
        .get_or_init(|| {
            // The updater uses ring too, and whichever installs first wins, so the result is
            // ignored. ring stays because its post-quantum successor, aws-lc-rs, needs a C
            // toolchain on every machine that builds Sweatshop.
            #[allow(deprecated)]
            let _ = rustls::crypto::ring::default_provider().install_default();
            Client::builder()
                .timeout(LIMIT)
                .user_agent(concat!("Sweatshop/", env!("CARGO_PKG_VERSION")))
                // A redirect would carry the key to wherever it points.
                .redirect(redirect::Policy::none())
                .build()
                .map_err(|e| format!("couldn't start the web client: {e}"))
        })
        .as_ref()
        .map_err(Clone::clone)
}

/// What a tracker said was wrong, from the usual places it says it.
fn reason(body: &Value) -> Option<String> {
    let said = body["errors"][0]["message"]
        .as_str()
        .or_else(|| body["detail"].as_str())
        .or_else(|| body["error"].as_str())?;
    Some(said.chars().take(MAX_REASON).collect())
}

pub async fn json(request: RequestBuilder, tracker: &str) -> Result<Value, String> {
    let answer = request
        .send()
        .await
        .map_err(|e| format!("couldn't reach {tracker}: {}", e.without_url()))?;
    let status = answer.status();
    let body: Value = answer.json().await.unwrap_or(Value::Null);
    if matches!(status, StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN) {
        return Err(format!(
            "{tracker} didn't accept the key: check it in Settings"
        ));
    }
    if !status.is_success() {
        let why = reason(&body).map(|r| format!(": {r}")).unwrap_or_default();
        return Err(format!("{tracker} answered {status}{why}"));
    }
    Ok(body)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reasons_come_from_the_usual_places() {
        assert_eq!(
            reason(&json!({"errors": [{"message": "bad filter"}]})).as_deref(),
            Some("bad filter")
        );
        assert_eq!(
            reason(&json!({"detail": "Not found."})).as_deref(),
            Some("Not found.")
        );
        assert_eq!(reason(&json!({})), None);
    }
}
