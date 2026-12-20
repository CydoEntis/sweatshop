//! Writing a file so that a reader, or a crash halfway through, never sees half of it.

use std::fs;
use std::path::Path;

/// Writes `text` beside the file, then renames it over the file in one step.
pub fn replace_file(path: &Path, text: &str) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| format!("couldn't make {}: {e}", dir.display()))?;
    }
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("file");
    let tmp = path.with_file_name(format!(".{name}.{}.tmp", std::process::id()));
    fs::write(&tmp, text)
        .and_then(|()| fs::rename(&tmp, path))
        .map_err(|e| {
            let _ = fs::remove_file(&tmp);
            format!("couldn't save {}: {e}", path.display())
        })
}
