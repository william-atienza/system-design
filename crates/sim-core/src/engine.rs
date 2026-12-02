//! The discrete-event engine: a clock, a queue, a seeded generator, a fault plan and a trace
//! recorder.
//!
//! The run loop ([`crate::model::run`]) drives it for a [`crate::Model`]: it declares actors
//! and edges, installs the fault plan, lets the model send messages and set timers, then
//! calls [`Engine::step`] until it returns `None`. Each
//! step takes the earliest queued item, moves the clock to its time and hands it back. A
//! delivered message is recorded as `receive` before it is returned, so the trace can never
//! miss one.
//!
//! Faults ([`crate::fault`]) act at four points: when a model sends (drop, delay, duplicate,
//! reorder, replay, partition, a slow dependency), when a message arrives (a crashed or down
//! receiver), at commit points the model marks ([`Engine::crash_point`]), and at the edges of
//! time windows (state changes the trace shows). Actor faults a model reads, such as clock
//! skew, replica lag and policy bypass, are queries on the engine.
//!
//! Determinism: the only inputs are the seed, the fault plan and the calls the model makes.
//! The queue breaks ties by insertion order; all maps are ordered; there is no wall clock,
//! float, thread or global state. The same seed, plan and calls give the same trace on every
//! platform.

use alloc::boxed::Box;
use alloc::collections::{BTreeMap, BTreeSet};
use alloc::vec::Vec;

use crate::clock::{Clock, Duration, Time};
use crate::error::Error;
use crate::fault::concurrent::Pair;
use crate::fault::file_replay::check_file;
use crate::fault::late_return::{PendingReturn, item_of, returned_amount};
use crate::fault::rail_hooks::{RailEvent, RailReturn};
use crate::fault::{
    CrashPoint, Cut, FaultError, FaultKind, FaultPlan, FaultProblem, FaultReport, FaultState,
    INJECTED_PREFIX, Lane, PairShape, Param, Schedule, SendFate, Spec, Step, Target,
};
use crate::ids::{ActorId, EdgeId, MsgId, Slug};
use crate::queue::{EventQueue, QueueKey};
use crate::rng::Rng;
use crate::trace::{
    Actor, Annotations, DropPayload, DropReason, Edge, FaultEcho, Header, Kind, MAX_EVENTS,
    Payload, ReceivePayload, Recorder, SendPayload, StatePayload, Trace,
};

/// Ceiling for [`Config::max_steps`]: ten times the contract's event limit.
pub const MAX_STEPS: u64 = 1_000_000;
/// Most timers that may be pending at once.
pub const MAX_TIMERS: usize = 100_000;

/// Settings for one run.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Config {
    /// Model slug, written to the trace header.
    pub model: Slug,
    /// Scenario slug, written to the trace header.
    pub scenario: Slug,
    /// The seed for the generator, written to the trace header.
    pub seed: u64,
    /// Most events the trace may hold (at most 100,000).
    pub max_events: u32,
    /// Most queue items the run may process, so a timer loop that records nothing still ends
    /// (at most [`MAX_STEPS`]).
    pub max_steps: u64,
}

impl Config {
    /// A config with the contract's event limit and a step limit of ten times that.
    #[must_use]
    pub fn new(model: Slug, scenario: Slug, seed: u64) -> Self {
        Self {
            model,
            scenario,
            seed,
            max_events: MAX_EVENTS,
            max_steps: MAX_STEPS,
        }
    }
}

/// A timer handle returned by [`Engine::set_timer`].
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct TimerId(u64);

/// A message to send: the trace payload, how long it takes, and the model's own data.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Outgoing<P> {
    /// The sending actor; must be the edge's `from`.
    pub actor: ActorId,
    /// The edge it travels on.
    pub edge: EdgeId,
    /// What the trace shows.
    pub payload: SendPayload,
    /// Simulated latency until delivery.
    pub latency: Duration,
    /// Narration on the `send` event.
    pub on_send: Annotations,
    /// Narration on the eventual `receive` event.
    pub on_receive: Annotations,
    /// The model's data, handed back on delivery.
    pub data: P,
}

/// A message that arrived. Its `receive` event is already recorded.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Delivery<P> {
    /// The receiving actor (the edge's `to`).
    pub to: ActorId,
    /// The edge it came on.
    pub edge: EdgeId,
    /// The message id.
    pub msg: MsgId,
    /// The model's data.
    pub data: P,
}

/// A timer that fired. Nothing is recorded; the model decides what it means.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Wake<P> {
    /// The actor that set it.
    pub actor: ActorId,
    /// Its handle.
    pub timer: TimerId,
    /// The model's data.
    pub data: P,
}

/// A forged message that arrived (`inject-message`). Its `receive` is already recorded. It
/// carries no model data, only what the forger put on the wire; the model decides whether it
/// trusts it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Forged {
    /// The receiving actor (the edge's `to`).
    pub to: ActorId,
    /// The edge it came on.
    pub edge: EdgeId,
    /// The message id the engine gave it (`inj-` and a number).
    pub msg: MsgId,
    /// What it says.
    pub payload: SendPayload,
}

/// What [`Engine::step`] hands back. New kinds of event may be added, so a model's match
/// needs a catch-all arm.
#[derive(Clone, Debug, PartialEq, Eq)]
#[non_exhaustive]
pub enum Next<P> {
    /// A message arrived.
    Delivered(Delivery<P>),
    /// A timer fired.
    Woke(Wake<P>),
    /// A forged message arrived.
    Forged(Forged),
    /// One atomic step of a concurrent pair is due ([`crate::fault::concurrent`]).
    Step(Step),
    /// A rail fault reached the rail adapter ([`crate::fault::rail_hooks`]).
    Rail(RailEvent<P>),
}

/// What a queued delivery carries.
#[derive(Clone, Debug)]
enum Cargo<P> {
    Model(P),
    /// A `file-replay` copy: the model's data, handed over as a rail replay.
    FileCopy(P),
    Forged(Box<SendPayload>),
}

/// A fault that loses a delivery when it comes due.
#[derive(Clone, Copy, Debug)]
struct Loss {
    reason: DropReason,
    fault: usize,
}

#[derive(Clone, Debug)]
struct Arrival<P> {
    to: ActorId,
    edge: EdgeId,
    msg: MsgId,
    annotations: Annotations,
    cargo: Cargo<P>,
    /// Position of the send on its edge, from 1; `reorder` compares these.
    ordinal: u64,
    delayed_by: Option<Duration>,
    reordered: bool,
    lose: Option<Loss>,
}

#[derive(Clone, Debug)]
enum Tick<P> {
    /// A fault window opens.
    Open(usize),
    /// A fault window closes.
    Close(usize),
    /// `inject-message` forges its message.
    Forge(usize),
    /// A crashed actor comes back.
    Restart(usize),
    /// `inject-message` sends its replayed copy.
    Replay(Box<Replay<P>>),
    /// `concurrent-pair` launches its two requests.
    Launch,
}

/// A replayed copy waiting to be sent.
#[derive(Clone, Debug)]
struct Replay<P> {
    fault: usize,
    /// `file-replay` rather than `inject-message`.
    file: bool,
    original: MsgId,
    edge: EdgeId,
    payload: SendPayload,
    latency: Duration,
    data: P,
}

#[derive(Clone, Debug)]
enum Item<P> {
    Deliver(Arrival<P>),
    Timer {
        actor: ActorId,
        timer: TimerId,
        epoch: u32,
        data: P,
    },
    Tick(Tick<P>),
    /// A step of a concurrent pair, handed to the model.
    Step(Step),
    /// A `late-return` coming due.
    Return(Box<PendingReturn<P>>),
}

/// A message a `reorder` fault holds back until a later one on its edge arrives.
#[derive(Clone, Debug)]
struct Held {
    msg: MsgId,
    edge: EdgeId,
    ordinal: u64,
    key: QueueKey,
    fault: usize,
}

/// The simulation engine for one run. `P` is the model's own message and timer data; it is
/// `Clone` because a `duplicate` or replay fault delivers the same data twice.
#[derive(Clone, Debug)]
pub struct Engine<P> {
    clock: Clock,
    rng: Rng,
    queue: EventQueue<Item<P>>,
    recorder: Recorder,
    in_flight: BTreeMap<MsgId, Vec<QueueKey>>,
    timers: BTreeMap<TimerId, QueueKey>,
    next_timer: u64,
    steps: u64,
    max_steps: u64,
    faults: FaultState,
    installed: bool,
    held: Vec<Held>,
    ordinals: BTreeMap<EdgeId, u64>,
    crashed: BTreeSet<ActorId>,
    epochs: BTreeMap<ActorId, u32>,
    /// Queued window and restart ticks. They change state but start nothing, so a queue
    /// holding only these is a finished run.
    background: usize,
    seed: u64,
    shape: Option<PairShape>,
    pair: Option<Pair>,
}

/// The `state` names a fault window moves its actor between.
const fn window_states(kind: FaultKind) -> Option<(&'static str, &'static str)> {
    match kind {
        FaultKind::DependencySlow => Some(("up", "slow")),
        FaultKind::DependencyDown => Some(("up", "down")),
        FaultKind::Partition => Some(("connected", "partitioned")),
        FaultKind::ClockSkew => Some(("in-sync", "skewed")),
        FaultKind::ReplicaLag => Some(("in-sync", "lagging")),
        FaultKind::PolicyBypass => Some(("enforcing", "bypassed")),
        _ => None,
    }
}

impl<P: Clone> Engine<P> {
    /// A new run at time zero, with the generator seeded from `config.seed`.
    ///
    /// # Errors
    /// [`Error::LimitTooHigh`] if `config.max_events` is above the contract's limit or
    /// `config.max_steps` is above [`MAX_STEPS`].
    pub fn new(config: Config) -> Result<Self, Error> {
        if config.max_steps > MAX_STEPS {
            return Err(Error::LimitTooHigh);
        }
        let seed = config.seed;
        let header = Header {
            model: config.model,
            scenario: config.scenario,
            seed,
        };
        Ok(Self {
            clock: Clock::new(),
            rng: Rng::from_seed(config.seed),
            queue: EventQueue::new(),
            recorder: Recorder::new(header, config.max_events)?,
            in_flight: BTreeMap::new(),
            timers: BTreeMap::new(),
            next_timer: 0,
            steps: 0,
            max_steps: config.max_steps,
            faults: FaultState::default(),
            installed: false,
            held: Vec::new(),
            ordinals: BTreeMap::new(),
            crashed: BTreeSet::new(),
            epochs: BTreeMap::new(),
            background: 0,
            seed,
            shape: None,
            pair: None,
        })
    }

    /// The current simulated time.
    #[must_use]
    pub const fn now(&self) -> Time {
        self.clock.now()
    }

    /// The run's generator. It is the only randomness a model may use.
    pub const fn rng(&mut self) -> &mut Rng {
        &mut self.rng
    }

    /// Number of items still queued.
    #[must_use]
    pub fn pending(&self) -> usize {
        self.queue.len()
    }

    /// Declares an actor.
    ///
    /// # Errors
    /// [`Error::DuplicateId`] or [`Error::TooMany`].
    pub fn declare_actor(&mut self, id: ActorId, kind: Slug) -> Result<(), Error> {
        self.recorder.declare_actor(Actor { id, kind })
    }

    /// Declares a directed edge between two declared actors.
    ///
    /// # Errors
    /// [`Error::DuplicateId`], [`Error::UnknownActor`] or [`Error::TooMany`].
    pub fn declare_edge(&mut self, id: EdgeId, from: ActorId, to: ActorId) -> Result<(), Error> {
        self.recorder.declare_edge(Edge { id, from, to })
    }

    /// The declared edge `id`, if there is one.
    #[must_use]
    pub fn edge(&self, id: &EdgeId) -> Option<&Edge> {
        self.recorder.edge(id)
    }

    /// Records the echo of one fault without applying it. Prefer
    /// [`Engine::install_faults`], which validates, echoes and applies a whole plan.
    ///
    /// # Errors
    /// [`Error::UnknownTarget`], [`Error::DuplicateId`] or [`Error::TooMany`].
    pub fn declare_fault(&mut self, fault: FaultEcho) -> Result<(), Error> {
        self.recorder.declare_fault(fault)
    }

    /// Declares the two requests a `concurrent-pair` fault launches. Call it before
    /// [`Engine::install_faults`]; the run loop does so for a model that declares a pair
    /// ([`crate::Model::concurrent_pair`]).
    ///
    /// # Errors
    /// [`Error::FaultPlanTooLate`] once the plan is installed.
    pub fn declare_pair(&mut self, shape: PairShape) -> Result<(), Error> {
        if self.installed {
            return Err(Error::FaultPlanTooLate);
        }
        self.shape = Some(shape);
        Ok(())
    }

    /// Validates `plan` against the declared actors and edges and the kinds the model
    /// `supported`s, echoes it into the trace header and arms it. Call it once, after the
    /// declarations and before anything else happens. A window that opens at time 0 records
    /// its `state` event now.
    ///
    /// # Errors
    /// [`Error::FaultPlanTooLate`] if an event was recorded, an item queued or the plan
    /// installed already; [`Error::Fault`] naming the first invalid fault (including a kind
    /// the model does not support).
    pub fn install_faults(
        &mut self,
        plan: &FaultPlan,
        supported: &[FaultKind],
    ) -> Result<(), Error> {
        if self.installed
            || !self.recorder.is_empty()
            || !self.queue.is_empty()
            || self.now() != Time::ZERO
        {
            return Err(Error::FaultPlanTooLate);
        }
        let faults = plan.validate(self.recorder.actors(), self.recorder.edges(), supported)?;
        for echo in plan.faults() {
            self.recorder.declare_fault(echo.clone())?;
        }
        self.faults = FaultState::new(faults);
        self.installed = true;
        let count = self.faults.faults().len();
        for i in 0..count {
            let Some(fault) = self.faults.get(i) else {
                continue;
            };
            let window = fault.spec.window();
            let forge_at = match &fault.spec {
                Spec::Forge(f) => Some(f.at),
                _ => None,
            };
            if let Some(w) = window {
                if w.start == Time::ZERO {
                    self.open_window(i)?;
                } else {
                    self.push_background(w.start, Tick::Open(i))?;
                }
                if let Some(end) = w.end {
                    self.push_background(end, Tick::Close(i))?;
                }
            }
            if let Some(at) = forge_at {
                self.queue.push(at, Item::Tick(Tick::Forge(i)))?;
            }
            self.arm_pair(i)?;
        }
        Ok(())
    }

    /// Arms fault `i` if it is a `concurrent-pair`: fixes its schedule and queues the launch.
    fn arm_pair(&mut self, i: usize) -> Result<(), Error> {
        let Some(fault) = self.faults.get(i) else {
            return Ok(());
        };
        let (Spec::ConcurrentPair { at, schedule }, Some(actor)) = (&fault.spec, fault.actor())
        else {
            return Ok(());
        };
        let index = u8::try_from(i).unwrap_or(u8::MAX);
        let fail = |problem| Error::Fault(FaultError { index, problem });
        let shape = self.shape.clone().ok_or(fail(FaultProblem::NoPair))?;
        let schedule = match schedule {
            Some(s) if s.fits(&shape) => s.clone(),
            Some(_) => return Err(fail(FaultProblem::OutOfRange(Param::Schedule))),
            None => Schedule::from_seed(&shape, self.seed)?,
        };
        let at = *at;
        self.pair = Some(Pair {
            fault: i,
            id: fault.id.clone(),
            actor: actor.clone(),
            shape,
            schedule,
        });
        self.queue.push(at, Item::Tick(Tick::Launch))?;
        Ok(())
    }

    /// Launches the pair: records one `state` per request in the fault's `concurrent` group,
    /// then queues every step, now, in schedule order.
    fn launch(&mut self) -> Result<(), Error> {
        let Some(pair) = self.pair.clone() else {
            return Ok(());
        };
        for lane in [Lane::A, Lane::B] {
            let payload = StatePayload {
                from: Slug::new("queued")?,
                to: Slug::new("processing")?,
                caused_by_fault: true,
                reference: Some(pair.shape.lane(lane).reference.clone()),
                key: None,
            };
            self.recorder.record(
                self.now(),
                Some(pair.actor.clone()),
                None,
                Annotations::concurrent(pair.id.clone()),
                Payload::State(payload),
            )?;
        }
        self.faults.credit(pair.fault)?;
        let now = self.now();
        for step in pair.steps() {
            self.queue.push(now, Item::Step(step))?;
        }
        Ok(())
    }

    /// A `late-return` comes due: if the item reached the rail and the rail is up, records
    /// `settled` to `returned` for its reference and hands the rail the return.
    fn late_return(&mut self, r: PendingReturn<P>) -> Result<Option<Next<P>>, Error> {
        if !self.recorder.was_received(r.original()) || self.crashed.contains(&r.to) {
            return Ok(None);
        }
        let Some(Spec::LateReturn {
            amount: partial, ..
        }) = self.faults.get(r.fault).map(|f| &f.spec)
        else {
            return Ok(None);
        };
        let partial = *partial;
        let id = self
            .faults
            .get(r.fault)
            .map(|f| f.id.clone())
            .ok_or(Error::UnknownTarget)?;
        let (reference, item) = item_of(&r.payload)?;
        let amount = returned_amount(r.fault, item, partial)?;
        let payload = StatePayload {
            from: Slug::new("settled")?,
            to: Slug::new("returned")?,
            caused_by_fault: true,
            reference: Some(reference.clone()),
            key: None,
        };
        self.recorder.record(
            self.now(),
            Some(r.to.clone()),
            None,
            Annotations::NONE,
            Payload::State(payload),
        )?;
        self.faults.credit(r.fault)?;
        Ok(Some(Next::Rail(RailEvent::Return(RailReturn {
            fault: id,
            actor: r.to,
            edge: r.edge,
            original: r.payload.msg,
            reference,
            amount,
            data: r.data,
        }))))
    }

    /// The interleaving the run's `concurrent-pair` fault uses, once the plan is installed.
    #[must_use]
    pub fn schedule(&self) -> Option<&Schedule> {
        self.pair.as_ref().map(|p| &p.schedule)
    }

    /// How often each fault of the installed plan took effect so far. A fault with no
    /// effect matched nothing; the caller reports it rather than ignoring it.
    #[must_use]
    pub fn fault_report(&self) -> FaultReport {
        let mut report = self.faults.report();
        report.schedule = self.schedule().cloned();
        report
    }

    /// Sends a message: records `send` now and queues its delivery after `latency`, as the
    /// fault plan changes it.
    ///
    /// # Errors
    /// Any `send` rule (unknown actor or edge, wrong sender, a reused message id),
    /// [`Error::ReservedMessageId`] for an `inj-` id, [`Error::ActorCrashed`] if the sender
    /// crashed, or [`Error::TimeOverflow`] if the delivery time is out of range. On a rule
    /// error nothing is recorded or queued.
    pub fn send(&mut self, out: Outgoing<P>) -> Result<MsgId, Error> {
        if out.payload.msg.as_str().starts_with(INJECTED_PREFIX) {
            return Err(Error::ReservedMessageId);
        }
        if self.crashed.contains(&out.actor) {
            return Err(Error::ActorCrashed);
        }
        self.transmit(
            out.actor,
            out.edge,
            out.payload,
            out.latency,
            out.on_send,
            out.on_receive,
            Cargo::Model(out.data),
            true,
        )
    }

    fn bump_ordinal(&mut self, edge: &EdgeId) -> Result<u64, Error> {
        let n = self.ordinals.entry(edge.clone()).or_insert(0);
        *n = n.checked_add(1).ok_or(Error::CounterOverflow)?;
        Ok(*n)
    }

    fn record_drop(&mut self, edge: EdgeId, msg: MsgId, reason: DropReason) -> Result<(), Error> {
        self.recorder
            .record(
                self.now(),
                None,
                Some(edge),
                Annotations::NONE,
                Payload::Drop(DropPayload { msg, reason }),
            )
            .map(|_| ())
    }

    fn track(&mut self, msg: &MsgId, key: QueueKey) {
        self.in_flight.entry(msg.clone()).or_default().push(key);
    }

    /// Records a send and schedules what the fault plan makes of it. `matchable` is false
    /// for messages the engine itself makes, which message faults never match.
    #[allow(
        clippy::too_many_arguments,
        clippy::too_many_lines,
        reason = "one private entry point for model, forged and replayed sends; the fault \
                  decisions read best in send order"
    )]
    fn transmit(
        &mut self,
        actor: ActorId,
        edge: EdgeId,
        payload: SendPayload,
        latency: Duration,
        on_send: Annotations,
        on_receive: Annotations,
        cargo: Cargo<P>,
        matchable: bool,
    ) -> Result<MsgId, Error> {
        let now = self.now();
        let at = now.checked_add(latency)?;
        let decl = self.recorder.edge(&edge).ok_or(Error::UnknownEdge)?.clone();
        let msg = payload.msg.clone();
        let op = payload.op.clone();
        let template = (matchable && !self.faults.faults().is_empty()).then(|| payload.clone());
        self.recorder.record(
            now,
            Some(actor),
            Some(edge.clone()),
            on_send,
            Payload::Send(payload),
        )?;
        let ordinal = self.bump_ordinal(&edge)?;
        let fate = if matchable {
            self.faults.on_send(&mut self.rng, &decl, &op, now)?
        } else {
            SendFate::default()
        };
        if let Some(i) = fate.lost {
            self.record_drop(edge, msg.clone(), DropReason::Fault)?;
            self.faults.credit(i)?;
            return Ok(msg);
        }
        let due = at.checked_add(fate.extra)?;
        let delayed_by = (!fate.delayed_by.is_empty()).then_some(fate.extra);
        let arrival = |annotations, cargo, lose| Arrival {
            to: decl.to.clone(),
            edge: edge.clone(),
            msg: msg.clone(),
            annotations,
            cargo,
            ordinal,
            delayed_by,
            reordered: false,
            lose,
        };
        match self.faults.cut(&decl, now, due) {
            Some(Cut::Now(i)) => {
                self.record_drop(edge.clone(), msg.clone(), DropReason::Partition)?;
                self.faults.credit(i)?;
                return Ok(msg);
            }
            Some(Cut::At(i, t)) => {
                let lose = Some(Loss {
                    reason: DropReason::Partition,
                    fault: i,
                });
                let key = self
                    .queue
                    .push(t, Item::Deliver(arrival(on_receive, cargo, lose)))?;
                self.track(&msg, key);
                return Ok(msg);
            }
            None => {}
        }
        // Credited only now: a message a partition loses was not delayed.
        for &i in &fate.delayed_by {
            self.faults.credit(i)?;
        }
        // The first delivery is queued before its copies, so at equal times it arrives
        // first and its narration lands on it, and a replay's `send` follows it.
        let copies = fate.needs_copy();
        let (first_cargo, spare) = if copies {
            (cargo.clone(), Some(cargo))
        } else {
            (cargo, None)
        };
        let first = Item::Deliver(arrival(on_receive, first_cargo, None));
        if let Some((i, hold)) = fate.reorder {
            let key = self.queue.push(due.checked_add(hold)?, first)?;
            self.track(&msg, key);
            self.held.push(Held {
                msg: msg.clone(),
                edge: edge.clone(),
                ordinal,
                key,
                fault: i,
            });
        } else {
            let key = self.queue.push(due, first)?;
            self.track(&msg, key);
        }
        let Some(cargo) = spare else {
            return Ok(msg);
        };
        for &(i, after) in &fate.duplicates {
            let when = due.checked_add(after)?;
            if self.faults.cut(&decl, now, when).is_some() {
                continue;
            }
            let item = Item::Deliver(arrival(Annotations::NONE, cargo.clone(), None));
            let key = self.queue.push(when, item)?;
            self.track(&msg, key);
            self.faults.credit(i)?;
        }
        if let (Some(original), Cargo::Model(data)) = (&template, &cargo) {
            for &(i, after) in &fate.replays {
                let tick = Tick::Replay(Box::new(Replay {
                    fault: i,
                    file: false,
                    original: msg.clone(),
                    edge: edge.clone(),
                    payload: original.clone(),
                    latency: due.since(now)?,
                    data: data.clone(),
                }));
                self.queue.push(due.checked_add(after)?, Item::Tick(tick))?;
            }
            for &(i, after) in &fate.file_replays {
                let tick = Tick::Replay(Box::new(Replay {
                    fault: i,
                    file: true,
                    original: msg.clone(),
                    edge: edge.clone(),
                    payload: original.clone(),
                    latency: due.since(now)?,
                    data: data.clone(),
                }));
                self.queue.push(due.checked_add(after)?, Item::Tick(tick))?;
            }
            for &(i, after) in &fate.late_returns {
                let item = Item::Return(Box::new(PendingReturn {
                    fault: i,
                    to: decl.to.clone(),
                    edge: edge.clone(),
                    payload: original.clone(),
                    data: data.clone(),
                }));
                self.queue.push(due.checked_add(after)?, item)?;
            }
        }
        Ok(msg)
    }

    /// Loses a message that is still in flight: removes every pending delivery of it and
    /// records one `drop` now.
    ///
    /// # Errors
    /// [`Error::NotInFlight`] if the message was never sent, has already arrived or dropped,
    /// or is a forged message with no model data.
    pub fn drop_in_flight(
        &mut self,
        msg: &MsgId,
        reason: DropReason,
        annotations: Annotations,
    ) -> Result<P, Error> {
        let keys = self.in_flight.get(msg).ok_or(Error::NotInFlight)?.clone();
        let carries_data = keys.iter().any(|k| {
            matches!(
                self.queue.get(*k),
                Some(Item::Deliver(Arrival {
                    cargo: Cargo::Model(_) | Cargo::FileCopy(_),
                    ..
                }))
            )
        });
        if !carries_data {
            return Err(Error::NotInFlight);
        }
        let edge = self
            .recorder
            .sent_on(msg)
            .ok_or(Error::NotInFlight)?
            .clone();
        self.recorder.record(
            self.now(),
            None,
            Some(edge),
            annotations,
            Payload::Drop(DropPayload {
                msg: msg.clone(),
                reason,
            }),
        )?;
        self.in_flight.remove(msg);
        self.held.retain(|h| h.msg != *msg);
        let mut data = None;
        for key in keys {
            if let Some(Item::Deliver(Arrival {
                cargo: Cargo::Model(d) | Cargo::FileCopy(d),
                ..
            })) = self.queue.remove(key)
            {
                data.get_or_insert(d);
            }
        }
        data.ok_or(Error::NotInFlight)
    }

    /// `true` if `msg` was sent and has a delivery still pending.
    #[must_use]
    pub fn is_in_flight(&self, msg: &MsgId) -> bool {
        self.in_flight.contains_key(msg)
    }

    fn epoch(&self, actor: &ActorId) -> u32 {
        self.epochs.get(actor).copied().unwrap_or(0)
    }

    /// Sets a timer for `actor` that fires after `after`. A crash cancels it: a timer whose
    /// actor crashed since it was set never fires.
    ///
    /// # Errors
    /// [`Error::UnknownActor`], [`Error::TimeOverflow`] or [`Error::CounterOverflow`].
    pub fn set_timer(
        &mut self,
        actor: ActorId,
        after: Duration,
        data: P,
    ) -> Result<TimerId, Error> {
        if !self.recorder.has_actor(&actor) {
            return Err(Error::UnknownActor);
        }
        if self.timers.len() >= MAX_TIMERS {
            return Err(Error::TooMany);
        }
        let at = self.now().checked_add(after)?;
        let timer = TimerId(self.next_timer);
        let next = self
            .next_timer
            .checked_add(1)
            .ok_or(Error::CounterOverflow)?;
        let epoch = self.epoch(&actor);
        let key = self.queue.push(
            at,
            Item::Timer {
                actor,
                timer,
                epoch,
                data,
            },
        )?;
        self.next_timer = next;
        self.timers.insert(timer, key);
        Ok(timer)
    }

    /// Cancels a timer that has not fired, returning its data.
    ///
    /// # Errors
    /// [`Error::UnknownTimer`] if it already fired or was cancelled.
    pub fn cancel_timer(&mut self, timer: TimerId) -> Result<P, Error> {
        let key = self.timers.remove(&timer).ok_or(Error::UnknownTimer)?;
        match self.queue.remove(key) {
            Some(Item::Timer { data, .. }) => Ok(data),
            _ => Err(Error::UnknownTimer),
        }
    }

    /// Records any event other than `send`, `receive` and `drop` at the current time
    /// (`timeout`, `state`, row changes, `post-entry`, `invariant`, `marker`).
    ///
    /// # Errors
    /// [`Error::UsePrimitive`] for the message kinds, or any rule the contract states for
    /// the kind.
    pub fn record(
        &mut self,
        actor: Option<ActorId>,
        annotations: Annotations,
        payload: Payload,
    ) -> Result<u32, Error> {
        let kind = payload.kind();
        if matches!(kind, Kind::Send | Kind::Receive | Kind::Drop) {
            return Err(Error::UsePrimitive(kind));
        }
        self.recorder
            .record(self.now(), actor, None, annotations, payload)
    }

    fn record_fault_state(&mut self, actor: &ActorId, from: &str, to: &str) -> Result<(), Error> {
        let payload = StatePayload {
            from: Slug::new(from)?,
            to: Slug::new(to)?,
            caused_by_fault: true,
            reference: None,
            key: None,
        };
        self.recorder
            .record(
                self.now(),
                Some(actor.clone()),
                None,
                Annotations::NONE,
                Payload::State(payload),
            )
            .map(|_| ())
    }

    /// Marks a commit point of `actor`. Returns `true` if the actor is crashed: a crash
    /// fault struck here (recorded as `state` `up` to `crashed`), or it crashed earlier and
    /// has not restarted. The model must then stop handling: skip the commit at
    /// [`CrashPoint::BeforeCommit`], skip the reply at [`CrashPoint::AfterCommit`].
    ///
    /// While an actor is crashed, messages that arrive for it are dropped with reason
    /// `crash`, its timers never fire and it cannot send.
    ///
    /// # Errors
    /// [`Error::UnknownActor`], or a recording error.
    pub fn crash_point(&mut self, actor: &ActorId, point: CrashPoint) -> Result<bool, Error> {
        if !self.recorder.has_actor(actor) {
            return Err(Error::UnknownActor);
        }
        if self.crashed.contains(actor) {
            return Ok(true);
        }
        let Some(i) = self.faults.crash_point(actor, point)? else {
            return Ok(false);
        };
        self.record_fault_state(actor, "up", "crashed")?;
        self.crashed.insert(actor.clone());
        let epoch = self.epochs.entry(actor.clone()).or_insert(0);
        *epoch = epoch.checked_add(1).ok_or(Error::CounterOverflow)?;
        self.faults.credit(i)?;
        if let Some(Spec::Crash {
            restart_after: Some(d),
            ..
        }) = self.faults.get(i).map(|f| &f.spec)
        {
            let at = self.now().checked_add(*d)?;
            self.push_background(at, Tick::Restart(i))?;
        }
        Ok(true)
    }

    /// `true` if `actor` crashed and has not restarted.
    #[must_use]
    pub fn is_crashed(&self, actor: &ActorId) -> bool {
        self.crashed.contains(actor)
    }

    /// `true` if `actor` is neither crashed nor inside a `dependency-down` window.
    #[must_use]
    pub fn is_up(&self, actor: &ActorId) -> bool {
        !self.is_crashed(actor)
            && self
                .faults
                .open(FaultKind::DependencyDown, actor, self.now())
                .is_none()
    }

    /// How far `actor`'s clock is off now, in signed milliseconds (`clock-skew`); 0 when no
    /// skew window is open.
    #[must_use]
    pub fn clock_skew(&self, actor: &ActorId) -> i64 {
        match self.faults.open(FaultKind::ClockSkew, actor, self.now()) {
            Some((_, Spec::ClockSkew { by, .. })) => *by,
            _ => 0,
        }
    }

    /// What `actor`'s own clock reads now: simulated time plus its skew. It can be
    /// negative early in a run with a negative skew.
    ///
    /// # Errors
    /// [`Error::TimeOverflow`] if the sum does not fit (it always does within the contract's
    /// time range).
    pub fn local_millis(&self, actor: &ActorId) -> Result<i64, Error> {
        i64::try_from(self.now().as_millis())
            .ok()
            .and_then(|now| now.checked_add(self.clock_skew(actor)))
            .ok_or(Error::TimeOverflow)
    }

    /// How stale `actor`'s data is now (`replica-lag`), if a lag window is open. The model
    /// serves reads as of this long ago.
    #[must_use]
    pub fn replica_lag(&self, actor: &ActorId) -> Option<Duration> {
        match self.faults.open(FaultKind::ReplicaLag, actor, self.now()) {
            Some((_, Spec::ReplicaLag { by, .. })) => Some(*by),
            _ => None,
        }
    }

    /// `true` if `actor`'s policy check fails open now (`policy-bypass`). The model skips
    /// the check and lets the request through.
    #[must_use]
    pub fn policy_bypassed(&self, actor: &ActorId) -> bool {
        self.faults
            .open(FaultKind::PolicyBypass, actor, self.now())
            .is_some()
    }

    fn open_window(&mut self, i: usize) -> Result<(), Error> {
        let Some(fault) = self.faults.get(i) else {
            return Ok(());
        };
        if let (Target::Actor(actor), Some((from, to))) = (&fault.target, window_states(fault.kind))
        {
            let actor = actor.clone();
            self.record_fault_state(&actor, from, to)?;
            self.faults.credit(i)?;
        }
        Ok(())
    }

    fn close_window(&mut self, i: usize) -> Result<(), Error> {
        let Some(fault) = self.faults.get(i) else {
            return Ok(());
        };
        if let (Target::Actor(actor), Some((from, to))) = (&fault.target, window_states(fault.kind))
        {
            let actor = actor.clone();
            self.record_fault_state(&actor, to, from)?;
        }
        Ok(())
    }

    fn push_background(&mut self, at: Time, tick: Tick<P>) -> Result<(), Error> {
        self.queue.push(at, Item::Tick(tick))?;
        self.background = self
            .background
            .checked_add(1)
            .ok_or(Error::CounterOverflow)?;
        Ok(())
    }

    fn tick(&mut self, tick: Tick<P>) -> Result<(), Error> {
        if matches!(tick, Tick::Open(_) | Tick::Close(_) | Tick::Restart(_)) {
            self.background = self.background.saturating_sub(1);
        }
        match tick {
            Tick::Open(i) => self.open_window(i),
            Tick::Close(i) => self.close_window(i),
            Tick::Restart(i) => {
                let Some(actor) = self.faults.get(i).and_then(|f| f.actor()).cloned() else {
                    return Ok(());
                };
                self.crashed.remove(&actor);
                self.record_fault_state(&actor, "crashed", "up")
            }
            Tick::Forge(i) => {
                let Some((edge, forge)) =
                    self.faults.get(i).and_then(|f| match (&f.target, &f.spec) {
                        (Target::Edge(e), Spec::Forge(forge)) => Some((e.clone(), forge.clone())),
                        _ => None,
                    })
                else {
                    return Ok(());
                };
                let from = self
                    .recorder
                    .edge(&edge)
                    .ok_or(Error::UnknownEdge)?
                    .from
                    .clone();
                let payload = SendPayload {
                    msg: self.faults.next_injected_id()?,
                    op: forge.op,
                    reference: forge.reference,
                    key: forge.key,
                    amount: forge.amount,
                    attempt: None,
                    injected: true,
                    duplicate_of: None,
                };
                self.transmit(
                    from,
                    edge,
                    payload.clone(),
                    forge.latency,
                    Annotations::NONE,
                    Annotations::NONE,
                    Cargo::Forged(Box::new(payload)),
                    false,
                )?;
                self.faults.credit(i)
            }
            Tick::Replay(replay) => {
                let Replay {
                    fault,
                    file,
                    original,
                    edge,
                    mut payload,
                    latency,
                    data,
                } = *replay;
                let actor = self
                    .recorder
                    .edge(&edge)
                    .ok_or(Error::UnknownEdge)?
                    .from
                    .clone();
                if file {
                    check_file(&payload)?;
                }
                payload.msg = self.faults.next_injected_id()?;
                payload.injected = true;
                payload.duplicate_of = Some(original);
                let cargo = if file {
                    Cargo::FileCopy(data)
                } else {
                    Cargo::Model(data)
                };
                self.transmit(
                    actor,
                    edge,
                    payload,
                    latency,
                    Annotations::NONE,
                    Annotations::NONE,
                    cargo,
                    false,
                )?;
                self.faults.credit(fault)
            }
            Tick::Launch => self.launch(),
        }
    }

    fn untrack(&mut self, msg: &MsgId, key: QueueKey) {
        if let Some(keys) = self.in_flight.get_mut(msg) {
            keys.retain(|k| *k != key);
            if keys.is_empty() {
                self.in_flight.remove(msg);
            }
        }
        self.held.retain(|h| h.key != key);
    }

    /// Releases every held message on `edge` sent before `ordinal`: it arrives now, marked
    /// `reordered`, right after the message that overtook it.
    fn release_overtaken(&mut self, edge: &EdgeId, ordinal: u64) -> Result<(), Error> {
        let now = self.now();
        let (overtaken, kept): (Vec<Held>, Vec<Held>) = core::mem::take(&mut self.held)
            .into_iter()
            .partition(|h| h.edge == *edge && h.ordinal < ordinal);
        self.held = kept;
        for h in overtaken {
            if let Some(Item::Deliver(mut a)) = self.queue.remove(h.key) {
                a.reordered = true;
                let key = self.queue.push(now, Item::Deliver(a))?;
                if let Some(keys) = self.in_flight.get_mut(&h.msg) {
                    for k in keys.iter_mut().filter(|k| **k == h.key) {
                        *k = key;
                    }
                }
                self.faults.credit(h.fault)?;
            }
        }
        Ok(())
    }

    /// Handles a delivery coming due: a loss the plan scheduled, a crashed or down receiver,
    /// or a `receive`.
    fn arrive(&mut self, key: QueueKey, a: Arrival<P>) -> Result<Option<Next<P>>, Error> {
        self.untrack(&a.msg, key);
        if let Some(loss) = a.lose {
            self.record_drop(a.edge, a.msg, loss.reason)?;
            self.faults.credit(loss.fault)?;
            return Ok(None);
        }
        if self.crashed.contains(&a.to) {
            self.record_drop(a.edge, a.msg, DropReason::Crash)?;
            return Ok(None);
        }
        if let Some((i, _)) = self
            .faults
            .open(FaultKind::DependencyDown, &a.to, self.now())
        {
            self.record_drop(a.edge, a.msg, DropReason::Fault)?;
            self.faults.credit(i)?;
            return Ok(None);
        }
        let first = !self.recorder.was_received(&a.msg);
        // One form per fault: a later delivery of a message, or any delivery of a copy.
        let duplicate = !first || self.recorder.is_copy(&a.msg);
        self.recorder.record(
            self.now(),
            Some(a.to.clone()),
            Some(a.edge.clone()),
            a.annotations,
            Payload::Receive(ReceivePayload {
                msg: a.msg.clone(),
                delayed_by: a.delayed_by,
                duplicate,
                reordered: a.reordered,
            }),
        )?;
        if first && !self.held.is_empty() {
            self.release_overtaken(&a.edge, a.ordinal)?;
        }
        Ok(Some(match a.cargo {
            Cargo::Model(data) => Next::Delivered(Delivery {
                to: a.to,
                edge: a.edge,
                msg: a.msg,
                data,
            }),
            Cargo::FileCopy(data) => Next::Rail(RailEvent::Replay(Delivery {
                to: a.to,
                edge: a.edge,
                msg: a.msg,
                data,
            })),
            Cargo::Forged(payload) => Next::Forged(Forged {
                to: a.to,
                edge: a.edge,
                msg: a.msg,
                payload: *payload,
            }),
        }))
    }

    /// Takes the earliest queued item, moves the clock to it and returns it. A delivery is
    /// recorded as `receive` first. Items the model never sees (fault windows, forged and
    /// replayed sends, deliveries a fault loses, timers of a crashed actor) are handled on
    /// the way. Returns `None` when nothing is queued but fault windows and restarts, which
    /// start nothing: a window that would open after that never opens, and is reported as
    /// unmatched.
    ///
    /// # Errors
    /// [`Error::StepLimit`] after `max_steps` items, [`Error::EventLimit`] when the trace is
    /// full, or a contract rule broken by the delivery. The limit errors leave the queue
    /// untouched, so a delivery is never lost to them. Treat any error from `step` as the end
    /// of the run.
    pub fn step(&mut self) -> Result<Option<Next<P>>, Error> {
        loop {
            // Only fault windows and restarts left: nothing more can happen to the model.
            if self.queue.len() <= self.background {
                return Ok(None);
            }
            if self.steps >= self.max_steps {
                return Err(Error::StepLimit);
            }
            // A delivery or a fault tick records; refuse before popping, so nothing is lost.
            if self
                .queue
                .peek()
                .is_some_and(|i| !matches!(i, Item::Timer { .. } | Item::Step(_)))
                && self.recorder.is_full()
            {
                return Err(Error::EventLimit);
            }
            let Some((key, item)) = self.queue.pop_entry() else {
                return Ok(None);
            };
            self.steps = self.steps.checked_add(1).ok_or(Error::CounterOverflow)?;
            self.clock.advance_to(key.at())?;
            match item {
                Item::Deliver(a) => {
                    if let Some(next) = self.arrive(key, a)? {
                        return Ok(Some(next));
                    }
                }
                Item::Timer {
                    actor,
                    timer,
                    epoch,
                    data,
                } => {
                    self.timers.remove(&timer);
                    if !self.crashed.contains(&actor) && epoch == self.epoch(&actor) {
                        return Ok(Some(Next::Woke(Wake { actor, timer, data })));
                    }
                }
                Item::Tick(t) => self.tick(t)?,
                Item::Step(step) => {
                    if !self.crashed.contains(&step.actor) {
                        return Ok(Some(Next::Step(step)));
                    }
                }
                Item::Return(r) => {
                    if let Some(next) = self.late_return(*r)? {
                        return Ok(Some(next));
                    }
                }
            }
        }
    }

    /// Ends the run and returns the trace. Messages still in flight are left undelivered.
    /// Read [`Engine::fault_report`] first to report faults that matched nothing.
    ///
    /// # Errors
    /// [`Error::LoneConcurrent`] if a `concurrent` group has only one event.
    pub fn finish(self) -> Result<Trace, Error> {
        self.recorder.finish()
    }
}
