//! Applying a validated plan during a run: which faults hit a send, which windows are open,
//! which crash points strike, and how often each fault took effect.
//!
//! This module decides; the engine (`engine.rs`) acts on the decision, records the trace and
//! credits each fault when its effect happens. Every decision depends only on the plan, the
//! simulated time and the run's generator.

use alloc::collections::BTreeMap;
use alloc::format;
use alloc::vec::Vec;

use super::FaultKind;
use super::plan::{CrashPoint, Fault, Spec, Target};
use super::schedule::Schedule;
use crate::clock::{Duration, Time};
use crate::error::Error;
use crate::ids::{ActorId, MsgId, Slug};
use crate::money::RATE_SCALE;
use crate::rng::Rng;
use crate::trace::Edge;

/// How often one fault took effect in a run.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct FaultOutcome {
    /// The fault's id.
    pub id: Slug,
    /// Its kind.
    pub kind: FaultKind,
    /// Visible effects: messages it lost, delayed, duplicated, reordered, forged or replayed,
    /// crashes, and window openings recorded as `state` events. Zero means it matched nothing.
    pub effects: u32,
}

/// What each fault of the plan did, in plan order.
#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct FaultReport {
    /// One outcome per fault.
    pub outcomes: Vec<FaultOutcome>,
    /// The interleaving a `concurrent-pair` fault ran under, named or seed-picked; `None`
    /// without one.
    pub schedule: Option<Schedule>,
}

impl FaultReport {
    /// The faults that never took effect. The transcript says so; they are never ignored.
    pub fn unmatched(&self) -> impl Iterator<Item = &FaultOutcome> {
        self.outcomes.iter().filter(|o| o.effects == 0)
    }
}

/// What the plan does to one send.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(crate) struct SendFate {
    /// A `drop` fault that loses the message.
    pub lost: Option<usize>,
    /// Extra latency from `delay` and `dependency-slow`, and the faults that added it.
    pub extra: Duration,
    pub delayed_by: Vec<usize>,
    /// `duplicate` faults and their gap.
    pub duplicates: Vec<(usize, Duration)>,
    /// A `reorder` fault and its longest hold.
    pub reorder: Option<(usize, Duration)>,
    /// `inject-message` replays and their gap.
    pub replays: Vec<(usize, Duration)>,
    /// `file-replay` faults and their gap.
    pub file_replays: Vec<(usize, Duration)>,
    /// `late-return` faults and their gap.
    pub late_returns: Vec<(usize, Duration)>,
}

impl SendFate {
    /// `true` if a fault needs the message's data again later.
    pub fn needs_copy(&self) -> bool {
        !self.duplicates.is_empty()
            || !self.replays.is_empty()
            || !self.file_replays.is_empty()
            || !self.late_returns.is_empty()
    }
}

/// Where a partition cuts a message in transit.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Cut {
    /// The edge is cut now: the message is lost as it is sent.
    Now(usize),
    /// The edge is cut at this time, while the message is still travelling.
    At(usize, Time),
}

/// The plan's state during a run.
#[derive(Clone, Debug, Default)]
pub(crate) struct FaultState {
    faults: Vec<Fault>,
    seen: Vec<u32>,
    effects: Vec<u32>,
    crash_points: BTreeMap<(ActorId, CrashPoint), u32>,
    injected: u32,
}

/// Prefix of the message ids the engine makes for `inject-message`. Models may not use it.
pub(crate) const INJECTED_PREFIX: &str = "inj-";

fn bump(n: &mut u32) -> Result<u32, Error> {
    *n = n.checked_add(1).ok_or(Error::CounterOverflow)?;
    Ok(*n)
}

fn in_window(spec: &Spec, now: Time) -> bool {
    spec.window()
        .is_some_and(|w| w.start <= now && w.end.is_none_or(|e| now < e))
}

impl FaultState {
    pub fn new(faults: Vec<Fault>) -> Self {
        let n = faults.len();
        Self {
            faults,
            seen: alloc::vec![0; n],
            effects: alloc::vec![0; n],
            crash_points: BTreeMap::new(),
            injected: 0,
        }
    }

    pub fn faults(&self) -> &[Fault] {
        &self.faults
    }

    pub fn get(&self, i: usize) -> Option<&Fault> {
        self.faults.get(i)
    }

    /// Records that fault `i` took effect once more.
    pub fn credit(&mut self, i: usize) -> Result<(), Error> {
        if let Some(n) = self.effects.get_mut(i) {
            bump(n)?;
        }
        Ok(())
    }

    /// A fresh id for a message the engine makes.
    pub fn next_injected_id(&mut self) -> Result<MsgId, Error> {
        let n = bump(&mut self.injected)?;
        MsgId::new(&format!("{INJECTED_PREFIX}{n}"))
    }

    /// Decides what the plan does to a send the model makes on `edge` at `now`. Counts the
    /// send for every message fault on the edge, and draws from `rng` only for a fault with a
    /// `chance` whose range covers this send, so a plan without `chance` never touches it.
    pub fn on_send(
        &mut self,
        rng: &mut Rng,
        edge: &Edge,
        op: &Slug,
        now: Time,
    ) -> Result<SendFate, Error> {
        let mut fate = SendFate::default();
        let scale = u64::try_from(RATE_SCALE).map_err(|_| Error::AmountOverflow)?;
        for (i, fault) in self.faults.iter().enumerate() {
            if let Spec::DependencySlow { by, .. } = fault.spec
                && fault.actor() == Some(&edge.from)
                && in_window(&fault.spec, now)
            {
                fate.extra = fate.extra.checked_add(by)?;
                fate.delayed_by.push(i);
                continue;
            }
            let Some(m) = fault.spec.matching() else {
                continue;
            };
            if fault.target != Target::Edge(edge.id.clone()) || !m.counts_op(op) {
                continue;
            }
            let Some(seen) = self.seen.get_mut(i) else {
                continue;
            };
            let k = bump(seen)?;
            if !m.covers(k) {
                continue;
            }
            if let Some(c) = m.chance
                && !rng.chance(c, scale)?
            {
                continue;
            }
            match fault.spec {
                Spec::Drop(_) => {
                    fate.lost.get_or_insert(i);
                }
                Spec::Delay { by, .. } => {
                    fate.extra = fate.extra.checked_add(by)?;
                    fate.delayed_by.push(i);
                }
                Spec::Duplicate { after, .. } => fate.duplicates.push((i, after)),
                Spec::Reorder { hold, .. } => {
                    fate.reorder.get_or_insert((i, hold));
                }
                Spec::Replay { after, .. } => fate.replays.push((i, after)),
                Spec::FileReplay { after, .. } => fate.file_replays.push((i, after)),
                Spec::LateReturn { after, .. } => fate.late_returns.push((i, after)),
                _ => {}
            }
        }
        Ok(fate)
    }

    /// The first partition that cuts `edge` while a message sent `now` and due at `due`
    /// travels on it: one open now, or else the earliest that opens before it arrives.
    pub fn cut(&self, edge: &Edge, now: Time, due: Time) -> Option<Cut> {
        let partitions = self
            .faults
            .iter()
            .enumerate()
            .filter(|(_, f)| f.kind == FaultKind::Partition && f.covers_edge(edge));
        let mut later: Option<(usize, Time)> = None;
        for (i, f) in partitions {
            if in_window(&f.spec, now) {
                return Some(Cut::Now(i));
            }
            if let Some(w) = f.spec.window()
                && w.start > now
                && w.start <= due
                && later.is_none_or(|(_, t)| w.start < t)
            {
                later = Some((i, w.start));
            }
        }
        later.map(|(i, t)| Cut::At(i, t))
    }

    /// The open window fault of `kind` on `actor`, if any.
    pub fn open(&self, kind: FaultKind, actor: &ActorId, now: Time) -> Option<(usize, &Spec)> {
        self.faults
            .iter()
            .enumerate()
            .find(|(_, f)| f.kind == kind && f.actor() == Some(actor) && in_window(&f.spec, now))
            .map(|(i, f)| (i, &f.spec))
    }

    /// Counts a commit point reached by `actor`, and returns the crash fault that strikes
    /// there, if any.
    pub fn crash_point(
        &mut self,
        actor: &ActorId,
        point: CrashPoint,
    ) -> Result<Option<usize>, Error> {
        let n = bump(self.crash_points.entry((actor.clone(), point)).or_insert(0))?;
        Ok(self.faults.iter().position(|f| {
            f.actor() == Some(actor)
                && matches!(f.spec, Spec::Crash { point: p, nth, .. } if p == point && nth == n)
        }))
    }

    pub fn report(&self) -> FaultReport {
        FaultReport {
            outcomes: self
                .faults
                .iter()
                .zip(&self.effects)
                .map(|(f, &effects)| FaultOutcome {
                    id: f.id.clone(),
                    kind: f.kind,
                    effects,
                })
                .collect(),
            schedule: None,
        }
    }
}
