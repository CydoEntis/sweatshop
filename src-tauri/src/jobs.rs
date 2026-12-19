use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard};

use tauri::State;
use tokio::sync::oneshot;

use crate::validate;

/// Running jobs by id, each with the sender that tells it to stop.
#[derive(Default)]
pub struct Jobs(Mutex<HashMap<String, oneshot::Sender<()>>>);

impl Jobs {
    fn map(&self) -> MutexGuard<'_, HashMap<String, oneshot::Sender<()>>> {
        // A panic while holding the lock leaves a plain map behind; it is still safe to use.
        self.0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn register(&self, id: &str) -> Result<oneshot::Receiver<()>, String> {
        let mut map = self.map();
        if map.contains_key(id) {
            return Err(format!("job {id} is already running"));
        }
        let (tx, rx) = oneshot::channel();
        map.insert(id.to_owned(), tx);
        Ok(rx)
    }

    pub fn finish(&self, id: &str) {
        self.map().remove(id);
    }

    /// True when the job was running and has been told to stop.
    pub fn stop(&self, id: &str) -> bool {
        match self.map().remove(id) {
            // The job may finish between the lookup and the send; then there is nothing to stop.
            Some(tx) => tx.send(()).is_ok(),
            None => false,
        }
    }
}

#[tauri::command]
pub fn stop_job(jobs: State<'_, Jobs>, job_id: String) -> Result<bool, String> {
    validate::job_id(&job_id)?;
    Ok(jobs.stop(&job_id))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_job_id_runs_once_at_a_time() {
        let jobs = Jobs::default();
        let _rx = jobs.register("a").unwrap();
        assert!(jobs.register("a").is_err());
        jobs.finish("a");
        assert!(jobs.register("a").is_ok());
    }

    #[test]
    fn stop_signals_the_running_job() {
        let jobs = Jobs::default();
        let mut rx = jobs.register("a").unwrap();
        assert!(jobs.stop("a"));
        assert!(rx.try_recv().is_ok());
        assert!(!jobs.stop("a"));
    }
}
