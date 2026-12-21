//! GPU drawing for the web view on Linux with NVIDIA's driver under Wayland.
//!
//! WebKitGTK before 2.54 turns hardware acceleration off there unless it is forced, so the whole window is painted by
//! one CPU thread and typing lags. Forcing it needs NVIDIA's explicit sync off as well: with it on, the window is
//! refused with a Wayland protocol error and the app exits.

/// WebKitGTK reads this before 2.54; later versions accelerate without it and ignore it.
const FORCE_GPU_RENDERER: &str = "WEBKIT_FORCE_DMABUF_RENDERER";
const DISABLE_EXPLICIT_SYNC: &str = "__NV_DISABLE_EXPLICIT_SYNC";
/// Set to `1` to leave the web view's drawing alone.
const OPT_OUT: &str = "SWEATSHOP_NO_GPU_FORCE";
/// Set by a person who chose how the web view draws; the app leaves that choice alone.
const DRAWING_CHOSEN_BY_USER: [&str; 3] = [
    "WEBKIT_DISABLE_COMPOSITING_MODE",
    "WEBKIT_DISABLE_DMABUF_RENDERER",
    FORCE_GPU_RENDERER,
];
const NVIDIA_KERNEL_MODULE: &str = "/sys/module/nvidia";

/// What the app adds to its own environment so the web view draws on the GPU. Nothing when the machine is not NVIDIA on
/// Wayland, when the person opted out or chose the drawing mode, or when explicit sync is set to stay on: forcing the
/// renderer then would stop the app from starting, and a slow window is better than none.
fn overrides(
    nvidia: bool,
    get: impl Fn(&str) -> Option<String>,
) -> Vec<(&'static str, &'static str)> {
    let set = |name: &str| get(name).filter(|value| !value.is_empty());
    let wayland = set("WAYLAND_DISPLAY").is_some()
        && !set("GDK_BACKEND").is_some_and(|backend| backend.starts_with("x11"));
    let opted_out = set(OPT_OUT).is_some_and(|value| value == "1");
    let chosen = DRAWING_CHOSEN_BY_USER
        .iter()
        .any(|name| set(name).is_some());
    let sync = set(DISABLE_EXPLICIT_SYNC);
    if !nvidia
        || !wayland
        || opted_out
        || chosen
        || sync.as_deref().is_some_and(|value| value != "1")
    {
        return Vec::new();
    }
    let mut added = vec![(FORCE_GPU_RENDERER, "1")];
    if sync.is_none() {
        added.push((DISABLE_EXPLICIT_SYNC, "1"));
    }
    added
}

/// Call first thing in `run`, before GTK and the web view read the environment.
pub fn prefer_gpu_drawing() {
    let nvidia = std::path::Path::new(NVIDIA_KERNEL_MODULE).exists();
    for (name, value) in overrides(nvidia, |name| std::env::var(name).ok()) {
        // SAFETY: called at the start of `run`, before any other thread exists to read or write the environment.
        unsafe { std::env::set_var(name, value) };
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn with(environment: &[(&str, &str)], nvidia: bool) -> Vec<(&'static str, &'static str)> {
        overrides(nvidia, |name| {
            environment
                .iter()
                .find(|(key, _)| *key == name)
                .map(|(_, value)| value.to_string())
        })
    }

    const WAYLAND: (&str, &str) = ("WAYLAND_DISPLAY", "wayland-1");

    #[test]
    fn nvidia_on_wayland_gets_the_renderer_forced_and_explicit_sync_off() {
        assert_eq!(
            with(&[WAYLAND], true),
            [(FORCE_GPU_RENDERER, "1"), (DISABLE_EXPLICIT_SYNC, "1")]
        );
        assert_eq!(
            with(&[WAYLAND, (DISABLE_EXPLICIT_SYNC, "1")], true),
            [(FORCE_GPU_RENDERER, "1")]
        );
    }

    #[test]
    fn everyone_else_is_left_alone() {
        assert!(with(&[WAYLAND], false).is_empty());
        assert!(with(&[], true).is_empty());
        assert!(with(&[WAYLAND, ("GDK_BACKEND", "x11")], true).is_empty());
        for chosen in [
            (DISABLE_EXPLICIT_SYNC, "0"),
            (OPT_OUT, "1"),
            ("WEBKIT_DISABLE_DMABUF_RENDERER", "1"),
        ] {
            assert!(with(&[WAYLAND, chosen], true).is_empty());
        }
    }
}
