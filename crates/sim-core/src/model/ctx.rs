//! [`Ctx`]: what a model's handler may do during a run.

use alloc::boxed::Box;
use alloc::collections::BTreeSet;
use alloc::format;
use alloc::vec::Vec;

use crate::clock::{Duration, Time};
use crate::content::Content;
use crate::engine::{Engine, Outgoing, TimerId};
use crate::error::Error;
use crate::fault::CrashPoint;
use crate::ids::{ActorId, EdgeId, MsgId, Slug, Text};
use crate::money::Money;
use crate::rng::Rng;
use crate::trace::{Annotations, DropReason, Payload, SendPayload, StatePayload, TimeoutPayload};

/// A message a model wants to send: the edge, the operation and the model's own data, plus
/// the optional fields the trace shows. Build it with [`Message::new`] and the setters, then
/// pass it to [`Ctx::send`], which picks the sender (the edge's `from` actor) and the id.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Message<P> {
    edge: EdgeId,
    op: Slug,
    data: P,
    latency: Duration,
    reference: Option<Text>,
    key: Option<Text>,
    amount: Option<Money>,
    attempt: Option<u16>,
    reply_to: Option<MsgId>,
    made_from: Option<MsgId>,
    content: Option<Box<Content>>,
    on_send: Annotations,
    on_receive: Annotations,
    is_control: bool,
}

impl<P> Message<P> {
    /// A message with operation `op` on `edge`, carrying `data`, with no latency yet.
    #[must_use]
    pub const fn new(edge: EdgeId, op: Slug, data: P) -> Self {
        Self {
            edge,
            op,
            data,
            latency: Duration::ZERO,
            reference: None,
            key: None,
            amount: None,
            attempt: None,
            reply_to: None,
            made_from: None,
            content: None,
            on_send: Annotations::NONE,
            on_receive: Annotations::NONE,
            is_control: false,
        }
    }

    /// Gives the message an id of the control series (`c1`, `c2`, and so on). So a model can add
    /// control messages to a run, and each other message keeps its id.
    #[must_use]
    pub const fn control(mut self) -> Self {
        self.is_control = true;
        self
    }

    /// How long it travels before the fault plan changes it.
    #[must_use]
    pub const fn latency(mut self, latency: Duration) -> Self {
        self.latency = latency;
        self
    }

    /// The business reference it carries (`ref` in the trace).
    #[must_use]
    pub fn reference(mut self, reference: Text) -> Self {
        self.reference = Some(reference);
        self
    }

    /// The idempotency key it carries.
    #[must_use]
    pub fn key(mut self, key: Text) -> Self {
        self.key = Some(key);
        self
    }

    /// The amount it carries.
    #[must_use]
    pub const fn amount(mut self, amount: Money) -> Self {
        self.amount = Some(amount);
        self
    }

    /// Which attempt this is, from 1 (at most 1000).
    #[must_use]
    pub const fn attempt(mut self, attempt: u16) -> Self {
        self.attempt = Some(attempt);
        self
    }

    /// The request that this message answers. The sender received it, and this message goes back
    /// to the actor that sent it.
    #[must_use]
    pub fn reply_to(mut self, request: MsgId) -> Self {
        self.reply_to = Some(request);
        self
    }

    /// The message that the sender received and made this one from. A retry has none.
    #[must_use]
    pub fn made_from(mut self, source: MsgId) -> Self {
        self.made_from = Some(source);
        self
    }

    /// The message as it is on the wire. Set it only where the payload matters to the lesson.
    #[must_use]
    pub fn content(mut self, content: Content) -> Self {
        self.content = Some(Box::new(content));
        self
    }

    /// Narration on the `send` event, usually from [`Ctx::marker`].
    #[must_use]
    pub fn on_send(mut self, annotations: Annotations) -> Self {
        self.on_send = annotations;
        self
    }

    /// Narration on the first `receive` of the message.
    #[must_use]
    pub fn on_receive(mut self, annotations: Annotations) -> Self {
        self.on_receive = annotations;
        self
    }
}

/// The run as a model sees it: the engine's primitives, plus message ids and markers.
///
/// Every event a model records goes through here, so the context can check that each marker
/// is one the model declared ([`crate::model::Model::markers`]) and is used at most once.
#[derive(Debug)]
pub struct Ctx<P> {
    pub(super) engine: Engine<P>,
    declared: Vec<Slug>,
    used: BTreeSet<Slug>,
    next_msg: u32,
    next_control: u32,
}

impl<P: Clone> Ctx<P> {
    pub(super) fn new(engine: Engine<P>, markers: &[&str]) -> Result<Self, Error> {
        let declared = markers
            .iter()
            .map(|m| Slug::new(m))
            .collect::<Result<Vec<_>, _>>()?;
        Ok(Self {
            engine,
            declared,
            used: BTreeSet::new(),
            next_msg: 0,
            next_control: 0,
        })
    }

    /// The current simulated time.
    #[must_use]
    pub const fn now(&self) -> Time {
        self.engine.now()
    }

    /// The run's seeded generator, the only randomness a model may use.
    pub const fn rng(&mut self) -> &mut Rng {
        self.engine.rng()
    }

    /// The marker `name` for an event's annotations, the first time it is asked for in the
    /// run; no annotations after that. A marker is a narration point a lesson step binds to,
    /// so it names the first time something happens ("the first retry"); later repeats of
    /// the same thing carry none.
    ///
    /// # Errors
    /// [`Error::UndeclaredMarker`] if the model does not declare `name`.
    pub fn marker(&mut self, name: &str) -> Result<Annotations, Error> {
        let slug = self.declared_marker(name)?;
        Ok(if self.used.insert(slug.clone()) {
            Annotations::marker(slug)
        } else {
            Annotations::NONE
        })
    }

    /// Records a `marker` event for `name` at `actor` (or for the whole scene), the first time
    /// only. Returns whether it recorded one.
    ///
    /// # Errors
    /// [`Error::UndeclaredMarker`], or a recording error.
    pub fn record_marker(&mut self, actor: Option<ActorId>, name: &str) -> Result<bool, Error> {
        let annotations = self.marker(name)?;
        if annotations.marker.is_none() {
            return Ok(false);
        }
        self.engine.record(actor, annotations, Payload::Marker)?;
        Ok(true)
    }

    fn declared_marker(&self, name: &str) -> Result<Slug, Error> {
        self.declared
            .iter()
            .find(|m| m.as_str() == name)
            .cloned()
            .ok_or(Error::UndeclaredMarker)
    }

    /// Checks that a marker on annotations is declared, and claims it so [`Ctx::marker`]
    /// never hands it out again. The recorder refuses a marker recorded twice.
    fn claim(&mut self, annotations: &Annotations) -> Result<(), Error> {
        if let Some(m) = &annotations.marker {
            let slug = self.declared_marker(m.as_str())?;
            self.used.insert(slug);
        }
        Ok(())
    }

    /// Sends `message` from its edge's `from` actor, with the next message id (`m1`, `m2`,
    /// and so on; `c1`, `c2` for a [`Message::control`] message). The fault plan may drop, delay, duplicate or reorder it.
    ///
    /// # Errors
    /// [`Error::UnknownEdge`], [`Error::UndeclaredMarker`], [`Error::ActorCrashed`], or any
    /// rule [`Engine::send`] states.
    pub fn send(&mut self, message: Message<P>) -> Result<MsgId, Error> {
        self.claim(&message.on_send)?;
        self.claim(&message.on_receive)?;
        let actor = self
            .engine
            .edge(&message.edge)
            .ok_or(Error::UnknownEdge)?
            .from
            .clone();
        let (series, last) = if message.is_control {
            ('c', self.next_control)
        } else {
            ('m', self.next_msg)
        };
        let n = last.checked_add(1).ok_or(Error::CounterOverflow)?;
        let msg = MsgId::new(&format!("{series}{n}"))?;
        let payload = SendPayload {
            reference: message.reference,
            key: message.key,
            amount: message.amount.map(Money::to_wire),
            attempt: message.attempt,
            reply_to: message.reply_to,
            made_from: message.made_from,
            content: message.content,
            ..SendPayload::new(msg, message.op)
        };
        let sent = self.engine.send(Outgoing {
            actor,
            edge: message.edge,
            payload,
            latency: message.latency,
            on_send: message.on_send,
            on_receive: message.on_receive,
            data: message.data,
        })?;
        if message.is_control {
            self.next_control = n;
        } else {
            self.next_msg = n;
        }
        Ok(sent)
    }

    /// Records any event other than `send`, `receive` and `drop` (see [`Engine::record`]).
    /// Prefer the helpers: [`Ctx::state`], [`Ctx::timeout`], [`crate::model::Table`] and
    /// [`crate::model::Journal`].
    ///
    /// # Errors
    /// [`Error::UndeclaredMarker`], or any rule [`Engine::record`] states.
    pub fn record(
        &mut self,
        actor: Option<ActorId>,
        annotations: Annotations,
        payload: Payload,
    ) -> Result<u32, Error> {
        self.claim(&annotations)?;
        self.engine.record(actor, annotations, payload)
    }

    /// Records a `state` event: `actor` moves from `from` to `to`. Use the words of the
    /// design language's state vocabulary (`waiting`, `done`, `failed`, and so on), so the
    /// player gives the chip its role. See also [`crate::model::Status`].
    ///
    /// # Errors
    /// [`Error::InvalidSlug`], [`Error::UndeclaredMarker`], or a recording error.
    pub fn state(
        &mut self,
        actor: &ActorId,
        from: &str,
        to: &str,
        annotations: Annotations,
    ) -> Result<(), Error> {
        let payload = StatePayload {
            from: Slug::new(from)?,
            to: Slug::new(to)?,
            caused_by_fault: false,
            reference: None,
            key: None,
        };
        self.record(Some(actor.clone()), annotations, Payload::State(payload))
            .map(|_| ())
    }

    /// Records a `timeout` event: `actor` stopped waiting for a reply to `msg` after `after`.
    ///
    /// # Errors
    /// [`Error::UndeclaredMarker`], or a recording error such as [`Error::UnknownMessage`].
    pub fn timeout(
        &mut self,
        actor: &ActorId,
        msg: &MsgId,
        after: Duration,
        annotations: Annotations,
    ) -> Result<(), Error> {
        let payload = TimeoutPayload {
            msg: msg.clone(),
            after,
        };
        self.record(Some(actor.clone()), annotations, Payload::Timeout(payload))
            .map(|_| ())
    }

    /// Sets a timer for `actor` (see [`Engine::set_timer`]).
    ///
    /// # Errors
    /// As [`Engine::set_timer`].
    pub fn set_timer(
        &mut self,
        actor: ActorId,
        after: Duration,
        data: P,
    ) -> Result<TimerId, Error> {
        self.engine.set_timer(actor, after, data)
    }

    /// Cancels a timer that has not fired (see [`Engine::cancel_timer`]).
    ///
    /// # Errors
    /// As [`Engine::cancel_timer`].
    pub fn cancel_timer(&mut self, timer: TimerId) -> Result<P, Error> {
        self.engine.cancel_timer(timer)
    }

    /// Loses a message still in flight (see [`Engine::drop_in_flight`]).
    ///
    /// # Errors
    /// [`Error::UndeclaredMarker`], or as [`Engine::drop_in_flight`].
    pub fn drop_in_flight(
        &mut self,
        msg: &MsgId,
        reason: DropReason,
        annotations: Annotations,
    ) -> Result<P, Error> {
        self.claim(&annotations)?;
        self.engine.drop_in_flight(msg, reason, annotations)
    }

    /// `true` if `msg` has a delivery still pending.
    #[must_use]
    pub fn is_in_flight(&self, msg: &MsgId) -> bool {
        self.engine.is_in_flight(msg)
    }

    /// Marks a commit point (see [`Engine::crash_point`]). `true` means the actor is crashed
    /// and the handler must stop.
    ///
    /// # Errors
    /// As [`Engine::crash_point`].
    pub fn crash_point(&mut self, actor: &ActorId, point: CrashPoint) -> Result<bool, Error> {
        self.engine.crash_point(actor, point)
    }

    /// `true` if `actor` crashed and has not restarted.
    #[must_use]
    pub fn is_crashed(&self, actor: &ActorId) -> bool {
        self.engine.is_crashed(actor)
    }

    /// `true` if `actor` is neither crashed nor down.
    #[must_use]
    pub fn is_up(&self, actor: &ActorId) -> bool {
        self.engine.is_up(actor)
    }

    /// What `actor`'s own clock reads now (`clock-skew`).
    ///
    /// # Errors
    /// As [`Engine::local_millis`].
    pub fn local_millis(&self, actor: &ActorId) -> Result<i64, Error> {
        self.engine.local_millis(actor)
    }

    /// How stale `actor`'s data is now (`replica-lag`), if a lag window is open.
    #[must_use]
    pub fn replica_lag(&self, actor: &ActorId) -> Option<Duration> {
        self.engine.replica_lag(actor)
    }

    /// `true` if `actor`'s policy check fails open now (`policy-bypass`).
    #[must_use]
    pub fn policy_bypassed(&self, actor: &ActorId) -> bool {
        self.engine.policy_bypassed(actor)
    }
}
