//! Knowing when a foreman's `claude` process may be let go. Claude Code kills its background
//! helpers the moment its input closes after a reply, and wakes the foreman with a new turn
//! when one of them finishes, so the input stays open until no helper is left and no wake-up
//! turn is due.

use std::collections::{HashMap, HashSet};
use std::time::Duration;

use serde_json::Value;

/// How long a wake-up turn gets to begin after the last helper's notification.
pub const WAKE_GRACE: Duration = Duration::from_millis(1500);
/// Silence from Claude Code, with a turn open or helpers outstanding, after which it is let go.
pub const IDLE_CAP: Duration = Duration::from_secs(3 * 60 * 60);

/// The kinds of background task that hold an order open.
const HELD: [&str; 2] = ["local_agent", "local_bash"];

#[derive(Debug, PartialEq, Eq)]
pub enum Verdict {
    Wait,
    /// Nothing is left to wait for.
    Close,
    /// Nothing was heard for `IDLE_CAP`.
    GiveUp,
}

/// What the foreman's event stream says is still going on.
pub struct Hold {
    tasks: HashSet<String>,
    /// Each helper's task id by the `tool_use_id` its events carry, which is how the window knows it.
    task_ids: HashMap<String, String>,
    /// A turn began and its `result` hasn't come.
    turn_open: bool,
    /// A helper's notification came and the turn it wakes hasn't begun.
    wake_due: bool,
}

impl Hold {
    pub fn new() -> Self {
        Hold {
            tasks: HashSet::new(),
            task_ids: HashMap::new(),
            turn_open: true,
            wake_due: false,
        }
    }

    pub fn feed(&mut self, v: &Value) {
        let top_level = v["parent_tool_use_id"].is_null();
        match (v["type"].as_str(), v["subtype"].as_str()) {
            (Some("system"), Some("init")) => self.begin_turn(),
            (Some("system"), Some("background_tasks_changed")) => {
                self.tasks = crate::agents::run::items(&v["tasks"])
                    .filter(|t| held(t))
                    .filter_map(|t| t["task_id"].as_str().map(str::to_owned))
                    .collect();
            }
            (Some("system"), Some("task_started")) if held(v) => {
                if let Some(id) = v["task_id"].as_str() {
                    self.tasks.insert(id.to_owned());
                    if let Some(tool) = v["tool_use_id"].as_str() {
                        self.task_ids.insert(tool.to_owned(), id.to_owned());
                    }
                }
            }
            (Some("system"), Some("task_notification")) => {
                if let Some(id) = v["task_id"].as_str() {
                    self.tasks.remove(id);
                }
                self.wake_due = true;
            }
            (Some("assistant" | "stream_event"), _) if top_level => self.begin_turn(),
            (Some("result"), _) => self.turn_open = false,
            _ => {}
        }
    }

    /// The running task behind a helper the window knows by its `tool_use_id`.
    pub fn task_of(&self, tool_use_id: &str) -> Option<&str> {
        self.task_ids
            .get(tool_use_id)
            .filter(|task| self.tasks.contains(*task))
            .map(String::as_str)
    }

    /// The boss sent the foreman a message; its turn is on the way even if no event says so yet.
    ///
    /// Sent mid-turn it is taken in at the turn's next safe point and answered under the same
    /// `result`; sent between turns it starts its own (see the fixtures). Until an event shows
    /// which, a turn is due, so a `result` that came just before it can't close the input.
    pub fn said(&mut self) {
        self.turn_open = true;
        self.wake_due = true;
    }

    fn begin_turn(&mut self) {
        self.turn_open = true;
        self.wake_due = false;
    }

    /// What to do now, given how long ago the last event came.
    pub fn verdict(&self, quiet: Duration) -> Verdict {
        if quiet >= IDLE_CAP {
            Verdict::GiveUp
        } else if self.turn_open || !self.tasks.is_empty() || (self.wake_due && quiet < WAKE_GRACE)
        {
            Verdict::Wait
        } else {
            Verdict::Close
        }
    }

    /// How long until `verdict` could change with no event arriving.
    pub fn recheck_in(&self, quiet: Duration) -> Duration {
        let until = if self.wake_due && !self.turn_open && self.tasks.is_empty() {
            WAKE_GRACE
        } else {
            IDLE_CAP
        };
        until.saturating_sub(quiet).max(Duration::from_millis(1))
    }
}

fn held(task: &Value) -> bool {
    task["task_type"]
        .as_str()
        .is_some_and(|kind| HELD.contains(&kind))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const STOPPED: &str = include_str!("fixtures/helper_stopped.jsonl");
    const COMPLETED: &str = include_str!("fixtures/helper_completed.jsonl");
    /// A message sent while the foreman waited on its helper: it began a turn of its own.
    const SAID_BETWEEN: &str = include_str!("fixtures/say_between_turns.jsonl");
    /// A message sent while the foreman was busy: Claude Code took it in at a safe point and
    /// answered it under the turn's one `result`.
    const SAID_DURING: &str = include_str!("fixtures/say_mid_turn.jsonl");
    const SECOND: Duration = Duration::from_secs(1);

    fn replay(log: &str, upto: usize) -> Hold {
        let mut hold = Hold::new();
        for line in log.lines().take(upto) {
            hold.feed(&serde_json::from_str(line).unwrap());
        }
        hold
    }

    fn after_first_result(log: &str) -> usize {
        1 + log
            .lines()
            .position(|l| l.contains(r#""type":"result""#))
            .unwrap()
    }

    #[test]
    fn a_plain_order_is_let_go_at_its_result() {
        let mut hold = Hold::new();
        assert_eq!(hold.verdict(SECOND), Verdict::Wait);
        hold.feed(&json!({"type": "system", "subtype": "init"}));
        hold.feed(&json!({"type": "assistant", "parent_tool_use_id": null}));
        assert_eq!(hold.verdict(SECOND), Verdict::Wait);
        hold.feed(&json!({"type": "result", "subtype": "success"}));
        assert_eq!(hold.verdict(Duration::ZERO), Verdict::Close);
    }

    #[test]
    fn a_running_helper_holds_the_order_after_the_reply() {
        let hold = replay(COMPLETED, after_first_result(COMPLETED));
        assert_eq!(hold.tasks.len(), 1);
        assert_eq!(hold.verdict(30 * SECOND), Verdict::Wait);
    }

    #[test]
    fn the_wake_up_turn_is_waited_for_after_the_last_notification() {
        let last_notification = COMPLETED
            .lines()
            .collect::<Vec<_>>()
            .iter()
            .rposition(|l| l.contains("task_notification"))
            .unwrap();
        let mut hold = replay(COMPLETED, last_notification + 2);
        assert!(hold.tasks.is_empty());
        assert_eq!(hold.verdict(Duration::ZERO), Verdict::Wait);
        assert_eq!(hold.verdict(WAKE_GRACE), Verdict::Close);
        assert_eq!(
            hold.recheck_in(Duration::from_millis(500)),
            Duration::from_secs(1)
        );

        hold.feed(&json!({"type": "system", "subtype": "init"}));
        assert_eq!(hold.verdict(WAKE_GRACE * 4), Verdict::Wait);
        hold.feed(&json!({"type": "result", "subtype": "success"}));
        assert_eq!(hold.verdict(Duration::ZERO), Verdict::Close);
    }

    #[test]
    fn the_whole_recording_ends_with_nothing_outstanding() {
        for log in [COMPLETED, STOPPED] {
            let hold = replay(log, usize::MAX);
            assert!(hold.tasks.is_empty());
        }
        assert_eq!(
            replay(COMPLETED, usize::MAX).verdict(WAKE_GRACE),
            Verdict::Close
        );
    }

    #[test]
    fn a_helper_is_found_by_the_id_its_events_carry_while_it_runs() {
        let (tool, task) = ("toolu_A", "task1");
        let mut hold = Hold::new();
        hold.feed(&json!({"type": "system", "subtype": "task_started", "task_id": task, "tool_use_id": tool, "task_type": "local_agent"}));
        assert_eq!(hold.task_of(tool), Some(task));
        assert_eq!(hold.task_of("toolu_unknown"), None);
        hold.feed(&json!({"type": "system", "subtype": "task_notification", "task_id": task}));
        assert_eq!(hold.task_of(tool), None);
    }

    #[test]
    fn a_helpers_own_messages_do_not_open_the_foremans_turn() {
        let mut hold = replay(COMPLETED, after_first_result(COMPLETED));
        hold.feed(&json!({"type": "assistant", "parent_tool_use_id": "toolu_x"}));
        assert!(!hold.turn_open);
    }

    #[test]
    fn other_background_work_does_not_hold_the_order() {
        let mut hold = Hold::new();
        hold.feed(&json!({"type": "result"}));
        hold.feed(&json!({"type": "system", "subtype": "task_started", "task_id": "m", "task_type": "monitor"}));
        assert_eq!(hold.verdict(Duration::ZERO), Verdict::Close);
    }

    #[test]
    fn silence_past_the_cap_gives_up_whatever_is_going_on() {
        let mut hold = Hold::new();
        hold.feed(&json!({"type": "system", "subtype": "task_started", "task_id": "a", "task_type": "local_agent"}));
        assert_eq!(hold.verdict(IDLE_CAP - SECOND), Verdict::Wait);
        assert_eq!(hold.verdict(IDLE_CAP), Verdict::GiveUp);
        assert_eq!(hold.recheck_in(IDLE_CAP - SECOND), SECOND);
    }

    fn results(log: &str) -> usize {
        log.lines()
            .filter(|l| l.contains(r#""type":"result""#))
            .count()
    }

    #[test]
    fn a_message_between_turns_is_a_turn_of_its_own() {
        assert_eq!(results(SAID_BETWEEN), 4);
        let mut hold = Hold::new();
        let mut turns = 0;
        for line in SAID_BETWEEN.lines() {
            let v: Value = serde_json::from_str(line).unwrap();
            if v["subtype"] == "init" && turns == 2 {
                hold.said();
                assert_eq!(hold.verdict(Duration::from_secs(1)), Verdict::Wait);
            }
            turns += usize::from(v["subtype"] == "init");
            hold.feed(&v);
        }
        assert_eq!(hold.verdict(WAKE_GRACE), Verdict::Close);
    }

    #[test]
    fn a_message_during_a_turn_is_answered_under_its_one_result() {
        assert_eq!(results(SAID_DURING), 2);
        let mut hold = Hold::new();
        for line in SAID_DURING.lines() {
            hold.feed(&serde_json::from_str(line).unwrap());
        }
        assert_eq!(hold.verdict(WAKE_GRACE), Verdict::Close);
    }

    #[test]
    fn a_message_holds_the_input_open_even_when_the_turn_before_it_just_ended() {
        let mut hold = Hold::new();
        hold.feed(&json!({"type": "result"}));
        assert_eq!(hold.verdict(Duration::ZERO), Verdict::Close);
        hold.said();
        assert_eq!(hold.verdict(WAKE_GRACE * 4), Verdict::Wait);
        hold.feed(&json!({"type": "system", "subtype": "init"}));
        hold.feed(&json!({"type": "result"}));
        assert_eq!(hold.verdict(Duration::ZERO), Verdict::Close);

        // The turn that was running ends before the message is taken in; its own turn follows.
        hold.feed(&json!({"type": "assistant", "parent_tool_use_id": null}));
        hold.said();
        hold.feed(&json!({"type": "result"}));
        assert_eq!(hold.verdict(Duration::ZERO), Verdict::Wait);
        assert_eq!(hold.verdict(WAKE_GRACE), Verdict::Close);
    }
}
