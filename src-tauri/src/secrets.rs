//! Keys the person gave Sweatshop for their ticket trackers, kept in the system's own secure
//! store: Credential Manager on Windows, the Keychain on a Mac, the desktop keyring on Linux.
//! They are never written to a file, logged or sent to the window. With no secure store, a key
//! isn't kept at all.

use std::sync::{Arc, OnceLock};

use keyring_core::{CredentialStore, Entry, Error};

const SERVICE: &str = "sweatshop";
const NO_STORE: &str = "this computer has no secure place to keep the key";

#[cfg(windows)]
fn platform_store() -> Result<Arc<CredentialStore>, Error> {
    let store: Arc<CredentialStore> = windows_native_keyring_store::Store::new()?;
    Ok(store)
}

#[cfg(target_os = "macos")]
fn platform_store() -> Result<Arc<CredentialStore>, Error> {
    let store: Arc<CredentialStore> = apple_native_keyring_store::keychain::Store::new()?;
    Ok(store)
}

#[cfg(target_os = "linux")]
fn platform_store() -> Result<Arc<CredentialStore>, Error> {
    let store: Arc<CredentialStore> = zbus_secret_service_keyring_store::Store::new()?;
    Ok(store)
}

fn store() -> Result<&'static Arc<CredentialStore>, String> {
    static STORE: OnceLock<Result<Arc<CredentialStore>, String>> = OnceLock::new();
    STORE
        .get_or_init(|| {
            platform_store().map_err(|e| {
                let hint = if cfg!(target_os = "linux") {
                    " (start your desktop's keyring, such as GNOME Keyring or KWallet)"
                } else {
                    ""
                };
                format!("{NO_STORE}: {e}{hint}")
            })
        })
        .as_ref()
        .map_err(Clone::clone)
}

fn entry(name: &str) -> Result<Entry, String> {
    Entry::new_in_store(store()?, SERVICE, name).map_err(|e| format!("{NO_STORE}: {e}"))
}

/// The store can wait on the system (a keyring prompt, D-Bus), so it never runs on the
/// async threads.
async fn off_thread<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tokio::task::spawn_blocking(work)
        .await
        .map_err(|e| format!("the secure store stopped: {e}"))?
}

/// The key saved under `name`, or None when there isn't one.
pub async fn get(name: &'static str) -> Result<Option<String>, String> {
    off_thread(move || match entry(name)?.get_password() {
        Ok(key) => Ok(Some(key)),
        Err(Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("couldn't read the saved key: {e}")),
    })
    .await
}

pub async fn set(name: &'static str, key: String) -> Result<(), String> {
    off_thread(move || {
        entry(name)?
            .set_password(&key)
            .map_err(|e| format!("couldn't save the key: {e}"))
    })
    .await
}

pub async fn remove(name: &'static str) -> Result<(), String> {
    off_thread(move || match entry(name)?.delete_credential() {
        Ok(()) | Err(Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("couldn't remove the saved key: {e}")),
    })
    .await
}
