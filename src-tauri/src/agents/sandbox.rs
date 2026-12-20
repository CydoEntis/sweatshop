//! How an agent is fenced in. Off, the agent's own sandbox, or a Docker container (see
//! `container`).
//!
//! The agent's own: Claude Code's sandbox around the commands it runs, where writes stay in the
//! project folder and the system's temporary folder and the network reaches only the hosts
//! listed here. It covers Bash and what Bash starts, not Claude Code's own file tools, which the
//! permission mode still governs. Codex always has its own sandbox, set by the permission mode.

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

use crate::agents::programs;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    #[default]
    Off,
    /// The agent's own sandbox: Claude Code's, or Codex's, which is on anyway.
    Agent,
    /// A container that sees only the project and the agent's login.
    Docker,
}

/// Before the modes there was a switch: `true` meant the agent's own sandbox. An unknown word
/// is off, the setting a person can see and change, not a guess at more protection.
impl<'de> Deserialize<'de> for Mode {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(untagged)]
        enum Saved {
            Switch(bool),
            Word(String),
        }
        Ok(match Saved::deserialize(d)? {
            Saved::Switch(true) => Mode::Agent,
            Saved::Switch(false) => Mode::Off,
            Saved::Word(w) => match w.as_str() {
                "agent" => Mode::Agent,
                "docker" => Mode::Docker,
                _ => Mode::Off,
            },
        })
    }
}

/// Where packages and code come from, so installs and pushes still work inside the sandbox.
const ALLOWED_HOSTS: [&str; 12] = [
    "github.com",
    "*.github.com",
    "*.githubusercontent.com",
    "registry.npmjs.org",
    "registry.yarnpkg.com",
    "crates.io",
    "*.crates.io",
    "pypi.org",
    "files.pythonhosted.org",
    "proxy.golang.org",
    "sum.golang.org",
    "rubygems.org",
];

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Support {
    pub available: bool,
    /// Why not, in the person's words, when it isn't.
    pub why: Option<String>,
}

/// Whether Claude Code can sandbox commands on this computer.
pub fn support() -> Support {
    let why = if cfg!(target_os = "macos") {
        None
    } else if cfg!(target_os = "linux") {
        let missing: Vec<&str> = ["bwrap", "socat"]
            .into_iter()
            .filter(|p| programs::find(p).is_none())
            .collect();
        (!missing.is_empty()).then(|| {
            format!(
                "install bubblewrap and socat to use it (missing: {})",
                missing.join(", ")
            )
        })
    } else {
        Some("Claude Code's sandbox runs on macOS, Linux and WSL2, not on Windows itself".into())
    };
    Support {
        available: why.is_none(),
        why,
    }
}

/// The settings that turn it on for one run. If it can't start after all, the run stops with
/// an error instead of going on unsandboxed, and a command can never step outside it.
pub fn settings() -> String {
    json!({
        "sandbox": {
            "enabled": true,
            "failIfUnavailable": true,
            "allowUnsandboxedCommands": false,
            "network": { "allowedDomains": ALLOWED_HOSTS },
        }
    })
    .to_string()
}

#[tauri::command]
pub fn sandbox_support() -> Support {
    support()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_old_switch_still_reads() {
        let read = |v: serde_json::Value| serde_json::from_value::<Mode>(v).unwrap();
        assert_eq!(read(json!(true)), Mode::Agent);
        assert_eq!(read(json!(false)), Mode::Off);
        assert_eq!(read(json!("docker")), Mode::Docker);
        assert_eq!(read(json!("vm")), Mode::Off);
    }

    #[test]
    fn the_settings_never_fall_back_to_unsandboxed() {
        let s: serde_json::Value = serde_json::from_str(&settings()).unwrap();
        assert_eq!(s["sandbox"]["enabled"], true);
        assert_eq!(s["sandbox"]["failIfUnavailable"], true);
        assert_eq!(s["sandbox"]["allowUnsandboxedCommands"], false);
        assert!(
            s["sandbox"]["network"]["allowedDomains"]
                .as_array()
                .unwrap()
                .iter()
                .any(|h| h == "registry.npmjs.org")
        );
    }
}
