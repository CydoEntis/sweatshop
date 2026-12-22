use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard};

use tokio::sync::{mpsc, oneshot};

use crate::agents::run::Control;
use crate::service::lock;

/// What reaches a running job: the sender that stops it and the one that fires a helper.
type Handle = (oneshot::Sender<()>, mpsc::UnboundedSender<String>);

/// Running jobs by id.
#[derive(Default)]
pub struct Jobs(Mutex<HashMap<String, Handle>>);

impl Jobs {
    fn map(&self) -> MutexGuard<'_, HashMap<String, Handle>> {
        lock(&self.0)
    }

    pub fn register(&self, id: &str) -> Result<Control, String> {
        let mut map = self.map();
        if map.contains_key(id) {
            return Err(format!("job {id} is already running"));
        }
        let (stop, cancel) = oneshot::channel();
        let (fire_tx, fire) = mpsc::unbounded_channel();
        map.insert(id.to_owned(), (stop, fire_tx));
        Ok(Control { cancel, fire })
    }

    pub fn finish(&self, id: &str) {
        self.map().remove(id);
    }

    pub fn running(&self) -> usize {
        self.map().len()
    }

    /// True when the job was running and has been told to stop.
    pub fn stop(&self, id: &str) -> bool {
        // The job may finish between the lookup and the send; then there is nothing to stop.
        self.map()
            .remove(id)
            .is_some_and(|(stop, _)| stop.send(()).is_ok())
    }

    /// True when the job is running and has been told to fire the helper.
    pub fn fire(&self, id: &str, helper: &str) -> bool {
        self.map()
            .get(id)
            .is_some_and(|(_, fire)| fire.send(helper.to_owned()).is_ok())
    }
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
        let mut job = jobs.register("a").unwrap();
        assert!(jobs.stop("a"));
        assert!(job.cancel.try_recv().is_ok());
        assert!(!jobs.stop("a"));
    }

    #[test]
    fn a_helper_is_fired_only_in_a_running_job() {
        let jobs = Jobs::default();
        assert!(!jobs.fire("a", "h1"));
        let mut job = jobs.register("a").unwrap();
        assert!(jobs.fire("a", "h1"));
        assert_eq!(job.fire.try_recv().unwrap(), "h1");
        // Firing a helper leaves the job running.
        assert!(job.cancel.try_recv().is_err());
        jobs.finish("a");
        assert!(!jobs.fire("a", "h1"));
    }
}
