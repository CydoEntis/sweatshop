//! Tickets kept as files in the repo's `.factory/tickets/`, one Markdown file each.

use std::fs;
use std::path::Path;

use super::{Listed, Page, Query};
use crate::factory::tickets;

pub fn list(repo: &Path, q: &Query) -> Result<Page, String> {
    let folder = tickets::ticket_folder(repo);
    let Ok(entries) = fs::read_dir(&folder) else {
        return Ok(Page::of(Vec::new(), false));
    };
    let words = q.search.as_deref().map(str::to_lowercase);
    let mut found: Vec<(std::time::SystemTime, Listed)> = entries
        .flatten()
        .filter_map(|e| {
            let path = e.path();
            let key = path.file_stem()?.to_str()?.to_owned();
            if path.extension()? != "md" || !tickets::key_ok(&key) {
                return None;
            }
            let body = fs::read_to_string(&path).ok()?;
            let title = tickets::title_of(&body);
            let hit = words
                .as_deref()
                .is_none_or(|w| title.to_lowercase().contains(w) || key.to_lowercase() == w);
            let changed = e.metadata().and_then(|m| m.modified()).ok()?;
            hit.then(|| {
                (
                    changed,
                    Listed {
                        source: "files",
                        key,
                        title,
                        ..Listed::default()
                    },
                )
            })
        })
        .collect();
    found.sort_by_key(|(changed, _)| std::cmp::Reverse(*changed));
    Ok(Page::of(found.into_iter().map(|(_, t)| t).collect(), false))
}

pub fn text(repo: &Path, key: &str) -> Result<String, String> {
    if !tickets::key_ok(key) {
        return Err(format!("{key:?} isn't a ticket file name"));
    }
    let path = tickets::ticket_file(repo, key);
    fs::read_to_string(&path).map_err(|_| format!("there's no ticket file {}", path.display()))
}
