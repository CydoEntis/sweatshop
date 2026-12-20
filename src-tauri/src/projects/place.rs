//! Where a project lives: a folder on this computer, or one on another machine over ssh.

use std::path::{Path, PathBuf};

use tauri::Manager;

use crate::remote::{self, Machine};

#[derive(Debug, Clone)]
pub enum Place {
    Here(PathBuf),
    There(Machine, String),
}

impl Place {
    /// The folder the frontend named, checked: it must exist here, or be a full path there.
    pub fn open(folder: &str, machine: Option<Machine>) -> Result<Place, String> {
        match machine {
            None => check_folder(folder).map(Place::Here),
            Some(machine) => {
                remote::check_host(&machine.host)?;
                remote::check_path(folder)?;
                Ok(Place::There(machine, folder.to_owned()))
            }
        }
    }

    /// The path, as the provider and the boss see it.
    pub fn shown(&self) -> String {
        match self {
            Place::Here(path) => path.to_string_lossy().into_owned(),
            Place::There(_, path) => path.clone(),
        }
    }

    pub fn machine(&self) -> Option<&Machine> {
        match self {
            Place::Here(_) => None,
            Place::There(machine, _) => Some(machine),
        }
    }

    /// A path git or a script printed: full paths stand alone, others are inside this folder.
    pub fn at(&self, path: &str) -> Place {
        match self {
            Place::Here(dir) => Place::Here(dir.join(path)),
            Place::There(machine, _) if path.starts_with('/') => {
                Place::There(machine.clone(), path.to_owned())
            }
            Place::There(machine, dir) => Place::There(machine.clone(), remote::join(dir, path)),
        }
    }

    /// The same kind of place at another path.
    pub fn with_path(&self, path: &str) -> Place {
        match self {
            Place::Here(_) => Place::Here(PathBuf::from(path)),
            Place::There(machine, _) => Place::There(machine.clone(), path.to_owned()),
        }
    }

    /// Whether anything is at the place already.
    pub async fn exists(&self) -> Result<bool, String> {
        match self {
            Place::Here(path) => Ok(path.exists()),
            Place::There(machine, path) => remote::exists(machine, path).await,
        }
    }

    /// The folder's last part and the folder it sits in.
    pub fn split(&self) -> (String, Place) {
        match self {
            Place::Here(dir) => {
                let name = dir
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_else(|| "project".into());
                let parent = dir.parent().unwrap_or(dir).to_path_buf();
                (name, Place::Here(parent))
            }
            Place::There(machine, dir) => {
                let trimmed = dir.trim_end_matches('/');
                let (parent, name) = trimmed.rsplit_once('/').unwrap_or(("", trimmed));
                let parent = if parent.is_empty() { "/" } else { parent };
                let name = if name.is_empty() { "project" } else { name };
                (
                    name.to_owned(),
                    Place::There(machine.clone(), parent.to_owned()),
                )
            }
        }
    }
}

/// A path a tool reported, kept only if it stays inside its folder: no `..`, not absolute.
pub fn safe_relative(path: &str) -> bool {
    !path.is_empty()
        && !path.starts_with('/')
        && !path.starts_with('\\')
        && !Path::new(path).is_absolute()
        && !path.chars().any(char::is_control)
        && path
            .split(['/', '\\'])
            .all(|part| part != ".." && !part.contains(':'))
}

/// Makes a folder on this computer and any it sits in.
pub fn make_folder(dir: &Path) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| format!("couldn't make {}: {e}", dir.display()))
}

/// Sweatshop's own data folder on this computer.
pub fn data_folder(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|e| format!("no data folder for Sweatshop: {e}"))
}

pub fn check_folder(folder: &str) -> Result<PathBuf, String> {
    let path = Path::new(folder)
        .canonicalize()
        .map_err(|e| format!("can't open the folder {folder}: {e}"))?;
    if !path.is_dir() {
        return Err(format!("{} is not a folder", path.display()));
    }
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn there(path: &str) -> Place {
        Place::There(
            Machine {
                host: "pi".into(),
                port: None,
            },
            path.into(),
        )
    }

    #[test]
    fn far_paths_join_and_split_with_slashes() {
        let place = there("/home/me/app");
        assert_eq!(place.at("src/main.rs").shown(), "/home/me/app/src/main.rs");
        assert_eq!(place.at("/tmp/x").shown(), "/tmp/x");
        let (name, parent) = place.split();
        assert_eq!(name, "app");
        assert_eq!(parent.shown(), "/home/me");
        assert_eq!(there("/app").split().1.shown(), "/");
    }

    #[test]
    fn relative_paths_cannot_climb_out() {
        assert!(safe_relative("src/a.rs"));
        for bad in ["", "/etc/passwd", "../x", "a/../../b", "C:\\x", "a\nb"] {
            assert!(!safe_relative(bad), "{bad:?}");
        }
    }
}
