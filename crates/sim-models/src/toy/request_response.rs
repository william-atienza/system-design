//! The toy reference model: a client pays a service once, and the service charges it.
//!
//! This is the model every later model copies. It is small on purpose, and it shows each
//! part of the [`Model`] trait once: parameters with defaults and bounds, actors and edges,
//! supported faults, one invariant, markers, a store table, a journal, timers and retries,
//! and a naive and a fixed variant of the same design.
//!
//! # The design
//!
//! The client sends `pay` (reference `tr-1`, idempotency key `k-1`, the amount) to the
//! service and waits. The service charges the payment, posting one journal entry on the
//! store (debit `customer`, credit `merchant`), and replies `paid`. If no reply arrives
//! within `timeout`, the client records a `timeout` and sends `pay` again, with the same
//! reference and key, up to `retries` more times. Then it gives up.
//!
//! - **`naive`:** the service charges every `pay` it receives. A duplicated request, or a
//!   retry after a lost or slow reply, charges the customer twice.
//! - **`fixed`:** the service keeps an `idempotency-keys` table on the store. The first `pay`
//!   with a key inserts a row (`processing`), charges, and marks the row `captured`. A later
//!   `pay` with the same key is answered from the table without charging again.
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `client` | `client` | Pays, waits, retries |
//! | `service` | `service` | Charges and replies |
//! | `store` | `store` | Holds the journal and, in `fixed`, the `idempotency-keys` table |
//!
//! Edges: `client-to-service` carries `pay`, `service-to-client` carries `paid`. The store
//! is written in place by the service, so it has no edges.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `variant` | choice | `fixed` | `naive`, `fixed` |
//! | `amount` | money | 120.00 EUR | 1 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `latency` | quantity, `milliseconds` | 40 | 1 to 60,000 |
//! | `timeout` | quantity, `milliseconds` | 200 | 1 to 600,000 |
//! | `retries` | quantity, `attempts` | 1 | 0 to 3 |
//!
//! # Faults
//!
//! `drop`, `delay` and `duplicate`, on either edge. The ones that teach:
//!
//! - `duplicate` on `client-to-service`: `naive` charges twice; `fixed` holds.
//! - `drop` on `service-to-client`: the reply is lost, the client retries; `naive` charges
//!   twice; `fixed` answers the retry from the table.
//! - `delay` on `client-to-service` by more than `timeout`: the client retries while the
//!   first request is still travelling; `naive` charges twice; `fixed` holds.
//! - `drop` on `client-to-service` with `count` above `retries`: nothing is charged and the
//!   client gives up. The invariant holds: a payment never charged is not charged twice.
//!
//! # Invariant
//!
//! `charged-once` ([`ChargedExactlyOnce`], in the amount's currency): the customer is never
//! charged more than once for `tr-1`. A double charge of 120.00 EUR shows measured 24000,
//! expected 12000 and a discrepancy of 12000 minor units.
//!
//! # Markers
//!
//! Each names the first time something happens.
//!
//! | Marker | On |
//! | --- | --- |
//! | `start` | the client's first `pay` |
//! | `charged` | the first journal line |
//! | `replayed` | the first `paid` the service answers from the table (`fixed`) |
//! | `timeout` | the client's first `timeout` |
//! | `retry` | the client's first retried `pay` |
//! | `done` | the client's `state` change to `done` |
//! | `gave-up` | the client's `state` change to `failed` |

use alloc::boxed::Box;
use alloc::vec;
use alloc::vec::Vec;

use sim_core::engine::TimerId;
use sim_core::invariant::{ChargedExactlyOnce, Payment, Payments};
use sim_core::model::{
    Ctx, Journal, Leg, Message, Model, ParamKind, ParamSpec, Params, Status, Table, actor, edge,
};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Value};
use sim_core::{ActorId, Duration, EdgeId, Error, FaultKind, Invariant, Money, MsgId, Next};
use sim_core::{Slug, Text};

/// The model's id.
pub const ID: &str = "request-response";

const CLIENT: &str = "client";
const SERVICE: &str = "service";
const STORE: &str = "store";
const CLIENT_TO_SERVICE: &str = "client-to-service";
const SERVICE_TO_CLIENT: &str = "service-to-client";

const TRANSFER: &str = "tr-1";
const KEY: &str = "k-1";
const KEYS_TABLE: &str = "idempotency-keys";

/// `naive` or `fixed`.
pub const VARIANT: &str = "variant";
/// The amount to pay.
pub const AMOUNT: &str = "amount";
/// One-way latency of each message.
pub const LATENCY: &str = "latency";
/// How long the client waits for a reply.
pub const TIMEOUT: &str = "timeout";
/// How many times the client retries after a timeout.
pub const RETRIES: &str = "retries";

const PARAMS: &[ParamSpec] = &[
    ParamSpec {
        name: VARIANT,
        kind: ParamKind::Choice {
            options: &["naive", "fixed"],
            default: "fixed",
        },
    },
    ParamSpec {
        name: AMOUNT,
        kind: ParamKind::Money {
            currencies: &["EUR", "PHP", "JPY", "KWD"],
            min: 1,
            max: 1_000_000_000_000,
            default: 12_000,
        },
    },
    ParamSpec {
        name: LATENCY,
        kind: ParamKind::Quantity {
            unit: "milliseconds",
            min: 1,
            max: 60_000,
            default: 40,
        },
    },
    ParamSpec {
        name: TIMEOUT,
        kind: ParamKind::Quantity {
            unit: "milliseconds",
            min: 1,
            max: 600_000,
            default: 200,
        },
    },
    ParamSpec {
        name: RETRIES,
        kind: ParamKind::Quantity {
            unit: "attempts",
            min: 0,
            max: 3,
            default: 1,
        },
    },
];

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "start", "charged", "replayed", "timeout", "retry", "done", "gave-up",
];

const FAULTS: &[FaultKind] = &[FaultKind::Drop, FaultKind::Delay, FaultKind::Duplicate];

/// The toy request-and-response model.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct RequestResponse;

/// Which design the service follows.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Variant {
    /// Charges every request it receives.
    Naive,
    /// Charges once per idempotency key.
    Fixed,
}

/// What travels on messages and timers.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Msg {
    /// The client asks to pay.
    Pay {
        /// The transfer's business reference.
        reference: Text,
        /// The idempotency key, the same on every attempt.
        key: Text,
        /// The amount.
        amount: Money,
    },
    /// The service says the payment is done.
    Paid,
    /// The client's reply timer for one attempt.
    Timeout {
        /// The attempt it guards, from 1.
        attempt: u16,
    },
}

/// Everything the three actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    variant: Variant,
    amount: Money,
    latency: Duration,
    timeout: Duration,
    retries: u16,
    // Client.
    client: Status,
    attempt: u16,
    last_request: Option<MsgId>,
    timer: Option<TimerId>,
    // Store.
    keys: Table,
    journal: Journal,
    // Facts for the invariant.
    requested: Vec<Payment>,
    charged: Vec<Payment>,
}

impl State {
    /// The variant this run used.
    #[must_use]
    pub const fn variant(&self) -> Variant {
        self.variant
    }

    /// The client's state word: `idle`, `waiting`, `done` or `failed`.
    #[must_use]
    pub fn client_state(&self) -> &str {
        self.client.get()
    }

    /// How many `pay` attempts the client made.
    #[must_use]
    pub const fn attempts(&self) -> u16 {
        self.attempt
    }

    /// The store's `idempotency-keys` table (empty in `naive`).
    #[must_use]
    pub const fn keys(&self) -> &Table {
        &self.keys
    }

    /// The store's journal.
    #[must_use]
    pub const fn journal(&self) -> &Journal {
        &self.journal
    }
}

impl Payments for State {
    fn requested(&self) -> &[Payment] {
        &self.requested
    }

    fn charged(&self) -> &[Payment] {
        &self.charged
    }
}

fn id(s: &str) -> Result<ActorId, Error> {
    ActorId::new(s)
}

fn slug(s: &str) -> Result<Slug, Error> {
    Slug::new(s)
}

impl RequestResponse {
    /// The client sends attempt `attempt` of `pay` and arms its reply timer.
    fn send_pay(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        annotations: Annotations,
    ) -> Result<(), Error> {
        let attempt = state.attempt.checked_add(1).ok_or(Error::CounterOverflow)?;
        let reference = Text::new(TRANSFER)?;
        let key = Text::new(KEY)?;
        let data = Msg::Pay {
            reference: reference.clone(),
            key: key.clone(),
            amount: state.amount,
        };
        let msg = ctx.send(
            Message::new(EdgeId::new(CLIENT_TO_SERVICE)?, slug("pay")?, data)
                .latency(state.latency)
                .reference(reference)
                .key(key)
                .amount(state.amount)
                .attempt(attempt)
                .on_send(annotations),
        )?;
        state.attempt = attempt;
        state.last_request = Some(msg);
        state.timer = Some(ctx.set_timer(id(CLIENT)?, state.timeout, Msg::Timeout { attempt })?);
        Ok(())
    }

    /// The service charges: one journal entry on the store, and the fact the invariant
    /// counts.
    fn charge(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        reference: &Text,
        amount: Money,
    ) -> Result<(), Error> {
        let legs = [
            Leg::debit("customer", amount)?,
            Leg::credit("merchant", amount)?,
        ];
        let first = ctx.marker("charged")?;
        state.journal.post(ctx, reference.as_str(), &legs, first)?;
        state.charged.push(Payment {
            transfer: reference.clone(),
            amount,
        });
        Ok(())
    }

    /// The service answers `paid`.
    fn reply(
        state: &State,
        ctx: &mut Ctx<Msg>,
        reference: Text,
        annotations: Annotations,
    ) -> Result<(), Error> {
        ctx.send(
            Message::new(EdgeId::new(SERVICE_TO_CLIENT)?, slug("paid")?, Msg::Paid)
                .latency(state.latency)
                .reference(reference)
                .amount(state.amount)
                .on_send(annotations),
        )?;
        Ok(())
    }

    /// The service handles one `pay`.
    fn on_pay(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        reference: Text,
        key: &Text,
        amount: Money,
    ) -> Result<(), Error> {
        match state.variant {
            Variant::Naive => {
                // No memory of earlier requests: every delivery is a new charge.
                Self::charge(state, ctx, &reference, amount)?;
                Self::reply(state, ctx, reference, Annotations::NONE)
            }
            Variant::Fixed => {
                if state.keys.get(key.as_str()).is_some() {
                    // Seen this key: answer from the table, charge nothing.
                    let replayed = ctx.marker("replayed")?;
                    return Self::reply(state, ctx, reference, replayed);
                }
                let mut row = Fields::new();
                row.insert(slug("status")?, Value::Text(Text::new("processing")?))?;
                row.insert(slug("amount")?, Value::Money(amount.to_wire()))?;
                state
                    .keys
                    .insert(ctx, key.as_str(), row, Annotations::NONE)?;
                Self::charge(state, ctx, &reference, amount)?;
                state.keys.update(
                    ctx,
                    key.as_str(),
                    &[("status", Value::Text(Text::new("captured")?))],
                    Annotations::NONE,
                )?;
                Self::reply(state, ctx, reference, Annotations::NONE)
            }
        }
    }

    /// The client handles `paid`. A late or duplicated reply changes nothing.
    fn on_paid(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        if !state.client.is("waiting") {
            return Ok(());
        }
        if let Some(timer) = state.timer.take() {
            ctx.cancel_timer(timer)?;
        }
        let done = ctx.marker("done")?;
        state.client.set(ctx, "done", done)?;
        Ok(())
    }

    /// The client's reply timer fired: retry, or give up.
    fn on_timeout(state: &mut State, ctx: &mut Ctx<Msg>, attempt: u16) -> Result<(), Error> {
        if !state.client.is("waiting") || attempt != state.attempt {
            return Ok(());
        }
        state.timer = None;
        let Some(msg) = state.last_request.clone() else {
            return Ok(());
        };
        let timed_out = ctx.marker("timeout")?;
        ctx.timeout(&id(CLIENT)?, &msg, state.timeout, timed_out)?;
        if attempt <= state.retries {
            let retry = ctx.marker("retry")?;
            Self::send_pay(state, ctx, retry)
        } else {
            let gave_up = ctx.marker("gave-up")?;
            state.client.set(ctx, "failed", gave_up)?;
            Ok(())
        }
    }
}

impl Model for RequestResponse {
    type State = State;
    type Msg = Msg;

    fn id(&self) -> &str {
        ID
    }

    fn params(&self) -> &[ParamSpec] {
        PARAMS
    }

    fn markers(&self) -> &[&str] {
        MARKERS
    }

    fn supported_faults(&self) -> &[FaultKind] {
        FAULTS
    }

    fn actors(&self, _: &Params) -> Result<Vec<Actor>, Error> {
        Ok(vec![
            actor(CLIENT, "client")?,
            actor(SERVICE, "service")?,
            actor(STORE, "store")?,
        ])
    }

    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        Ok(vec![
            edge(CLIENT_TO_SERVICE, CLIENT, SERVICE)?,
            edge(SERVICE_TO_CLIENT, SERVICE, CLIENT)?,
        ])
    }

    fn invariants(&self, params: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        let currency = params.money(AMOUNT)?.currency();
        Ok(vec![Box::new(ChargedExactlyOnce::new(currency)?)])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let variant = match params.choice(VARIANT)? {
            "naive" => Variant::Naive,
            _ => Variant::Fixed,
        };
        let amount = params.money(AMOUNT)?;
        let mut state = State {
            variant,
            amount,
            latency: params.duration(LATENCY)?,
            timeout: params.duration(TIMEOUT)?,
            retries: u16::try_from(params.quantity(RETRIES)?)
                .map_err(|_| Error::UndeclaredParam)?,
            client: Status::new(id(CLIENT)?, "idle")?,
            attempt: 0,
            last_request: None,
            timer: None,
            keys: Table::new(id(STORE)?, KEYS_TABLE)?,
            journal: Journal::new(id(STORE)?),
            requested: vec![Payment {
                transfer: Text::new(TRANSFER)?,
                amount,
            }],
            charged: Vec::new(),
        };
        state.client.set(ctx, "waiting", Annotations::NONE)?;
        let start = ctx.marker("start")?;
        Self::send_pay(&mut state, ctx, start)?;
        Ok(state)
    }

    fn handle(&self, state: &mut State, next: Next<Msg>, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        match next {
            Next::Delivered(d) => match d.data {
                Msg::Pay {
                    reference,
                    key,
                    amount,
                } => Self::on_pay(state, ctx, reference, &key, amount),
                Msg::Paid => Self::on_paid(state, ctx),
                Msg::Timeout { .. } => Ok(()),
            },
            Next::Woke(w) => match w.data {
                Msg::Timeout { attempt } => Self::on_timeout(state, ctx, attempt),
                Msg::Pay { .. } | Msg::Paid => Ok(()),
            },
            // The model supports neither `inject-message` nor `concurrent-pair`, so nothing
            // is ever forged and no step comes due.
            _ => Ok(()),
        }
    }
}
