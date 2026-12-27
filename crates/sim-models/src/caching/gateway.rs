//! The gateway that stops copies of one payment (P1-103, lesson C4).
//!
//! An API gateway is between the app and the payments service. Before it sends a payment on, it
//! writes the idempotency key to a key cache, only if the key is absent. This check and write is
//! one step of the cache, so two copies cannot both find the key absent:
//!
//! - **absent**: the key gets the status `in progress`, and the payment goes to the service;
//! - **`in progress`**: the gateway refuses the copy (`conflict`, HTTP 409);
//! - **`paid`** or **`refused`**: the gateway gives the stored reply.
//!
//! The run has one payment and its copies: the first request, a second tap while the payment is in
//! progress, [`COPIES`] copies after the reply, and one copy after the cache lost the key. The ledger
//! keeps the key as the unique reference of the posting. So it refuses the second debit when the
//! cache lost the key, and gives the first result (`exists`). In `key-cache-only` the ledger has no
//! unique reference: the customer pays two times.
//!
//! The gateway counts a stopped copy when the copy has its reply. The gateway writes a lost key
//! again. So the key cache keeps the state `restarted`, which shows that it lost a key.
//!
//! The run does not show the reply of the key cache. It takes one `latency`, as each message. The
//! run has no expiry of a key and no request with a different amount.

use alloc::format;
use alloc::string::String;

use sim_core::model::{Ctx, Message, Status, Table};
use sim_core::trace::{Annotations, Value};
use sim_core::{ActorId, Duration, EdgeId, Error, Invariant, Money, MsgId, Outcome, Slug, Text};

use super::{
    AMOUNT, APP, BalanceCaching, LEDGER, LEDGER_TO_PAYMENTS, Msg, PAYMENTS_TO_LEDGER, SERVICE,
    STATUS, State, insert_row,
};

pub(super) const GATE: &str = "gateway";
pub(super) const KEYS: &str = "keys";

const APP_TO_GATEWAY: &str = "app-to-gateway";
const GATEWAY_TO_APP: &str = "gateway-to-app";
const GATEWAY_TO_KEYS: &str = "gateway-to-keys";
const GATEWAY_TO_PAYMENTS: &str = "gateway-to-payments";
const PAYMENTS_TO_GATEWAY: &str = "payments-to-gateway";

/// Each edge of a run with a gateway, from and to. The app has no edge to the service.
pub(super) const EDGES: [(&str, &str, &str); 7] = [
    (APP_TO_GATEWAY, APP, GATE),
    (GATEWAY_TO_APP, GATE, APP),
    (GATEWAY_TO_KEYS, GATE, KEYS),
    (GATEWAY_TO_PAYMENTS, GATE, SERVICE),
    (PAYMENTS_TO_GATEWAY, SERVICE, GATE),
    (PAYMENTS_TO_LEDGER, SERVICE, LEDGER),
    (LEDGER_TO_PAYMENTS, LEDGER, SERVICE),
];

/// The idempotency key of the payment, and the reference of its posting.
const KEY: &str = "k-41";
/// How many copies come after the reply.
pub const COPIES: u8 = 3;

/// When the app sends the second tap, and then the copies, in milliseconds.
const SECOND_AT: u64 = 60;
const COPIES_AT: u64 = 270;
const COPY_GAP: u64 = 20;
/// The cache loses the key, and then the last copy comes.
const LOST_AT: u64 = 380;
const LAST_AT: u64 = 410;

/// What the key cache has for the key.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Entry {
    /// The payment has no result yet.
    InProgress,
    /// The stored reply: paid or refused.
    Reply(bool),
}

/// What travels in a run with a gateway. The number is that of the request, from 1.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Step {
    /// The app's timer: send the request.
    Due(u8),
    /// The app's timer: the first request has no reply in its time limit.
    LimitDue,
    /// The key cache's timer: it restarts, and the key is lost.
    LoseDue,
    /// A payment arrives at the gateway.
    Request(u8),
    /// The key cache gets "set if absent".
    SetIfAbsent(u8),
    /// The gateway knows what was in the cache. Nothing: the key is new.
    Found(u8, Option<Entry>),
    /// The gateway stores the reply.
    Store(bool),
    /// A payment arrives at the service.
    Forward(u8),
    /// A debit arrives at the ledger.
    Debit(u8),
    /// The ledger's timer: the debit is done.
    DebitDone(u8),
    /// The ledger answers the service.
    Debited(u8, bool),
    /// The service answers the gateway.
    Result(u8, bool),
    /// The gateway answers the app: paid, or refused by the bank.
    Reply(bool),
    /// The gateway refuses a copy.
    Conflict,
    /// The gateway's timer: a stopped copy has its reply.
    Stopped,
}

/// What the gateway, the key cache and the ledger know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Gate {
    /// `true` if the ledger has a unique reference for each posting.
    unique: bool,
    entry: Option<Entry>,
    table: Table,
    cache: Status,
    /// The result that the ledger has for the key.
    result: Option<bool>,
    postings: Table,
    posted: u8,
    /// How many requests reached the service, and how many the gateway stopped.
    reached: u8,
    stopped: u8,
    service: Status,
    gateway: Status,
    first: Option<MsgId>,
}

impl Gate {
    pub(super) fn new(unique: bool) -> Result<Self, Error> {
        Ok(Self {
            unique,
            entry: None,
            table: Table::new(ActorId::new(KEYS)?, "keys")?,
            cache: Status::new(ActorId::new(KEYS)?, "running")?,
            result: None,
            postings: Table::new(ActorId::new(LEDGER)?, "postings")?,
            posted: 0,
            reached: 0,
            stopped: 0,
            service: Status::new(ActorId::new(SERVICE)?, "idle")?,
            gateway: Status::new(ActorId::new(GATE)?, "idle")?,
            first: None,
        })
    }

    /// How many times the ledger posted the payment.
    #[must_use]
    pub const fn posted(&self) -> u8 {
        self.posted
    }

    /// How many requests reached the payments service.
    #[must_use]
    pub const fn reached(&self) -> u8 {
        self.reached
    }

    /// How many requests the gateway stopped.
    #[must_use]
    pub const fn stopped(&self) -> u8 {
        self.stopped
    }
}

/// "The ledger posts the payment 1 time or fewer".
pub(super) struct PostedOnce {
    pub(super) id: Slug,
    pub(super) unit: Slug,
}

impl Invariant<State> for PostedOnce {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let posted = state.gate.as_ref().map_or(0, Gate::posted);
        Outcome::at_most(i128::from(posted), 1, self.unit.clone())
    }
}

fn wait(ctx: &mut Ctx<Msg>, actor: &str, after: Duration, step: Step) -> Result<(), Error> {
    ctx.set_timer(ActorId::new(actor)?, after, Msg::Gate(step))
        .map(|_| ())
}

/// The timers of the run.
pub(super) fn start(state: &State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
    for (n, at) in [(1, 0), (2, SECOND_AT), (COPIES + 3, LAST_AT)] {
        wait(ctx, APP, Duration::from_millis(at)?, Step::Due(n))?;
    }
    for copy in 0..COPIES {
        let at = COPIES_AT.saturating_add(COPY_GAP.saturating_mul(u64::from(copy)));
        wait(
            ctx,
            APP,
            Duration::from_millis(at)?,
            Step::Due(copy.saturating_add(3)),
        )?;
    }
    wait(ctx, KEYS, Duration::from_millis(LOST_AT)?, Step::LoseDue)?;
    wait(ctx, APP, state.answer_limit, Step::LimitDue)
}

/// Sends `op` for the request `n`. Each message has the key.
fn send(
    state: &State,
    ctx: &mut Ctx<Msg>,
    (edge, op): (&str, &str),
    n: u8,
    amount: Option<Money>,
    step: Step,
    note: Annotations,
) -> Result<MsgId, Error> {
    let mut message = Message::new(EdgeId::new(edge)?, Slug::new(op)?, Msg::Gate(step))
        .latency(state.latency)
        .reference(Text::new(&format!("pay-{n}"))?)
        .key(Text::new(KEY)?)
        .on_send(note);
    if let Some(amount) = amount {
        message = message.amount(amount);
    }
    ctx.send(message)
}

fn text(word: &str) -> Result<Value, Error> {
    Ok(Value::Text(Text::new(word)?))
}

pub(super) fn handle(
    state: &mut State,
    gate: &mut Gate,
    step: Step,
    ctx: &mut Ctx<Msg>,
) -> Result<(), Error> {
    let amount = Some(state.amount);
    let plain = Annotations::NONE;
    match step {
        Step::Due(n) => {
            let note = match n {
                1 => ctx.marker("key-sent")?,
                2 => ctx.marker("copy-sent")?,
                3 => ctx.marker("copies-sent")?,
                _ => plain,
            };
            let route = (APP_TO_GATEWAY, "pay");
            let id = send(state, ctx, route, n, amount, Step::Request(n), note)?;
            if n == 1 {
                gate.first = Some(id);
                state.app.set(ctx, "waiting", Annotations::NONE)?;
            }
            Ok(())
        }
        Step::LimitDue => {
            if state.app.is("waiting") {
                if let Some(id) = &gate.first {
                    ctx.timeout(&ActorId::new(APP)?, id, state.answer_limit, plain.clone())?;
                }
                state.app.set(ctx, "unknown", plain)?;
            }
            Ok(())
        }
        Step::LoseDue => lose(gate, ctx),
        Step::Request(n) => {
            let route = (GATEWAY_TO_KEYS, "set-if-absent");
            send(state, ctx, route, n, None, Step::SetIfAbsent(n), plain).map(|_| ())
        }
        // The check and the write are one step of the cache.
        Step::SetIfAbsent(n) => {
            let found = gate.entry;
            if found.is_none() {
                gate.entry = Some(Entry::InProgress);
                show(gate, ctx, ("in progress", "none"), plain)?;
            }
            wait(ctx, GATE, state.latency, Step::Found(n, found))
        }
        Step::Found(n, None) => {
            let route = (GATEWAY_TO_PAYMENTS, "pay");
            send(state, ctx, route, n, amount, Step::Forward(n), plain).map(|_| ())
        }
        Step::Found(n, Some(entry)) => {
            match entry {
                Entry::InProgress => {
                    let route = (GATEWAY_TO_APP, "conflict");
                    send(state, ctx, route, n, None, Step::Conflict, plain)?;
                }
                Entry::Reply(paid) => reply(state, ctx, n, paid)?,
            }
            wait(ctx, GATE, state.latency, Step::Stopped)
        }
        Step::Stopped => {
            gate.stopped = gate.stopped.saturating_add(1);
            let word = format!("stopped-{}", gate.stopped);
            gate.gateway.set(ctx, &word, plain).map(|_| ())
        }
        Step::Store(paid) => {
            gate.entry = Some(Entry::Reply(paid));
            let row = if paid {
                ("paid", "200 paid")
            } else {
                ("refused", "200 refused")
            };
            let note = ctx.marker("reply-stored")?;
            show(gate, ctx, row, note)
        }
        Step::Forward(n) => {
            gate.reached = gate.reached.saturating_add(1);
            let word = format!("requests-{}", gate.reached);
            gate.service.set(ctx, &word, Annotations::NONE)?;
            let route = (PAYMENTS_TO_LEDGER, "debit");
            send(state, ctx, route, n, amount, Step::Debit(n), plain).map(|_| ())
        }
        Step::Debit(n) => wait(ctx, LEDGER, state.ledger_work, Step::DebitDone(n)),
        Step::DebitDone(n) => debit(state, gate, ctx, n),
        Step::Debited(n, paid) => {
            let route = (PAYMENTS_TO_GATEWAY, word(paid));
            send(state, ctx, route, n, amount, Step::Result(n, paid), plain).map(|_| ())
        }
        Step::Result(n, paid) => {
            let route = (GATEWAY_TO_KEYS, "set");
            send(state, ctx, route, n, None, Step::Store(paid), plain)?;
            reply(state, ctx, n, paid)
        }
        Step::Reply(paid) => {
            if state.app.is("waiting") {
                let word = if paid { "done" } else { "failed" };
                state.app.set(ctx, word, Annotations::NONE)?;
            }
            Ok(())
        }
        Step::Conflict => Ok(()),
    }
}

const fn word(paid: bool) -> &'static str {
    if paid { "paid" } else { "no" }
}

fn reply(state: &State, ctx: &mut Ctx<Msg>, n: u8, paid: bool) -> Result<(), Error> {
    let route = (GATEWAY_TO_APP, word(paid));
    let amount = Some(state.amount);
    send(
        state,
        ctx,
        route,
        n,
        amount,
        Step::Reply(paid),
        Annotations::NONE,
    )
    .map(|_| ())
}

/// The key cache restarts, and the key is lost.
fn lose(gate: &mut Gate, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
    gate.entry = None;
    // The restart and the lost key show at the same time.
    let together = Annotations::concurrent(Slug::new("restart")?);
    let note = Annotations {
        marker: ctx.marker("key-lost")?.marker,
        ..together.clone()
    };
    show(gate, ctx, ("lost", "none"), note)?;
    gate.cache.set(ctx, "restarted", together).map(|_| ())
}

/// Shows the row of the key: its status and its stored reply.
fn show(
    gate: &mut Gate,
    ctx: &mut Ctx<Msg>,
    (status, reply): (&str, &str),
    note: Annotations,
) -> Result<(), Error> {
    let row = [(STATUS, text(status)?), ("reply", text(reply)?)];
    if gate.table.get(KEY).is_some() {
        gate.table.update(ctx, KEY, &row, note).map(|_| ())
    } else {
        insert_row(&mut gate.table, ctx, KEY, &row, note)
    }
}

/// The ledger decides: it has the reference already, or it posts, or the balance is too low.
fn debit(state: &mut State, gate: &mut Gate, ctx: &mut Ctx<Msg>, n: u8) -> Result<(), Error> {
    let (op, paid, note) = match gate.result {
        Some(paid) if gate.unique => ("exists", paid, ctx.marker("second-refused")?),
        _ => {
            let paid = !state.balance.checked_sub(state.amount)?.is_negative();
            gate.result = Some(paid);
            if paid {
                gate.posted = gate.posted.saturating_add(1);
                BalanceCaching::post(state, ctx, state.amount, "key-posted")?;
                let reference = match gate.posted {
                    1 => String::from(KEY),
                    again => format!("{KEY}-{again}"),
                };
                let row = [
                    (STATUS, text("posted")?),
                    (AMOUNT, Value::Money(state.amount.to_wire())),
                ];
                // The table shows the first rows only.
                if gate.postings.len() < 3 {
                    insert_row(&mut gate.postings, ctx, &reference, &row, Annotations::NONE)?;
                }
            }
            (if paid { "ok" } else { "no" }, paid, Annotations::NONE)
        }
    };
    let route = (LEDGER_TO_PAYMENTS, op);
    let amount = Some(state.amount);
    send(state, ctx, route, n, amount, Step::Debited(n, paid), note).map(|_| ())
}
