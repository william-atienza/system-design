//! Fault plans: declarative, deterministic faults that any model can run under, each one
//! visible in the trace.
//!
//! A [`FaultPlan`] is plain data: a list of faults, each with an id, a kind, a target (an
//! actor or an edge) and parameters, in the same shape as the run request's `faults` and the
//! scenario's `[[faults]]` in `lesson.toml`. Kind and parameter names are stable slugs
//! ([`FaultKind::as_str`], [`Param::as_str`]), so a plan written in a lesson, a URL fragment
//! or a request reads the same everywhere.
//!
//! [`crate::Engine::install_faults`] validates a plan against the declared actors and edges
//! and the kinds the model supports, echoes it into the trace header, and then applies it.
//! Faults use only the simulated clock and the run's seeded generator, so the same plan and
//! seed always give the same trace. [`crate::Engine::fault_report`] says how often each fault
//! took effect; a fault that matched nothing is reported there, never ignored.
//!
//! # The faults and their trace form
//!
//! Each kind has one canonical trace form, so one plan can never produce two different valid
//! traces (issue #47; `docs/trace-contract.md`, "Fault kinds").
//!
//! | Kind | Target | What the engine does | What the trace shows |
//! | --- | --- | --- | --- |
//! | `drop` | edge | Loses the matched message when it is sent. A request edge loses a request, a reply edge a response. | `send`, then `drop` with `reason: "fault"` at the same time |
//! | `delay` | edge | Adds `by` milliseconds to the matched message's latency. | `receive` with `delayed_by` |
//! | `duplicate` | edge | Delivers the matched message a second time, `after` milliseconds after the first delivery, under the same id. | a second `receive` of the same `msg` with `duplicate: true` |
//! | `reorder` | edge | Holds the matched message until the next message on the same edge has arrived (at most `hold` milliseconds), then delivers it. | `receive` with `reordered: true`, after the later message's `receive` |
//! | `crash-before-commit` | actor | Crashes the actor at its `nth` commit point, before it commits. | `state` `up` to `crashed` with `cause: "fault"`; later arrivals `drop` with `reason: "crash"` |
//! | `crash-after-commit` | actor | The same, after it commits and before it replies. | as above |
//! | `dependency-slow` | actor | From `at` for `for` milliseconds, adds `by` to every message the actor sends. | `state` `up` to `slow` and back; `receive` with `delayed_by` |
//! | `dependency-down` | actor | From `at` for `for` milliseconds, loses every message that arrives at the actor. | `state` `up` to `down` and back; `drop` with `reason: "fault"` |
//! | `partition` | actor or edge | From `at` for `for` milliseconds, cuts the edge (or every edge of the actor); a message in transit at any time in the window is lost. | `drop` with `reason: "partition"`; for an actor also `state` `connected` to `partitioned` and back |
//! | `clock-skew` | actor | From `at` for `for` milliseconds, the actor's clock reads `by` milliseconds off ([`crate::Engine::local_millis`]). | `state` `in-sync` to `skewed` and back |
//! | `inject-message` | edge | Forges a message with operation `op` at time `at`; or, with `replay: true`, replays a copy of the matched message `after` milliseconds after it arrives. | `send` with `injected: true` (a replay also has its own id and `duplicate_of`, and its first `receive` has `duplicate: true`) |
//! | `replica-lag` | actor | From `at` for `for` milliseconds, the replica serves data `by` milliseconds old ([`crate::Engine::replica_lag`]). | `state` `in-sync` to `lagging` and back |
//! | `policy-bypass` | actor | From `at` for `for` milliseconds, the actor's policy check fails open ([`crate::Engine::policy_bypassed`]). | `state` `enforcing` to `bypassed` and back |
//! | `late-return` | edge | `after` milliseconds after a matched rail item is due at the rail, if it arrived, the rail returns it, in whole or for `amount` ([`late_return`]). | `state` on the rail actor for the item's `ref`, `settled` to `returned`; then the return the adapter sends ([`rail_hooks::RailHooks::on_return`]) |
//! | `file-replay` | edge | `after` milliseconds after a matched batch file is due, delivers it again, whole: same `ref` (file identifier) and `amount` (control total) ([`file_replay`]). | a `send` with `injected: true`, its own id and `duplicate_of`; its `receive` has `duplicate: true` |
//! | `concurrent-pair` | actor | At `at`, launches the model's two declared requests and hands it their atomic steps in one interleaving: the `schedule` parameter (text such as `abba`), or else the one the seed picks ([`concurrent`]). | two `state` events, one per request (`ref`), `queued` to `processing`, sharing the `concurrent` group named by the fault id; then the model's steps in schedule order |
//!
//! Message faults match the sends a model makes on the target edge, counted from 1, with the
//! parameters `op` (only messages with this operation), `nth` (the first match to fault,
//! default 1), `count` (how many matches from there, default 1) and `chance` (a rate in
//! `(0, 1]`; each match in the range is faulted with this probability, drawn from the run's
//! generator). Messages the engine makes for `inject-message` are never matched, so faults
//! cannot cascade. Time windows take `at` (start, default 0) and `for` (length, default to
//! the end of the run). Durations are quantities in `milliseconds`, counts in `messages`
//! (`commits` for a crash's `nth`).

mod apply;
pub mod concurrent;
mod error;
pub mod file_replay;
pub mod late_return;
mod plan;
pub mod preset;
pub mod rail_hooks;
pub mod schedule;

pub(crate) use apply::{Cut, FaultState, INJECTED_PREFIX, SendFate};
pub use apply::{FaultOutcome, FaultReport};
pub use concurrent::Step;
pub use error::{FaultError, FaultProblem};
pub use plan::{
    CrashPoint, Fault, FaultPlan, Forge, MAX_FAULT_MILLIS, MAX_MATCH, Match, Param, Spec, Target,
    Window,
};
pub use preset::Preset;
pub use rail_hooks::{RailEvent, RailHooks, RailItem, RailReturn, RailStatus};
pub use schedule::{Lane, LaneSpec, MAX_LANE_STEPS, PairShape, Schedule};

use core::fmt;

/// The standard faults ("Scenarios and fault injection"). The names are the closed set that
/// `lesson-schema`'s `FaultKind` already uses, so lessons and the engine agree.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum FaultKind {
    /// `drop`: a message is lost on an edge.
    Drop,
    /// `delay`: a message arrives late.
    Delay,
    /// `duplicate`: a message is delivered twice under the same id.
    Duplicate,
    /// `reorder`: a message is overtaken by the next one on its edge.
    Reorder,
    /// `crash-before-commit`: an actor crashes before it commits.
    CrashBeforeCommit,
    /// `crash-after-commit`: an actor crashes after it commits, before it replies.
    CrashAfterCommit,
    /// `dependency-slow`: a dependency answers slowly.
    DependencySlow,
    /// `dependency-down`: a dependency does not answer.
    DependencyDown,
    /// `partition`: two parts of the system cannot reach each other.
    Partition,
    /// `clock-skew`: an actor's clock is off.
    ClockSkew,
    /// `inject-message`: a forged or replayed message is injected.
    InjectMessage,
    /// `replica-lag`: a replica serves stale data.
    ReplicaLag,
    /// `policy-bypass`: a policy check is skipped (fail-open).
    PolicyBypass,
    /// `concurrent-pair`: two requests run concurrently and their steps interleave.
    ConcurrentPair,
    /// `late-return`: a rail returns a completed item after a delay.
    LateReturn,
    /// `file-replay`: a batch file is delivered again, whole.
    FileReplay,
}

/// What a fault kind may target.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TargetClass {
    /// A declared edge.
    Edge,
    /// A declared actor.
    Actor,
    /// Either an actor or an edge.
    Either,
}

impl FaultKind {
    /// Every kind, in declaration order.
    pub const ALL: [Self; 16] = [
        Self::Drop,
        Self::Delay,
        Self::Duplicate,
        Self::Reorder,
        Self::CrashBeforeCommit,
        Self::CrashAfterCommit,
        Self::DependencySlow,
        Self::DependencyDown,
        Self::Partition,
        Self::ClockSkew,
        Self::InjectMessage,
        Self::ReplicaLag,
        Self::PolicyBypass,
        Self::ConcurrentPair,
        Self::LateReturn,
        Self::FileReplay,
    ];

    /// The stable identifier, as written in the trace, `lesson.toml` and the URL fragment.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Drop => "drop",
            Self::Delay => "delay",
            Self::Duplicate => "duplicate",
            Self::Reorder => "reorder",
            Self::CrashBeforeCommit => "crash-before-commit",
            Self::CrashAfterCommit => "crash-after-commit",
            Self::DependencySlow => "dependency-slow",
            Self::DependencyDown => "dependency-down",
            Self::Partition => "partition",
            Self::ClockSkew => "clock-skew",
            Self::InjectMessage => "inject-message",
            Self::ReplicaLag => "replica-lag",
            Self::PolicyBypass => "policy-bypass",
            Self::ConcurrentPair => "concurrent-pair",
            Self::LateReturn => "late-return",
            Self::FileReplay => "file-replay",
        }
    }

    /// The kind with this identifier, if there is one.
    #[must_use]
    pub fn from_name(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|k| k.as_str() == name)
    }

    /// What this kind may target.
    #[must_use]
    pub const fn target_class(self) -> TargetClass {
        match self {
            Self::Drop
            | Self::Delay
            | Self::Duplicate
            | Self::Reorder
            | Self::InjectMessage
            | Self::LateReturn
            | Self::FileReplay => TargetClass::Edge,
            Self::Partition => TargetClass::Either,
            Self::CrashBeforeCommit
            | Self::CrashAfterCommit
            | Self::DependencySlow
            | Self::DependencyDown
            | Self::ClockSkew
            | Self::ReplicaLag
            | Self::PolicyBypass
            | Self::ConcurrentPair => TargetClass::Actor,
        }
    }
}

impl fmt::Display for FaultKind {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}
