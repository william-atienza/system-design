//! The choreographed saga: three services, their outboxes and the broker. The rules are in the
//! documentation of [`saga`](super#the-choreographed-saga).
//!
//! The model keeps every timer on the broker, because the broker never stops. The engine
//! removes the timers of a service that crashes, but the rows that need them stay. A service
//! that is down does nothing at its timer, and the model looks again later.

use alloc::collections::BTreeMap;
use alloc::format;
use alloc::string::String;
use alloc::vec::Vec;

use sim_core::fault::CrashPoint;
use sim_core::model::{Ctx, Message, Table};
use sim_core::trace::{Annotations, Fields};
use sim_core::{ActorId, Duration, EdgeId, Error, Slug, Text, Time};

use super::{
    BROKER, COORDINATOR, Command, MAX_ATTEMPT, Msg, RECEIVER, REPAIR_AFTER, SENDER, State, Step,
    TransferSaga, longer, reference, word,
};

/// A service that writes events to its outbox and reads events from the broker.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Service {
    /// The transfers service.
    Transfers,
    /// The wallet service of the sender.
    Sender,
    /// The wallet service of the receiver.
    Receiver,
}

impl Service {
    const fn actor(self) -> &'static str {
        match self {
            Self::Transfers => COORDINATOR,
            Self::Sender => SENDER,
            Self::Receiver => RECEIVER,
        }
    }

    /// The edge of its events and its `acked`.
    const fn out_edge(self) -> &'static str {
        match self {
            Self::Transfers => super::TRANSFERS_TO_BROKER,
            Self::Sender => super::SENDER_TO_BROKER,
            Self::Receiver => super::RECEIVER_TO_BROKER,
        }
    }

    /// The edge of the events that it reads and of `accepted`.
    const fn in_edge(self) -> &'static str {
        match self {
            Self::Transfers => super::BROKER_TO_TRANSFERS,
            Self::Sender => super::BROKER_TO_SENDER,
            Self::Receiver => super::BROKER_TO_RECEIVER,
        }
    }

    fn is_down(self, ctx: &Ctx<Msg>) -> Result<bool, Error> {
        Ok(ctx.is_crashed(&ActorId::new(self.actor())?))
    }
}

/// What a service tells the other services. Each one occurs at most once for each transfer.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Event {
    /// The app asked for a transfer.
    Requested,
    /// The debit is posted.
    Debited,
    /// The credit is posted.
    Credited,
    /// The receiver's account is closed: no credit.
    Rejected,
    /// The sender got no result before `step-deadline`.
    TimedOut,
    /// The credit can never be posted.
    Cancelled,
    /// The sender has the money again.
    Refunded,
}

impl Event {
    const fn as_str(self) -> &'static str {
        match self {
            Self::Requested => "requested",
            Self::Debited => "debited",
            Self::Credited => "credited",
            Self::Rejected => "rejected",
            Self::TimedOut => "timed-out",
            Self::Cancelled => "cancelled",
            Self::Refunded => "refunded",
        }
    }

    /// The service that writes it.
    const fn source(self) -> Service {
        match self {
            Self::Requested => Service::Transfers,
            Self::Debited | Self::TimedOut | Self::Refunded => Service::Sender,
            Self::Credited | Self::Rejected | Self::Cancelled => Service::Receiver,
        }
    }

    /// The services that react to it.
    const fn readers(self) -> &'static [Service] {
        match self {
            Self::Requested | Self::Rejected | Self::Cancelled => &[Service::Sender],
            Self::Debited | Self::TimedOut => &[Service::Receiver],
            Self::Credited => &[Service::Sender, Service::Transfers],
            Self::Refunded => &[Service::Transfers],
        }
    }

    /// The marker on the first send with an `attempt` above 1.
    const fn retry_marker(self) -> Option<&'static str> {
        match self {
            Self::Requested | Self::Debited => Some("step-retried"),
            Self::Rejected | Self::TimedOut | Self::Cancelled => Some("compensation-retried"),
            Self::Credited | Self::Refunded => None,
        }
    }

    /// The key of every message that carries it.
    fn key(self, transfer: u32) -> String {
        format!("{}-{}", reference(transfer), self.as_str())
    }
}

/// What travels on the messages and timers of the choreographed saga. `transfer` counts
/// from 1.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Signal {
    /// A service sends an event from its outbox to the broker.
    Publish {
        /// Which transfer.
        transfer: u32,
        /// The event.
        event: Event,
    },
    /// The broker stored the event.
    Accepted {
        /// Which transfer.
        transfer: u32,
        /// The event.
        event: Event,
    },
    /// The broker sends an event to a service.
    Deliver {
        /// Which delivery of the broker's log.
        delivery: usize,
    },
    /// The service processed the event.
    Acked {
        /// Which delivery of the broker's log.
        delivery: usize,
    },
    /// Timer: send the event again if the broker did not accept it.
    PublishDue {
        /// Which transfer.
        transfer: u32,
        /// The event.
        event: Event,
        /// How long to wait after this send.
        wait: Duration,
    },
    /// Timer: send the event again if the service did not process it.
    DeliverDue {
        /// Which delivery of the broker's log.
        delivery: usize,
        /// Which send is next.
        attempt: u16,
        /// How long to wait after this send.
        wait: Duration,
    },
    /// Timer of the sender: the wait for the result of the credit is over.
    ResultDue {
        /// Which transfer.
        transfer: u32,
        /// How long to wait if the sender is down.
        wait: Duration,
    },
    /// Timer of the transfers service: the wait for the end of the transfer is over.
    EndDue {
        /// Which transfer.
        transfer: u32,
        /// How long to wait if the service is down.
        wait: Duration,
    },
    /// Timer of the transfers service: [`REPAIR_AFTER`] since the request.
    RepairDue {
        /// Which transfer.
        transfer: u32,
    },
}

/// The `status` of a `requests` row. It does not name the step, because the transfers service
/// does not know the step.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RequestStatus {
    /// The service wrote the request. It got no end event.
    Requested,
    /// End: the receiver has the money.
    Completed,
    /// End: the sender has the money.
    Compensated,
    /// No end event came: a person must look at the transfer.
    NeedsRepair,
}

impl RequestStatus {
    /// The word in the `requests` table.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Requested => "requested",
            Self::Completed => "completed",
            Self::Compensated => "compensated",
            Self::NeedsRepair => "needs-repair",
        }
    }

    /// `true` for `completed` and `compensated`: the transfer is over.
    #[must_use]
    pub const fn is_ended(self) -> bool {
        matches!(self, Self::Completed | Self::Compensated)
    }
}

/// One row of the `requests` table, with what its timers need.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Request {
    status: RequestStatus,
    since: Time,
    stuck: bool,
}

/// One outbox row: the last event of a service for one transfer.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Written {
    event: Event,
    since: Time,
    sends: u16,
    published: bool,
}

/// The outbox of one service: its table, and the same facts by transfer.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Outbox {
    table: Table,
    rows: BTreeMap<u32, Written>,
}

/// One event that the broker must bring to one service.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Delivery {
    transfer: u32,
    event: Event,
    to: Service,
    since: Time,
    acked: bool,
}

/// What only the choreographed saga keeps.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(super) struct Flow {
    table: Table,
    requests: BTreeMap<u32, Request>,
    outboxes: BTreeMap<Service, Outbox>,
    broker: Vec<Delivery>,
}

impl Flow {
    pub(super) fn new() -> Result<Self, Error> {
        let mut outboxes = BTreeMap::new();
        for service in [Service::Transfers, Service::Sender, Service::Receiver] {
            let table = Table::new(ActorId::new(service.actor())?, "outbox")?;
            let rows = BTreeMap::new();
            outboxes.insert(service, Outbox { table, rows });
        }
        Ok(Self {
            table: Table::new(ActorId::new(COORDINATOR)?, "requests")?,
            requests: BTreeMap::new(),
            outboxes,
            broker: Vec::new(),
        })
    }

    pub(super) fn request(&self, transfer: u32) -> Option<RequestStatus> {
        self.requests.get(&transfer).map(|r| r.status)
    }
}

/// `true` if the wait that began at `since` is longer than [`REPAIR_AFTER`]. A crash fault
/// restarts its actor within one day, or never. The resends then stop, so that the run ends.
fn is_over(ctx: &Ctx<Msg>, since: Time) -> Result<bool, Error> {
    Ok(ctx.now().since(since)?.as_millis() > REPAIR_AFTER)
}

fn set_timer(ctx: &mut Ctx<Msg>, after: Duration, signal: Signal) -> Result<(), Error> {
    ctx.set_timer(ActorId::new(BROKER)?, after, Msg::Signal(signal))
        .map(|_| ())
}

/// A message that carries `event`, or an answer about it.
fn send(
    state: &State,
    ctx: &mut Ctx<Msg>,
    (op, edge): (&str, &str),
    (transfer, event): (u32, Event),
    attempt: Option<u16>,
    marker: Annotations,
    signal: Signal,
) -> Result<(), Error> {
    let mut message = Message::new(EdgeId::new(edge)?, Slug::new(op)?, Msg::Signal(signal))
        .latency(state.latency)
        .reference(Text::new(&reference(transfer))?)
        .key(Text::new(&event.key(transfer))?)
        .on_send(marker);
    // An answer carries no money and has no attempt.
    if let Some(attempt) = attempt {
        message = message.amount(state.amount).attempt(attempt);
    }
    ctx.send(message).map(|_| ())
}

/// Handles a message or a timer of the choreographed saga.
pub(super) fn handle(state: &mut State, ctx: &mut Ctx<Msg>, signal: Signal) -> Result<(), Error> {
    match signal {
        Signal::Publish { transfer, event } => accept(state, ctx, transfer, event),
        Signal::Accepted { transfer, event } => published(state, ctx, transfer, event),
        Signal::Deliver { delivery } => consume(state, ctx, delivery),
        Signal::Acked { delivery } => {
            if let Some(d) = state.flow.broker.get_mut(delivery) {
                d.acked = true;
            }
            Ok(())
        }
        Signal::PublishDue {
            transfer,
            event,
            wait,
        } => publish_due(state, ctx, transfer, event, wait),
        Signal::DeliverDue {
            delivery,
            attempt,
            wait,
        } => deliver(state, ctx, delivery, attempt, wait),
        Signal::ResultDue { transfer, wait } => result_due(state, ctx, transfer, wait),
        Signal::EndDue { transfer, wait } => end_due(state, ctx, transfer, wait),
        Signal::RepairDue { transfer } => {
            let ended = state
                .flow
                .request(transfer)
                .is_none_or(RequestStatus::is_ended);
            if !ended && !Service::Transfers.is_down(ctx)? {
                write_request(state, ctx, transfer, RequestStatus::NeedsRepair)?;
            }
            Ok(())
        }
    }
}

// ---- The outbox and the broker ----

/// Writes `event` to the outbox of its service. The caller calls it in the transaction of the
/// business row, and `group` holds both writes together.
fn write_event(
    state: &mut State,
    ctx: &mut Ctx<Msg>,
    transfer: u32,
    event: Event,
    group: Annotations,
) -> Result<(), Error> {
    let key = reference(transfer);
    let written = Written {
        event,
        since: ctx.now(),
        sends: 0,
        published: false,
    };
    let fields = [
        ("event", word(event.as_str())?),
        ("status", word("pending")?),
    ];
    if let Some(outbox) = state.flow.outboxes.get_mut(&event.source()) {
        if outbox.rows.insert(transfer, written).is_some() {
            outbox.table.update(ctx, &key, &fields, group)?;
        } else {
            let mut row = Fields::new();
            for (name, value) in fields {
                row.insert(Slug::new(name)?, value)?;
            }
            outbox.table.insert(ctx, &key, row, group)?;
        }
    }
    let wait = longer(state.retry_after)?;
    set_timer(
        ctx,
        state.retry_after,
        Signal::PublishDue {
            transfer,
            event,
            wait,
        },
    )
}

/// The row of `event`, if the broker did not accept it and no later event replaced it.
fn pending(state: &mut State, transfer: u32, event: Event) -> Option<&mut Written> {
    let outbox = state.flow.outboxes.get_mut(&event.source())?;
    let row = outbox.rows.get_mut(&transfer)?;
    (row.event == event && !row.published).then_some(row)
}

/// The service sends the event from its outbox to the broker.
fn publish(
    state: &mut State,
    ctx: &mut Ctx<Msg>,
    transfer: u32,
    event: Event,
) -> Result<(), Error> {
    let Some(row) = pending(state, transfer, event) else {
        return Ok(());
    };
    row.sends = row.sends.saturating_add(1).min(MAX_ATTEMPT);
    let attempt = row.sends;
    let marker = match event.retry_marker() {
        Some(name) if attempt > 1 => ctx.marker(name)?,
        _ if attempt > 1 => Annotations::NONE,
        _ if event == Event::Rejected => ctx.marker("compensation-started")?,
        _ => ctx.marker("event-published")?,
    };
    send(
        state,
        ctx,
        (event.as_str(), event.source().out_edge()),
        (transfer, event),
        Some(attempt),
        marker,
        Signal::Publish { transfer, event },
    )
}

fn publish_due(
    state: &mut State,
    ctx: &mut Ctx<Msg>,
    transfer: u32,
    event: Event,
    wait: Duration,
) -> Result<(), Error> {
    let Some(since) = pending(state, transfer, event).map(|row| row.since) else {
        return Ok(());
    };
    if is_over(ctx, since)? {
        return Ok(());
    }
    if !event.source().is_down(ctx)? {
        publish(state, ctx, transfer, event)?;
    }
    let next = Signal::PublishDue {
        transfer,
        event,
        wait: longer(wait)?,
    };
    set_timer(ctx, wait, next)
}

/// The broker stores the event, answers, and sends it to each reader. It does not look for
/// duplicates.
fn accept(state: &mut State, ctx: &mut Ctx<Msg>, transfer: u32, event: Event) -> Result<(), Error> {
    send(
        state,
        ctx,
        ("accepted", event.source().in_edge()),
        (transfer, event),
        None,
        Annotations::NONE,
        Signal::Accepted { transfer, event },
    )?;
    for &to in event.readers() {
        let delivery = state.flow.broker.len();
        state.flow.broker.push(Delivery {
            transfer,
            event,
            to,
            since: ctx.now(),
            acked: false,
        });
        deliver(state, ctx, delivery, 1, state.retry_after)?;
    }
    Ok(())
}

/// The broker accepted the event: its outbox row changes to `published`.
fn published(
    state: &mut State,
    ctx: &mut Ctx<Msg>,
    transfer: u32,
    event: Event,
) -> Result<(), Error> {
    let Some(row) = pending(state, transfer, event) else {
        return Ok(());
    };
    row.published = true;
    if let Some(outbox) = state.flow.outboxes.get_mut(&event.source()) {
        let status = [("status", word("published")?)];
        outbox
            .table
            .update(ctx, &reference(transfer), &status, Annotations::NONE)?;
    }
    Ok(())
}

/// Sends an event to its reader until the reader says that it processed the event.
fn deliver(
    state: &State,
    ctx: &mut Ctx<Msg>,
    delivery: usize,
    attempt: u16,
    wait: Duration,
) -> Result<(), Error> {
    let Some(&d) = state.flow.broker.get(delivery).filter(|d| !d.acked) else {
        return Ok(());
    };
    if is_over(ctx, d.since)? {
        return Ok(());
    }
    let marker = match d.event.retry_marker() {
        Some(name) if attempt > 1 => ctx.marker(name)?,
        _ => Annotations::NONE,
    };
    send(
        state,
        ctx,
        (d.event.as_str(), d.to.in_edge()),
        (d.transfer, d.event),
        Some(attempt),
        marker,
        Signal::Deliver { delivery },
    )?;
    let next = Signal::DeliverDue {
        delivery,
        attempt: attempt.saturating_add(1).min(MAX_ATTEMPT),
        wait: longer(wait)?,
    };
    set_timer(ctx, wait, next)
}

/// A service gets an event. It answers `acked` after its commit, so a crash gives one more
/// delivery and not a lost event.
fn consume(state: &mut State, ctx: &mut Ctx<Msg>, delivery: usize) -> Result<(), Error> {
    let Some(&d) = state.flow.broker.get(delivery) else {
        return Ok(());
    };
    match d.to {
        Service::Transfers => on_transfers(state, ctx, d.transfer, d.event)?,
        Service::Sender => on_sender(state, ctx, d.transfer, d.event)?,
        Service::Receiver => on_receiver(state, ctx, d.transfer, d.event)?,
    }
    if d.to.is_down(ctx)? {
        return Ok(());
    }
    send(
        state,
        ctx,
        ("acked", d.to.out_edge()),
        (d.transfer, d.event),
        None,
        Annotations::NONE,
        Signal::Acked { delivery },
    )
}

// ---- The transfers service ----

/// The app asks for a transfer: the request and its event are one transaction.
pub(super) fn request(state: &mut State, ctx: &mut Ctx<Msg>, transfer: u32) -> Result<(), Error> {
    match state.flow.request(transfer) {
        Some(r) if r.is_ended() => {
            let completed = r == RequestStatus::Completed;
            return TransferSaga::answer_app(state, ctx, transfer, completed);
        }
        Some(_) => return Ok(()),
        None => {}
    }
    if TransferSaga::crashed(ctx, COORDINATOR, CrashPoint::BeforeCommit)? {
        return Ok(());
    }
    let key = reference(transfer);
    let group = Slug::new(&format!("commit-{}", Event::Requested.key(transfer)))?;
    let note = Annotations {
        concurrent: Some(group.clone()),
        ..ctx.marker("saga-started")?
    };
    let row = TransferSaga::row(state, RequestStatus::Requested.as_str())?;
    state.flow.table.insert(ctx, &key, row, note)?;
    let request = Request {
        status: RequestStatus::Requested,
        since: ctx.now(),
        stuck: false,
    };
    state.flow.requests.insert(transfer, request);
    let group = Annotations::concurrent(group);
    write_event(state, ctx, transfer, Event::Requested, group)?;
    // One `step-deadline` for the credit, and one for the compensation.
    let deadline = state.step_deadline.as_millis().saturating_mul(2);
    let wait = state.retry_after;
    set_timer(
        ctx,
        Duration::from_millis(deadline)?,
        Signal::EndDue { transfer, wait },
    )?;
    set_timer(
        ctx,
        Duration::from_millis(REPAIR_AFTER)?,
        Signal::RepairDue { transfer },
    )?;
    if TransferSaga::crashed(ctx, COORDINATOR, CrashPoint::AfterCommit)? {
        return Ok(());
    }
    publish(state, ctx, transfer, Event::Requested)
}

/// Changes the status of a request. The first change after the alarm also ends the alarm.
fn write_request(
    state: &mut State,
    ctx: &mut Ctx<Msg>,
    transfer: u32,
    to: RequestStatus,
) -> Result<(), Error> {
    let key = reference(transfer);
    let marker = match to {
        RequestStatus::Requested => Annotations::NONE,
        ended => ctx.marker(ended.as_str())?,
    };
    let status = [("status", word(to.as_str())?)];
    state.flow.table.update(ctx, &key, &status, marker)?;
    let Some(request) = state.flow.requests.get_mut(&transfer) else {
        return Ok(());
    };
    request.status = to;
    if core::mem::take(&mut request.stuck) {
        let words = ("stuck", to.as_str());
        TransferSaga::saga_state(ctx, COORDINATOR, &key, words, Annotations::NONE)?;
    }
    Ok(())
}

/// The transfers service learns that a transfer ended, and tells the app.
fn on_transfers(
    state: &mut State,
    ctx: &mut Ctx<Msg>,
    transfer: u32,
    event: Event,
) -> Result<(), Error> {
    let to = match event {
        Event::Credited => RequestStatus::Completed,
        Event::Refunded => RequestStatus::Compensated,
        _ => return Ok(()),
    };
    if state
        .flow
        .request(transfer)
        .is_some_and(RequestStatus::is_ended)
    {
        // The service can have stopped before it told the app, so it tells the app again.
        ctx.record_marker(None, "duplicate-ignored")?;
    } else {
        if TransferSaga::crashed(ctx, COORDINATOR, CrashPoint::BeforeCommit)? {
            return Ok(());
        }
        write_request(state, ctx, transfer, to)?;
        if TransferSaga::crashed(ctx, COORDINATOR, CrashPoint::AfterCommit)? {
            return Ok(());
        }
    }
    TransferSaga::answer_app(state, ctx, transfer, to == RequestStatus::Completed)
}

/// No end event came in time: the alarm. It cannot say where the transfer stopped.
fn end_due(
    state: &mut State,
    ctx: &mut Ctx<Msg>,
    transfer: u32,
    wait: Duration,
) -> Result<(), Error> {
    let Some(request) = state.flow.requests.get_mut(&transfer) else {
        return Ok(());
    };
    if request.status != RequestStatus::Requested || is_over(ctx, request.since)? {
        return Ok(());
    }
    if Service::Transfers.is_down(ctx)? {
        let next = longer(wait)?;
        return set_timer(
            ctx,
            wait,
            Signal::EndDue {
                transfer,
                wait: next,
            },
        );
    }
    request.stuck = true;
    let marker = ctx.marker("saga-stuck")?;
    let words = (RequestStatus::Requested.as_str(), "stuck");
    TransferSaga::saga_state(ctx, COORDINATOR, &reference(transfer), words, marker)
}

// ---- The wallet services ----

/// A transaction of a wallet service that writes an event: the entry, the row and the event.
fn step(
    state: &mut State,
    ctx: &mut Ctx<Msg>,
    transfer: u32,
    (command, step): (Command, Step),
    event: Event,
) -> Result<(), Error> {
    let actor = event.source().actor();
    // A crash here rolls the open transaction back, so nothing of it is recorded.
    if TransferSaga::crashed(ctx, actor, CrashPoint::BeforeCommit)? {
        return Ok(());
    }
    let group = Slug::new(&format!("commit-{}", event.key(transfer)))?;
    let group = TransferSaga::commit(state, ctx, transfer, command, step, Some(group))?;
    write_event(state, ctx, transfer, event, group)?;
    if TransferSaga::crashed(ctx, actor, CrashPoint::AfterCommit)? {
        return Ok(());
    }
    publish(state, ctx, transfer, event)
}

/// The sender posts the debit, and waits for the result of the credit.
fn on_sender(
    state: &mut State,
    ctx: &mut Ctx<Msg>,
    transfer: u32,
    event: Event,
) -> Result<(), Error> {
    let known = state.sender.steps.get(&transfer).copied();
    match (event, known) {
        (Event::Requested, None) => {
            let debit = (Command::Debit, Step::Posted);
            step(state, ctx, transfer, debit, Event::Debited)?;
            if state.sender.steps.contains_key(&transfer) {
                let wait = state.retry_after;
                let deadline = state.step_deadline;
                set_timer(ctx, deadline, Signal::ResultDue { transfer, wait })?;
            }
            Ok(())
        }
        (Event::Rejected | Event::Cancelled, Some(Step::Posted | Step::TimedOut)) => {
            let refund = (Command::Refund, Step::Refunded);
            step(state, ctx, transfer, refund, Event::Refunded)
        }
        (Event::Credited, Some(Step::Posted | Step::TimedOut)) => {
            if TransferSaga::crashed(ctx, SENDER, CrashPoint::BeforeCommit)? {
                return Ok(());
            }
            state.sender.steps.insert(transfer, Step::Settled);
            let status = [("status", word(Step::Settled.as_str())?)];
            let table = &mut state.sender.table;
            table.update(ctx, &reference(transfer), &status, Annotations::NONE)?;
            TransferSaga::crashed(ctx, SENDER, CrashPoint::AfterCommit).map(|_| ())
        }
        _ => ctx.record_marker(None, "duplicate-ignored").map(|_| ()),
    }
}

/// The sender's deadline. It reads the row again: a result can arrive at the same moment, and
/// the sender must then not start a compensation.
fn result_due(
    state: &mut State,
    ctx: &mut Ctx<Msg>,
    transfer: u32,
    wait: Duration,
) -> Result<(), Error> {
    let waits = |state: &State| state.sender.steps.get(&transfer) == Some(&Step::Posted);
    if !waits(state) {
        return Ok(());
    }
    if !Service::Sender.is_down(ctx)? {
        expire(state, ctx, transfer)?;
    }
    let since = state
        .flow
        .outboxes
        .get(&Service::Sender)
        .and_then(|o| o.rows.get(&transfer))
        .map(|row| row.since);
    let Some(since) = since.filter(|_| waits(state)) else {
        return Ok(());
    };
    if is_over(ctx, since)? {
        return Ok(());
    }
    let next = Signal::ResultDue {
        transfer,
        wait: longer(wait)?,
    };
    set_timer(ctx, wait, next)
}

/// The sender asks the receiver to make the credit impossible. It does not refund yet, because
/// the credit can already be posted. Until the broker has `debited`, the sender waits: one
/// outbox row holds one event.
fn expire(state: &mut State, ctx: &mut Ctx<Msg>, transfer: u32) -> Result<(), Error> {
    if pending(state, transfer, Event::Debited).is_some()
        || TransferSaga::crashed(ctx, SENDER, CrashPoint::BeforeCommit)?
    {
        return Ok(());
    }
    let group = Slug::new(&format!("commit-{}", Event::TimedOut.key(transfer)))?;
    let note = Annotations {
        concurrent: Some(group.clone()),
        ..ctx.marker("compensation-started")?
    };
    state.sender.steps.insert(transfer, Step::TimedOut);
    let status = [("status", word(Step::TimedOut.as_str())?)];
    let table = &mut state.sender.table;
    table.update(ctx, &reference(transfer), &status, note)?;
    let group = Annotations::concurrent(group);
    write_event(state, ctx, transfer, Event::TimedOut, group)?;
    if TransferSaga::crashed(ctx, SENDER, CrashPoint::AfterCommit)? {
        return Ok(());
    }
    publish(state, ctx, transfer, Event::TimedOut)
}

/// The receiver posts the credit, rejects it, or writes a tombstone. It decides one time.
fn on_receiver(
    state: &mut State,
    ctx: &mut Ctx<Msg>,
    transfer: u32,
    event: Event,
) -> Result<(), Error> {
    let known = state.receiver.steps.get(&transfer).copied();
    let (act, answer) = match (event, known) {
        (Event::Debited, None) if !state.account_open => {
            ((Command::Credit, Step::Rejected), Event::Rejected)
        }
        (Event::Debited, None) => ((Command::Credit, Step::Posted), Event::Credited),
        (Event::TimedOut, None) => ((Command::Cancel, Step::Cancelled), Event::Cancelled),
        (Event::Debited, Some(Step::Cancelled)) => {
            return ctx.record_marker(None, "late-step-rejected").map(|_| ());
        }
        // The outbox already holds the answer to `timed-out`.
        (Event::TimedOut, Some(Step::Posted | Step::Rejected)) => return Ok(()),
        _ => return ctx.record_marker(None, "duplicate-ignored").map(|_| ()),
    };
    step(state, ctx, transfer, act, answer)
}
