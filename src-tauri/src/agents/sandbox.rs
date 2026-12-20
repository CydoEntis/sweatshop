//! Claude Code's own sandbox around the commands an agent runs: writes stay in the project
//! folder and the system's temporary folder, and the network reaches only the hosts listed
//! here. It covers Bash and what Bash starts, not Claude Code's own file tools, which the
//! permission mode still governs. Codex has its own sandbox, set by the permission mode.

use serde::Serialize;
use serde_json::json;

use crate::agents::programs;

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
