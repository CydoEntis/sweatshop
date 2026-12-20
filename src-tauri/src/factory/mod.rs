//! The factory: tickets go in, and each one moves down a fixed line of stations (intake,
//! spec, build, checks, review, sign-off) until it is a draft pull request. The rules and the
//! files are Maiker Factory's, so a repository set up for that plugin works here unchanged;
//! Sweatshop's background service runs the line itself instead of an agent following a script.

pub mod browse;
pub mod config;
pub mod driver;
pub mod forge;
pub mod gate;
pub mod git;
pub mod job;
pub mod line;
pub mod pipeline;
pub mod prompts;
pub mod runner;
pub mod settings;
pub mod shell;
pub mod state;
pub mod tickets;
pub mod window;
