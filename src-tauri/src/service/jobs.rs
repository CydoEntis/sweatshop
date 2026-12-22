use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard};

use tokio::sync::{mpsc, oneshot};

use crate::agents::run::{Control, Say};
use crate::service::lock;

/// What reaches a running job: the senders that stop it, fire a helper and talk to its foreman.
struct Handle {
    stop: oneshot::Sender<()>,
    fire: mpsc::UnboundedSender<String>,
    say: mpsc::UnboundedSender<Say>,
}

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
        let (say_tx, say) = mpsc::unbounded_channel();
        map.insert(
            id.to_owned(),
            Handle {
                stop,
                fire: fire_tx,
                say: say_tx,
            },
        );
        Ok(Control { cancel, fire, say })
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
            .is_some_and(|job| job.stop.send(()).is_ok())
    }

    /// True when the job is running and has been told to fire the helper.
    pub fn fire(&self, id: &str, helper: &str) -> bool {
        self.map()
            .get(id)
            .is_some_and(|job| job.fire.send(helper.to_owned()).is_ok())
    }

    /// True when the job is running and has been handed the message.
    pub fn say(&self, id: &str, say: Say) -> bool {
        self.map()
            .get(id)
            .is_some_and(|job| job.say.send(say).is_ok())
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

    #[test]
    fn a_message_reaches_only_a_running_job() {
        let jobs = Jobs::default();
        let say = || Say {
            text: "hi".into(),
            images: Vec::new(),
        };
        assert!(!jobs.say("a", say()));
        let mut job = jobs.register("a").unwrap();
        assert!(jobs.say("a", say()));
        assert_eq!(job.say.try_recv().unwrap().text, "hi");
        assert!(job.cancel.try_recv().is_err());
    }
}
