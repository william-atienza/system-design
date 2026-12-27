//! Strong and eventual consistency for a balance (P1-36, lesson C2): a customer pays, reads an old
//! balance from a late replica, and pays again (MF-30).
//!
//! # The model
//!
//! The customer pays the rent of `amount` one time from the wallet `wallet-a`. After the answer
//! `paid`, the customer looks at the balance. The primary database has the correct balance. The
//! replica gets a copy of each change, and it can be late.
//!
//! If the balance does not show the payment, the customer thinks that the payment failed. The
//! customer pays again, one time, with a new reference. The server cannot see that this is the
//! same rent, so an idempotency key does not help (lesson B1).
//!
//! The `variant` parameter picks the database that answers a look:
//!
//! - **`eventual`** (naive): the replica answers with the balance that it has.
//! - **`own-writes`** (the fix, default): the app sends the version of its last payment with each
//!   look. The replica answers only if it has this version. If not, it answers `late`, and the
//!   payments service asks the primary. The customer always sees their own payment.
//! - **`strong`** (the other fix): the primary answers each look. The balance is always correct,
//!   but there is no balance when the primary does not answer.
//!
//! In `eventual` and `own-writes`, the payments service also asks the primary if the replica gives
//! no answer in `replica-limit`.
//!
//! The model has no failover. While the primary is down, `strong` gives no balance. `own-writes`
//! gives no balance if the replica is late too.
//!
//! # The copies
//!
//! The primary sends a `copy` after each commit. A copy has the full balance and its version. The
//! replica never goes back to an earlier version. With no `ack`, the primary sends its last version
//! again after `retry-after`, at most [`MAX_SENDS`] times. The wait doubles each time.
//!
//! A `replica-lag` fault makes the replica late: a change shows on the replica `by` milliseconds
//! after its commit. The copy arrives on time, and the replica answers `ack` when it arrives.
//!
//! **Late is not wrong.** A late replica gets the correct balance if the business waits. The second
//! payment of the rent stays in the books: no wait repairs it.
//!
//! All the looks of a run go to one replica. Thus the balance does not go back in time between two
//! looks. With two replicas, it can.
//!
//! # Actors and edges
//!
//! The actors and the edges are those of the replication model (lesson C1):
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `app` | `client` | The customer app |
//! | `payments` | `service` | The payments service |
//! | `primary` | `store` | The primary database; table `wallets` |
//! | `replica` | `store` | The replica; table `wallets` |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `app-to-payments` | `app` | `payments` | `pay`, `read` |
//! | `payments-to-app` | `payments` | `app` | `paid`, `no`, `bal` |
//! | `payments-to-primary` | `payments` | `primary` | `post`, `get` |
//! | `primary-to-payments` | `primary` | `payments` | `ok`, `no`, `row` |
//! | `primary-to-replica` | `primary` | `replica` | `copy` |
//! | `replica-to-primary` | `replica` | `primary` | `ack` |
//! | `payments-to-replica` | `payments` | `replica` | `get` |
//! | `replica-to-payments` | `replica` | `payments` | `row`, `late` |
//!
//! Payment `n` has the reference `pay-n`, and look `n` has `look-n`. `pay`, `post`, `ok`, `no` and
//! `paid` carry the amount of the payment. `copy`, `row` and `bal` carry a balance. A repeated
//! `pay` or `copy` has an `attempt` above 1. A repeated `post` changes nothing.
//!
//! # State words and tables
//!
//! - `app`: `idle`, `waiting`, then `done` after the last look. It is `failed` if the balance is too
//!   low for the first payment, and `unknown` if an answer does not come in `answer-limit`.
//! - `wallets` rows: key `wallet-a`; `balance` and `seq`. `seq` is the version of the balance: 1 at
//!   the start, then one more for each payment.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `variant` | choice | `own-writes` | `eventual`, `own-writes`, `strong` |
//! | `opening` | money | 500.00 EUR | 1 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `amount` | money | 120.00 EUR | 1 to 10^12 minor units; the currency of `opening` |
//! | `latency` | quantity, `milliseconds` | 20 | 1 to 60,000; every edge |
//! | `look-after` | quantity, `milliseconds` | 100 | 1 to 60,000; from the answer to the look |
//! | `pay-again-after` | quantity, `milliseconds` | 200 | 1 to 60,000; from an old balance to the second payment |
//! | `retry-after` | quantity, `milliseconds` | 400 | 1 to 60,000; `pay` and `copy` |
//! | `replica-limit` | quantity, `milliseconds` | 300 | 1 to 60,000 |
//! | `answer-limit` | quantity, `milliseconds` | 1,500 | 1 to 60,000 |
//!
//! # Faults
//!
//! `replica-lag`, `dependency-down`, `partition`, `drop`, `delay` and `duplicate`. A `replica-lag`
//! fault takes effect on `replica` only.
//!
//! The faults that teach:
//!
//! | Fault | `eventual` | `own-writes` | `strong` |
//! | --- | --- | --- | --- |
//! | `replica-lag` on `replica`, `by` 500 ms | old balance, second payment | the primary answers | the primary answers |
//! | `dependency-down` on `primary`, `at` 100 ms | the replica answers | the replica answers | no balance |
//!
//! # Invariants
//!
//! - `rent-paid-once` ("The customer pays the rent one time"): `measured` is the money that left
//!   the wallet on the primary. `expected` is one `amount`, or 0 before the first payment.
//! - `own-payment-seen` ("The balance shows the customer's own payment"): `measured` is the last
//!   balance on the screen. If it is older than the customer's last payment, `expected` is the
//!   balance after that payment. If not, `expected` is equal to `measured`.
//! - `answer-on-time` ("Each request has an answer on time"): `measured` is the number of payments
//!   and looks with no answer in `answer-limit`; `expected` is 0.
//!
//! # Markers
//!
//! | Marker | On |
//! | --- | --- |
//! | `opened` | the first row on the replica, with the opening balance |
//! | `start` | the app's first `pay` |
//! | `posted` | the first payment on the primary |
//! | `paid` | the first `paid` that the payments service sends |
//! | `copied` | the first payment that shows on the replica |
//! | `looked` | the app's first `read` |
//! | `replica-late` | the first `late` from the replica |
//! | `primary-asked` | the first `get` to the primary after the replica gave no balance |
//! | `first-balance` | the `bal` of the first look, with the balance that the app gets |
//! | `second-balance` | the `bal` of the second look, with the balance that the app gets |
//! | `old-balance` | a scene `marker` when the app shows a balance without the customer's payment |
//! | `new-balance` | a scene `marker` when the app shows a balance with the customer's payment |
//! | `paid-again` | the app's `pay` for the second payment |
//! | `paid-twice` | the second payment on the primary |
//! | `answer-late` | the app's first change to `unknown` |
//! | `refused` | the app's change to `failed` |
//! | `done` | the app's change to `done` |

use alloc::boxed::Box;
use alloc::collections::{BTreeMap, BTreeSet};
use alloc::format;
use alloc::vec;
use alloc::vec::Vec;

use sim_core::model::{
    Ctx, Message, Model, ParamKind, ParamSpec, Params, Status, Table, actor, edge,
};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Value};
use sim_core::{
    ActorId, Duration, EdgeId, Error, FaultKind, Invariant, Money, Next, Outcome, Slug, Text, Time,
};

pub use crate::replication::{ANSWER_LIMIT, ANSWER_ON_TIME, LATENCY, MAX_SENDS, RETRY_AFTER};
use crate::replication::{
    APP, APP_TO_PAYMENTS, EDGES, PAYMENTS_TO_APP, PAYMENTS_TO_PRIMARY, PAYMENTS_TO_REPLICA,
    PRIMARY, PRIMARY_TO_PAYMENTS, PRIMARY_TO_REPLICA, REPLICA, REPLICA_TO_PAYMENTS,
    REPLICA_TO_PRIMARY, SERVICE, longer, milliseconds, word,
};

/// The model's id.
pub const ID: &str = "balance-consistency";

/// `eventual`, `own-writes` or `strong`.
pub const VARIANT: &str = "variant";
/// The balance of the wallet at the start.
pub const OPENING: &str = "opening";
/// The rent.
pub const AMOUNT: &str = "amount";
/// Time from the answer `paid` to the look at the balance.
pub const LOOK_AFTER: &str = "look-after";
/// Time from an old balance on the screen to the second payment.
pub const PAY_AGAIN_AFTER: &str = "pay-again-after";
/// The longest time that the payments service waits for the replica.
pub const REPLICA_LIMIT: &str = "replica-limit";

/// The id of the "The customer pays the rent one time" invariant.
pub const RENT_PAID_ONCE: &str = "rent-paid-once";
/// The id of the "The balance shows the customer's own payment" invariant.
pub const OWN_PAYMENT_SEEN: &str = "own-payment-seen";

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "opened",
    "start",
    "posted",
    "paid",
    "copied",
    "looked",
    "replica-late",
    "primary-asked",
    "first-balance",
    "second-balance",
    "old-balance",
    "new-balance",
    "paid-again",
    "paid-twice",
    "answer-late",
    "refused",
    "done",
];

const WALLET: &str = "wallet-a";
const BALANCE: &str = "balance";
const SEQ: &str = "seq";

const fn money(name: &'static str, default: i128) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Money {
            currencies: &["EUR", "PHP", "JPY", "KWD"],
            min: 1,
            max: 1_000_000_000_000,
            default,
        },
    }
}

const PARAMS: &[ParamSpec] = &[
    ParamSpec {
        name: VARIANT,
        kind: ParamKind::Choice {
            options: &["eventual", "own-writes", "strong"],
            default: "own-writes",
        },
    },
    money(OPENING, 50_000),
    money(AMOUNT, 12_000),
    milliseconds(LATENCY, 20),
    milliseconds(LOOK_AFTER, 100),
    milliseconds(PAY_AGAIN_AFTER, 200),
    milliseconds(RETRY_AFTER, 400),
    milliseconds(REPLICA_LIMIT, 300),
    milliseconds(ANSWER_LIMIT, 1_500),
];

const FAULTS: &[FaultKind] = &[
    FaultKind::ReplicaLag,
    FaultKind::DependencyDown,
    FaultKind::Partition,
    FaultKind::Drop,
    FaultKind::Delay,
    FaultKind::Duplicate,
];

/// The balance consistency model (lesson C2).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct BalanceConsistency;

/// Which database answers a look.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Variant {
    /// The replica, with the balance that it has (naive).
    Eventual,
    /// The replica if it has the customer's last payment, or the primary (the fix).
    OwnWrites,
    /// The primary (the other fix).
    Strong,
}

/// A request of the customer. Each number counts from 1.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Ask {
    /// A payment of the rent.
    Payment(u32),
    /// A look at the balance.
    Look(u32),
}

/// What travels on messages and timers. `version` counts the changes of the balance, from 1.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Msg {
    /// The app's timer: send the payment.
    PayDue {
        /// Which payment.
        payment: u32,
        /// Which send is next, from 1.
        attempt: u16,
        /// How long to wait after that send.
        wait: Duration,
    },
    /// The app's timer: `answer-limit` after a request.
    LimitDue {
        /// The request.
        ask: Ask,
    },
    /// The app asks for a payment.
    Pay {
        /// Which payment.
        payment: u32,
    },
    /// The payments service writes a payment to the primary.
    Post {
        /// Which payment.
        payment: u32,
    },
    /// The primary answers the payments service, and the service answers the app.
    Posted {
        /// Which payment.
        payment: u32,
        /// The version after the payment; `None` if the balance was too low.
        version: Option<u32>,
        /// `true` on the way to the app.
        to_app: bool,
    },
    /// The app's timer: time to look at the balance.
    LookDue {
        /// Which look.
        look: u32,
    },
    /// The app asks for the balance.
    Read {
        /// Which look.
        look: u32,
        /// The version after the customer's last payment.
        own: u32,
    },
    /// The payments service asks a database for the balance.
    Get {
        /// Which look.
        look: u32,
        /// The oldest version that is good enough.
        need: u32,
        /// `true` if the primary gets the request.
        primary: bool,
    },
    /// The payments service's timer: the replica gave no answer.
    ReplicaDue {
        /// Which look.
        look: u32,
    },
    /// The replica does not have the version yet.
    Late {
        /// Which look.
        look: u32,
    },
    /// The balance for a look.
    Balance {
        /// Which look.
        look: u32,
        /// The version.
        version: u32,
        /// `true` on the way to the app.
        to_app: bool,
    },
    /// The primary's timer: send the last version again.
    CopyDue {
        /// The version.
        version: u32,
        /// Which send is next, from 1.
        attempt: u16,
        /// How long to wait after that send.
        wait: Duration,
    },
    /// A version on its way to the replica.
    Copy {
        /// The version.
        version: u32,
    },
    /// The replica got the version.
    Copied {
        /// The version.
        version: u32,
    },
    /// The replica's timer: a late version shows now.
    ShowDue {
        /// The version.
        version: u32,
    },
}

/// One version of the balance on the primary.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Version {
    balance: Money,
    /// The payment that made it; 0 for the opening balance.
    payment: u32,
    at: Time,
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    variant: Variant,
    opening: Money,
    amount: Money,
    latency: Duration,
    look_after: Duration,
    pay_again_after: Duration,
    retry_after: Duration,
    replica_limit: Duration,
    answer_limit: Duration,
    app: Status,
    /// The requests of the customer that have an answer.
    answered: BTreeSet<Ask>,
    /// The requests that had no answer at the limit.
    late: BTreeSet<Ask>,
    /// The version after the customer's last payment, as the app knows it.
    own: u32,
    /// The last balance on the screen: its version, and the version it must have.
    screen: Option<(u32, u32)>,
    /// The looks that the payments service works on: `true` if it asked the primary.
    looks: BTreeMap<u32, bool>,
    /// Every version on the primary. The version is its place, from 1.
    versions: Vec<Version>,
    primary: Table,
    replica: Table,
    /// The versions that the replica got and does not show.
    received: BTreeSet<u32>,
    /// The version that the replica shows.
    shown: u32,
    /// The last version that the primary knows is on the replica.
    acked: u32,
}

impl State {
    /// The design this run used.
    #[must_use]
    pub const fn variant(&self) -> Variant {
        self.variant
    }

    /// The app's state word.
    #[must_use]
    pub fn app_state(&self) -> &str {
        self.app.get()
    }

    /// How many payments the primary has.
    #[must_use]
    pub fn payments(&self) -> usize {
        self.versions.len().saturating_sub(1)
    }

    /// The last version on the primary.
    #[must_use]
    pub fn version(&self) -> u32 {
        u32::try_from(self.versions.len()).unwrap_or(u32::MAX)
    }

    /// The version that the replica shows.
    #[must_use]
    pub const fn shown(&self) -> u32 {
        self.shown
    }

    /// The last balance on the screen and the balance it must show, if there is a balance.
    ///
    /// # Errors
    /// [`Error::UnknownRow`] if there is no such version, which is a model defect.
    pub fn screen(&self) -> Result<Option<(Money, Money)>, Error> {
        self.screen
            .map(|(seen, need)| Ok((self.balance(seen)?, self.balance(need)?)))
            .transpose()
    }

    fn get(&self, version: u32) -> Result<Version, Error> {
        version
            .checked_sub(1)
            .and_then(|v| usize::try_from(v).ok())
            .and_then(|v| self.versions.get(v))
            .copied()
            .ok_or(Error::UnknownRow)
    }

    fn balance(&self, version: u32) -> Result<Money, Error> {
        self.get(version).map(|v| v.balance)
    }

    /// The version that `payment` made, if the primary has the payment.
    fn made_by(&self, payment: u32) -> Option<u32> {
        let index = self.versions.iter().position(|v| v.payment == payment)?;
        u32::try_from(index).ok()?.checked_add(1)
    }
}

/// "The customer pays the rent one time".
struct RentPaidOnce {
    id: Slug,
}

impl Invariant<State> for RentPaidOnce {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let measured = state.opening.checked_sub(state.balance(state.version())?)?;
        let expected = if state.payments() == 0 {
            Money::zero(state.amount.currency())
        } else {
            state.amount
        };
        Outcome::new(measured, expected)
    }
}

/// "The balance shows the customer's own payment".
struct OwnPaymentSeen {
    id: Slug,
}

impl Invariant<State> for OwnPaymentSeen {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let (measured, expected) = state.screen()?.unwrap_or((state.opening, state.opening));
        Outcome::new(measured, expected)
    }
}

/// "Each request has an answer on time".
struct AnswerOnTime {
    id: Slug,
    unit: Slug,
}

impl Invariant<State> for AnswerOnTime {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let late = i128::try_from(state.late.len()).map_err(|_| Error::AmountOverflow)?;
        Outcome::quantity(late, 0, self.unit.clone())
    }
}

/// The fields of the wallet row.
fn wallet(balance: Money, version: u32) -> Result<[(&'static str, Value); 2], Error> {
    Ok([
        (BALANCE, Value::Money(balance.to_wire())),
        (SEQ, word(&format!("{version}"))?),
    ])
}

impl BalanceConsistency {
    /// The state before anything happens, from the parameters. The two databases have the
    /// opening balance.
    fn state(params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let opening = params.money(OPENING)?;
        let amount = params.money(AMOUNT)?;
        // Refuse two currencies before the run starts.
        opening.checked_sub(amount)?;
        let mut tables = Vec::new();
        for name in [PRIMARY, REPLICA] {
            let mut table = Table::new(ActorId::new(name)?, "wallets")?;
            let mut row = Fields::new();
            for (field, value) in wallet(opening, 1)? {
                row.insert(Slug::new(field)?, value)?;
            }
            let marker = if name == REPLICA {
                ctx.marker("opened")?
            } else {
                Annotations::NONE
            };
            table.insert(ctx, WALLET, row, marker)?;
            tables.push(table);
        }
        let (Some(replica), Some(primary)) = (tables.pop(), tables.pop()) else {
            return Err(Error::UnknownRow);
        };
        Ok(State {
            variant: match params.choice(VARIANT)? {
                "eventual" => Variant::Eventual,
                "strong" => Variant::Strong,
                _ => Variant::OwnWrites,
            },
            opening,
            amount,
            latency: params.duration(LATENCY)?,
            look_after: params.duration(LOOK_AFTER)?,
            pay_again_after: params.duration(PAY_AGAIN_AFTER)?,
            retry_after: params.duration(RETRY_AFTER)?,
            replica_limit: params.duration(REPLICA_LIMIT)?,
            answer_limit: params.duration(ANSWER_LIMIT)?,
            app: Status::new(ActorId::new(APP)?, "idle")?,
            answered: BTreeSet::new(),
            late: BTreeSet::new(),
            own: 1,
            screen: None,
            looks: BTreeMap::new(),
            versions: vec![Version {
                balance: opening,
                payment: 0,
                at: ctx.now(),
            }],
            primary,
            replica,
            received: BTreeSet::new(),
            shown: 1,
            acked: 1,
        })
    }

    /// A message with the reference of `ask`.
    fn message(
        state: &State,
        (op, edge): (&str, &str),
        ask: Ask,
        data: Msg,
    ) -> Result<Message<Msg>, Error> {
        let reference = match ask {
            Ask::Payment(n) => format!("pay-{n}"),
            Ask::Look(n) => format!("look-{n}"),
        };
        Ok(Message::new(EdgeId::new(edge)?, Slug::new(op)?, data)
            .latency(state.latency)
            .reference(Text::new(&reference)?))
    }

    // ---- The app ----

    /// The app sends a new request: it waits, up to the limit.
    fn app_asks(state: &mut State, ctx: &mut Ctx<Msg>, ask: Ask) -> Result<(), Error> {
        state.app.set(ctx, "waiting", Annotations::NONE)?;
        ctx.set_timer(
            ActorId::new(APP)?,
            state.answer_limit,
            Msg::LimitDue { ask },
        )
        .map(|_| ())
    }

    fn app_pay(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        attempt: u16,
        wait: Duration,
    ) -> Result<(), Error> {
        let ask = Ask::Payment(payment);
        if state.answered.contains(&ask) || state.late.contains(&ask) {
            return Ok(());
        }
        let marker = if attempt > 1 {
            Annotations::NONE
        } else {
            Self::app_asks(state, ctx, ask)?;
            ctx.marker(if payment == 1 { "start" } else { "paid-again" })?
        };
        let pay = Self::message(state, ("pay", APP_TO_PAYMENTS), ask, Msg::Pay { payment })?;
        ctx.send(pay.amount(state.amount).attempt(attempt).on_send(marker))?;
        if attempt < MAX_SENDS {
            let data = Msg::PayDue {
                payment,
                attempt: attempt.saturating_add(1),
                wait: longer(wait)?,
            };
            ctx.set_timer(ActorId::new(APP)?, wait, data)?;
        }
        Ok(())
    }

    fn app_limit(state: &mut State, ctx: &mut Ctx<Msg>, ask: Ask) -> Result<(), Error> {
        if state.answered.contains(&ask) {
            return Ok(());
        }
        state.late.insert(ask);
        let marker = ctx.marker("answer-late")?;
        state.app.set(ctx, "unknown", marker)?;
        Ok(())
    }

    /// The app gets the answer to a payment. The customer then looks at the balance.
    fn app_posted(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        version: Option<u32>,
    ) -> Result<(), Error> {
        if !state.answered.insert(Ask::Payment(payment)) {
            return Ok(());
        }
        let Some(version) = version else {
            if payment == 1 {
                let marker = ctx.marker("refused")?;
                state.app.set(ctx, "failed", marker)?;
                return Ok(());
            }
            return Self::app_done(state, ctx);
        };
        state.own = state.own.max(version);
        ctx.set_timer(
            ActorId::new(APP)?,
            state.look_after,
            Msg::LookDue { look: payment },
        )
        .map(|_| ())
    }

    fn app_done(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let marker = ctx.marker("done")?;
        state.app.set(ctx, "done", marker)?;
        Ok(())
    }

    fn app_look(state: &mut State, ctx: &mut Ctx<Msg>, look: u32) -> Result<(), Error> {
        let ask = Ask::Look(look);
        Self::app_asks(state, ctx, ask)?;
        let marker = ctx.marker("looked")?;
        let data = Msg::Read {
            look,
            own: state.own,
        };
        ctx.send(Self::message(state, ("read", APP_TO_PAYMENTS), ask, data)?.on_send(marker))
            .map(|_| ())
    }

    /// The app shows a balance. A customer who does not see the first payment pays again.
    fn app_balance(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        look: u32,
        version: u32,
    ) -> Result<(), Error> {
        if !state.answered.insert(Ask::Look(look)) {
            return Ok(());
        }
        state.screen = Some((version, version.max(state.own)));
        if version >= state.own {
            ctx.record_marker(None, "new-balance")?;
            return Self::app_done(state, ctx);
        }
        ctx.record_marker(None, "old-balance")?;
        if look > 1 {
            return Self::app_done(state, ctx);
        }
        let data = Msg::PayDue {
            payment: 2,
            attempt: 1,
            wait: state.retry_after,
        };
        ctx.set_timer(ActorId::new(APP)?, state.pay_again_after, data)
            .map(|_| ())
    }

    // ---- The payments service ----

    fn service_pay(state: &State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        let post = Self::message(
            state,
            ("post", PAYMENTS_TO_PRIMARY),
            Ask::Payment(payment),
            Msg::Post { payment },
        )?;
        ctx.send(post.amount(state.amount)).map(|_| ())
    }

    /// The service gives the app the answer of the primary.
    fn service_posted(
        state: &State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        version: Option<u32>,
    ) -> Result<(), Error> {
        let (op, marker) = if version.is_some() {
            ("paid", ctx.marker("paid")?)
        } else {
            ("no", Annotations::NONE)
        };
        let data = Msg::Posted {
            payment,
            version,
            to_app: true,
        };
        let answer = Self::message(state, (op, PAYMENTS_TO_APP), Ask::Payment(payment), data)?;
        ctx.send(answer.amount(state.amount).on_send(marker))
            .map(|_| ())
    }

    /// The service gets a look and picks the database.
    fn service_read(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        look: u32,
        own: u32,
    ) -> Result<(), Error> {
        if state.looks.contains_key(&look) {
            return Ok(());
        }
        let primary = state.variant == Variant::Strong;
        state.looks.insert(look, primary);
        if !primary {
            let limit = state.replica_limit;
            ctx.set_timer(ActorId::new(SERVICE)?, limit, Msg::ReplicaDue { look })?;
        }
        let need = if state.variant == Variant::OwnWrites {
            own
        } else {
            0
        };
        Self::get(state, ctx, (look, need), primary, Annotations::NONE)
    }

    fn get(
        state: &State,
        ctx: &mut Ctx<Msg>,
        (look, need): (u32, u32),
        primary: bool,
        marker: Annotations,
    ) -> Result<(), Error> {
        let edge = if primary {
            PAYMENTS_TO_PRIMARY
        } else {
            PAYMENTS_TO_REPLICA
        };
        let data = Msg::Get {
            look,
            need,
            primary,
        };
        ctx.send(Self::message(state, ("get", edge), Ask::Look(look), data)?.on_send(marker))
            .map(|_| ())
    }

    /// The replica gave no balance: the service asks the primary, one time.
    fn ask_primary(state: &mut State, ctx: &mut Ctx<Msg>, look: u32) -> Result<(), Error> {
        match state.looks.get_mut(&look) {
            Some(asked) if !*asked => *asked = true,
            _ => return Ok(()),
        }
        let marker = ctx.marker("primary-asked")?;
        Self::get(state, ctx, (look, 0), true, marker)
    }

    /// The service gives the app the first balance that it gets for a look.
    fn service_balance(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        look: u32,
        version: u32,
    ) -> Result<(), Error> {
        // The look is done: a later `late` or limit asks for nothing.
        state.looks.insert(look, true);
        let data = Msg::Balance {
            look,
            version,
            to_app: true,
        };
        let answer = Self::message(state, ("bal", PAYMENTS_TO_APP), Ask::Look(look), data)?;
        let marker = ctx.marker(if look == 1 {
            "first-balance"
        } else {
            "second-balance"
        })?;
        ctx.send(answer.amount(state.balance(version)?).on_send(marker))
            .map(|_| ())
    }

    // ---- The databases ----

    /// The primary gets a `post`: at most one commit for each payment.
    fn post(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        let version = match state.made_by(payment) {
            Some(version) => Some(version),
            None => Self::commit(state, ctx, payment)?,
        };
        let op = if version.is_some() { "ok" } else { "no" };
        let data = Msg::Posted {
            payment,
            version,
            to_app: false,
        };
        let ask = Ask::Payment(payment);
        let answer = Self::message(state, (op, PRIMARY_TO_PAYMENTS), ask, data)?;
        ctx.send(answer.amount(state.amount)).map(|_| ())
    }

    /// Takes the money from the wallet and sends the new version to the replica. `None` if the
    /// balance is too low.
    fn commit(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<Option<u32>, Error> {
        let balance = state.balance(state.version())?.checked_sub(state.amount)?;
        if balance.is_negative() {
            return Ok(None);
        }
        let marker = ctx.marker(if state.payments() == 0 {
            "posted"
        } else {
            "paid-twice"
        })?;
        state.versions.push(Version {
            balance,
            payment,
            at: ctx.now(),
        });
        let version = state.version();
        state
            .primary
            .update(ctx, WALLET, &wallet(balance, version)?, marker)?;
        Self::send_copy(state, ctx, version, 1, state.retry_after)?;
        Ok(Some(version))
    }

    fn send_copy(
        state: &State,
        ctx: &mut Ctx<Msg>,
        version: u32,
        attempt: u16,
        wait: Duration,
    ) -> Result<(), Error> {
        if state.acked >= version || state.version() > version {
            return Ok(());
        }
        let Version {
            balance, payment, ..
        } = state.get(version)?;
        let copy = Self::message(
            state,
            ("copy", PRIMARY_TO_REPLICA),
            Ask::Payment(payment),
            Msg::Copy { version },
        )?;
        ctx.send(copy.amount(balance).attempt(attempt))?;
        if attempt < MAX_SENDS {
            let data = Msg::CopyDue {
                version,
                attempt: attempt.saturating_add(1),
                wait: longer(wait)?,
            };
            ctx.set_timer(ActorId::new(PRIMARY)?, wait, data)?;
        }
        Ok(())
    }

    /// The replica gets a version. It shows it now, or later if it is late.
    fn copy(state: &mut State, ctx: &mut Ctx<Msg>, version: u32) -> Result<(), Error> {
        let Version { payment, at, .. } = state.get(version)?;
        let ack = Self::message(
            state,
            ("ack", REPLICA_TO_PRIMARY),
            Ask::Payment(payment),
            Msg::Copied { version },
        )?;
        ctx.send(ack)?;
        if version <= state.shown || !state.received.insert(version) {
            return Ok(());
        }
        let replica = ActorId::new(REPLICA)?;
        if let Some(lag) = ctx.replica_lag(&replica) {
            let due = at.checked_add(lag)?;
            if due > ctx.now() {
                let after = due.since(ctx.now())?;
                ctx.set_timer(replica, after, Msg::ShowDue { version })?;
            }
        }
        Self::catch_up(state, ctx)
    }

    /// The replica shows the last version that is old enough for its lag.
    fn catch_up(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let lag = ctx
            .replica_lag(&ActorId::new(REPLICA)?)
            .unwrap_or(Duration::ZERO);
        for version in state.received.clone().into_iter().rev() {
            if state.get(version)?.at.checked_add(lag)? <= ctx.now() {
                return Self::show(state, ctx, version);
            }
        }
        Ok(())
    }

    fn show(state: &mut State, ctx: &mut Ctx<Msg>, version: u32) -> Result<(), Error> {
        if version <= state.shown {
            return Ok(());
        }
        state.shown = version;
        state.received.retain(|&v| v > version);
        let marker = ctx.marker("copied")?;
        let row = wallet(state.balance(version)?, version)?;
        state.replica.update(ctx, WALLET, &row, marker)?;
        Ok(())
    }

    /// A database gets a `get`.
    fn answer_get(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        look: u32,
        need: u32,
        primary: bool,
    ) -> Result<(), Error> {
        let (version, edge) = if primary {
            (state.version(), PRIMARY_TO_PAYMENTS)
        } else {
            Self::catch_up(state, ctx)?;
            (state.shown, REPLICA_TO_PAYMENTS)
        };
        let ask = Ask::Look(look);
        if version < need {
            let marker = ctx.marker("replica-late")?;
            let late = Self::message(state, ("late", edge), ask, Msg::Late { look })?;
            return ctx.send(late.on_send(marker)).map(|_| ());
        }
        let data = Msg::Balance {
            look,
            version,
            to_app: false,
        };
        let row = Self::message(state, ("row", edge), ask, data)?;
        ctx.send(row.amount(state.balance(version)?)).map(|_| ())
    }
}

impl Model for BalanceConsistency {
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
            actor(APP, "client")?,
            actor(SERVICE, "service")?,
            actor(PRIMARY, "store")?,
            actor(REPLICA, "store")?,
        ])
    }

    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        EDGES
            .iter()
            .map(|(id, from, to)| edge(id, from, to))
            .collect()
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(RentPaidOnce {
                id: Slug::new(RENT_PAID_ONCE)?,
            }),
            Box::new(OwnPaymentSeen {
                id: Slug::new(OWN_PAYMENT_SEEN)?,
            }),
            Box::new(AnswerOnTime {
                id: Slug::new(ANSWER_ON_TIME)?,
                unit: Slug::new("requests")?,
            }),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let state = Self::state(params, ctx)?;
        let data = Msg::PayDue {
            payment: 1,
            attempt: 1,
            wait: state.retry_after,
        };
        ctx.set_timer(ActorId::new(APP)?, Duration::ZERO, data)?;
        Ok(state)
    }

    fn handle(&self, state: &mut State, next: Next<Msg>, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let data = match next {
            Next::Woke(w) => w.data,
            Next::Delivered(d) => d.data,
            // None of `inject-message`, `concurrent-pair` or the rail faults.
            _ => return Ok(()),
        };
        match data {
            Msg::PayDue {
                payment,
                attempt,
                wait,
            } => Self::app_pay(state, ctx, payment, attempt, wait),
            Msg::LimitDue { ask } => Self::app_limit(state, ctx, ask),
            Msg::Pay { payment } => Self::service_pay(state, ctx, payment),
            Msg::Post { payment } => Self::post(state, ctx, payment),
            Msg::Posted {
                payment,
                version,
                to_app: false,
            } => Self::service_posted(state, ctx, payment, version),
            Msg::Posted {
                payment, version, ..
            } => Self::app_posted(state, ctx, payment, version),
            Msg::LookDue { look } => Self::app_look(state, ctx, look),
            Msg::Read { look, own } => Self::service_read(state, ctx, look, own),
            Msg::Get {
                look,
                need,
                primary,
            } => Self::answer_get(state, ctx, look, need, primary),
            Msg::ReplicaDue { look } | Msg::Late { look } => Self::ask_primary(state, ctx, look),
            Msg::Balance {
                look,
                version,
                to_app: false,
            } => Self::service_balance(state, ctx, look, version),
            Msg::Balance { look, version, .. } => Self::app_balance(state, ctx, look, version),
            Msg::CopyDue {
                version,
                attempt,
                wait,
            } => Self::send_copy(state, ctx, version, attempt, wait),
            Msg::Copy { version } => Self::copy(state, ctx, version),
            Msg::Copied { version } => {
                state.acked = state.acked.max(version);
                Ok(())
            }
            Msg::ShowDue { version } => Self::show(state, ctx, version),
        }
    }
}
