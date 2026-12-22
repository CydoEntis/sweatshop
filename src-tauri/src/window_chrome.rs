//! Whether the desktop draws its own title bar and buttons around the window.
//!
//! The window has no system decorations, so the app draws minimise, maximise and close. A tiling compositor (Hyprland
//! with a bar plugin, Sway, i3, niri) can still put its own bar on every window, which leaves two sets of buttons. The
//! app cannot ask the compositor, so it goes by the session. `SWEATSHOP_WINDOW_CONTROLS` is `show` or `hide` to override.

const OVERRIDE: &str = "SWEATSHOP_WINDOW_CONTROLS";
const TILING: [&str; 12] = [
    "hyprland",
    "sway",
    "i3",
    "niri",
    "river",
    "bspwm",
    "dwm",
    "awesome",
    "qtile",
    "xmonad",
    "herbstluftwm",
    "leftwm",
];

fn system_bar(get: impl Fn(&str) -> Option<String>) -> bool {
    let set = |name: &str| get(name).filter(|value| !value.is_empty());
    match set(OVERRIDE).as_deref() {
        Some("show") => return false,
        Some("hide") => return true,
        _ => {}
    }
    if set("HYPRLAND_INSTANCE_SIGNATURE").is_some() {
        return true;
    }
    ["XDG_CURRENT_DESKTOP", "XDG_SESSION_DESKTOP"]
        .iter()
        .filter_map(|name| set(name))
        .any(|desktops| {
            desktops
                .to_lowercase()
                .split(':')
                .any(|desktop| TILING.contains(&desktop))
        })
}

/// True when the app should not draw its own window buttons.
#[tauri::command]
pub fn desktop_draws_title_bar() -> bool {
    cfg!(target_os = "linux") && system_bar(|name| std::env::var(name).ok())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn with(environment: &[(&str, &str)]) -> bool {
        system_bar(|name| {
            environment
                .iter()
                .find(|(key, _)| *key == name)
                .map(|(_, value)| value.to_string())
        })
    }

    #[test]
    fn tiling_sessions_draw_their_own_bar() {
        assert!(with(&[("XDG_CURRENT_DESKTOP", "Hyprland")]));
        assert!(with(&[("XDG_SESSION_DESKTOP", "sway")]));
        assert!(with(&[("XDG_CURRENT_DESKTOP", "ubuntu:i3")]));
        assert!(with(&[("HYPRLAND_INSTANCE_SIGNATURE", "abc")]));
    }

    #[test]
    fn other_desktops_keep_the_apps_buttons() {
        assert!(!with(&[]));
        assert!(!with(&[("XDG_CURRENT_DESKTOP", "GNOME")]));
        assert!(!with(&[("XDG_CURRENT_DESKTOP", "KDE")]));
    }

    #[test]
    fn the_override_wins() {
        assert!(!with(&[
            ("XDG_CURRENT_DESKTOP", "Hyprland"),
            (OVERRIDE, "show")
        ]));
        assert!(with(&[
            ("XDG_CURRENT_DESKTOP", "GNOME"),
            (OVERRIDE, "hide")
        ]));
    }
}
