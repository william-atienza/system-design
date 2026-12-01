//! The discrete-event engine: a clock, a queue, a seeded generator and a trace recorder.
//!
//! A model (P0-15) drives the loop: it declares actors and edges, sends messages and sets
//! timers, then calls [`Engine::step`] until it returns `None`. Each step takes the earliest
//! queued item, moves the clock to its time and hands it back. A delivered message is
//! recorded as `receive` before it is returned, so the trace can never miss one.
//!
//! Determinism: the only inputs are the seed and the calls the model makes. The queue breaks
//! ties by insertion order; all maps are ordered; there is no wall clock, float, thread or
//! global state. The same seed and calls give the same trace on every platform.

use alloc::collections::BTreeMap;

use crate::clock::{Clock, Duration, Time};
use crate::error::Error;
use crate::ids::{ActorId, EdgeId, MsgId, Slug};
use crate::queue::{EventQueue, QueueKey};
use crate::rng::Rng;
use crate::trace::{
    Actor, Annotations, DropPayload, DropReason, Edge, FaultEcho, Header, Kind, MAX_EVENTS,
    Payload, ReceivePayload, Recorder, SendPayload, Trace,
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

/// What [`Engine::step`] hands back.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Next<P> {
    /// A message arrived.
    Delivered(Delivery<P>),
    /// A timer fired.
    Woke(Wake<P>),
}

#[derive(Clone, Debug)]
enum Item<P> {
    Deliver {
        to: ActorId,
        edge: EdgeId,
        msg: MsgId,
        annotations: Annotations,
        data: P,
    },
    Timer {
        actor: ActorId,
        timer: TimerId,
        data: P,
    },
}

/// The simulation engine for one run. `P` is the model's own message and timer data.
#[derive(Clone, Debug)]
pub struct Engine<P> {
    clock: Clock,
    rng: Rng,
    queue: EventQueue<Item<P>>,
    recorder: Recorder,
    in_flight: BTreeMap<MsgId, QueueKey>,
    timers: BTreeMap<TimerId, QueueKey>,
    next_timer: u64,
    steps: u64,
    max_steps: u64,
}

impl<P> Engine<P> {
    /// A new run at time zero, with the generator seeded from `config.seed`.
    ///
    /// # Errors
    /// [`Error::LimitTooHigh`] if `config.max_events` is above the contract's limit or
    /// `config.max_steps` is above [`MAX_STEPS`].
    pub fn new(config: Config) -> Result<Self, Error> {
        if config.max_steps > MAX_STEPS {
            return Err(Error::LimitTooHigh);
        }
        let header = Header {
            model: config.model,
            scenario: config.scenario,
            seed: config.seed,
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

    /// Records the echo of a fault from the request's plan (fault kinds: P0-13).
    ///
    /// # Errors
    /// [`Error::UnknownTarget`], [`Error::DuplicateId`] or [`Error::TooMany`].
    pub fn declare_fault(&mut self, fault: FaultEcho) -> Result<(), Error> {
        self.recorder.declare_fault(fault)
    }

    /// Sends a message: records `send` now and queues its delivery after `latency`.
    ///
    /// # Errors
    /// Any `send` rule (unknown actor or edge, wrong sender, a reused message id), or
    /// [`Error::TimeOverflow`] if the delivery time is out of range. On error nothing is
    /// recorded or queued.
    pub fn send(&mut self, out: Outgoing<P>) -> Result<MsgId, Error> {
        let at = self.now().checked_add(out.latency)?;
        let to = self
            .recorder
            .edge(&out.edge)
            .ok_or(Error::UnknownEdge)?
            .to
            .clone();
        let msg = out.payload.msg.clone();
        self.recorder.record(
            self.now(),
            Some(out.actor),
            Some(out.edge.clone()),
            out.on_send,
            Payload::Send(out.payload),
        )?;
        let key = self.queue.push(
            at,
            Item::Deliver {
                to,
                edge: out.edge,
                msg: msg.clone(),
                annotations: out.on_receive,
                data: out.data,
            },
        )?;
        self.in_flight.insert(msg.clone(), key);
        Ok(msg)
    }

    /// Loses a message that is still in flight: removes its delivery and records `drop` now.
    ///
    /// # Errors
    /// [`Error::NotInFlight`] if the message was never sent or has already arrived or dropped.
    pub fn drop_in_flight(
        &mut self,
        msg: &MsgId,
        reason: DropReason,
        annotations: Annotations,
    ) -> Result<P, Error> {
        let key = *self.in_flight.get(msg).ok_or(Error::NotInFlight)?;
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
        match self.queue.remove(key) {
            Some(Item::Deliver { data, .. }) => Ok(data),
            _ => Err(Error::NotInFlight),
        }
    }

    /// `true` if `msg` was sent and has neither arrived nor been dropped.
    #[must_use]
    pub fn is_in_flight(&self, msg: &MsgId) -> bool {
        self.in_flight.contains_key(msg)
    }

    /// Sets a timer for `actor` that fires after `after`.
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
        let key = self.queue.push(at, Item::Timer { actor, timer, data })?;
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

    /// Takes the earliest queued item, moves the clock to it and returns it. A delivery is
    /// recorded as `receive` first. Returns `None` when nothing is queued.
    ///
    /// # Errors
    /// [`Error::StepLimit`] after `max_steps` items, [`Error::EventLimit`] when the trace is
    /// full, or a contract rule broken by the delivery. The limit errors leave the queue
    /// untouched, so a delivery is never lost to them. Treat any error from `step` as the end
    /// of the run.
    pub fn step(&mut self) -> Result<Option<Next<P>>, Error> {
        if self.queue.is_empty() {
            return Ok(None);
        }
        if self.steps >= self.max_steps {
            return Err(Error::StepLimit);
        }
        // A delivery records `receive`; refuse before popping, so nothing is lost.
        if self
            .queue
            .peek()
            .is_some_and(|i| matches!(i, Item::Deliver { .. }))
            && self.recorder.is_full()
        {
            return Err(Error::EventLimit);
        }
        let Some((at, item)) = self.queue.pop() else {
            return Ok(None);
        };
        self.steps = self.steps.checked_add(1).ok_or(Error::CounterOverflow)?;
        self.clock.advance_to(at)?;
        match item {
            Item::Deliver {
                to,
                edge,
                msg,
                annotations,
                data,
            } => {
                self.in_flight.remove(&msg);
                self.recorder.record(
                    at,
                    Some(to.clone()),
                    Some(edge.clone()),
                    annotations,
                    Payload::Receive(ReceivePayload {
                        msg: msg.clone(),
                        delayed_by: None,
                        duplicate: false,
                        reordered: false,
                    }),
                )?;
                Ok(Some(Next::Delivered(Delivery {
                    to,
                    edge,
                    msg,
                    data,
                })))
            }
            Item::Timer { actor, timer, data } => {
                self.timers.remove(&timer);
                Ok(Some(Next::Woke(Wake { actor, timer, data })))
            }
        }
    }

    /// Ends the run and returns the trace. Messages still in flight are left undelivered.
    ///
    /// # Errors
    /// [`Error::LoneConcurrent`] if a `concurrent` group has only one event.
    pub fn finish(self) -> Result<Trace, Error> {
        self.recorder.finish()
    }
}
