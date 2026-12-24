//! Active-active regions (P1-36, lesson G4): why two regions cannot both debit one balance, and how
//! one home region for each account prevents it.
//!
//! # The model
//!
//! Two regions take payments at the same time. Each region has a balance of each account. The app
//! sends `payments` payments, one every `gap`, and the forwarder sends each one to a region. The forwarder is the part of
//! the payment router that sends payments. Its table `routes` gives the region of each account.
//! The region posts the payment if its own balance is high enough, and refuses it if not. Then it
//! answers. It sends a copy of each posted row to the other region `copy-lag` later.
//!
//! The `variant` parameter picks the region:
//!
//! - **`nearest`** (naive): the region that is nearest to the customer. Each region checks its own
//!   balance, and that balance does not have the last payments of the other region. So two regions
//!   can post two payments, and the account does not have the money for the two.
//! - **`home`** (the fix, default): the home region of the account. One region checks and changes
//!   the balance, so the second payment is refused. The two regions still take payments, each one
//!   for its own accounts.
//!
//! # The accounts
//!
//! | Payment | Account | Home region | Nearest region |
//! | --- | --- | --- | --- |
//! | `pay-1` | `acc-1` | A | A |
//! | `pay-2` | `acc-1` | A | B |
//! | `pay-3` | `acc-2` | B | B |
//! | `pay-4` | `acc-2` | B | A |
//!
//! Two persons in two places use each account, for example a joint account. A message between the
//! forwarder and a region that is not the nearest one takes `region-latency` more, each way.
//!
//! # A region with no answer
//!
//! The app sends the payment again after `retry-after`:
//!
//! - `nearest`: the forwarder sends each second try to the other region. Each payment has one
//!   reference, so a payment that is in the two regions counts one time.
//! - `home`: the forwarder sends it to the home region again. While that region is down, its accounts
//!   cannot pay. The model does not move an account to a new home: that is a failover, and it needs
//!   a fence (lesson G3).
//!
//! # The copies
//!
//! A region that gets a copy adds the row and changes its balance. It does not refuse a copy: the
//! money is gone. So the balance can go below zero. The region answers `ack`. With no `ack`, the
//! copy goes out again after `retry-after`. The wait doubles each time, for [`MAX_SENDS`] sends.
//! A region does not copy a refused payment.
//!
//! # Actors and edges
//!
//! They are those of the request path of [`crate::dr_active_passive`]: `app`, `forwarder`, `region-a`
//! and `region-b`. No account gets a new home, so there is no failover controller and no lease store.
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `app-to-forwarder` | `app` | `forwarder` | `pay` |
//! | `forwarder-to-app` | `forwarder` | `app` | `paid`, `no` |
//! | `forwarder-to-region-a` | `forwarder` | `region-a` | `post` |
//! | `region-a-to-forwarder` | `region-a` | `forwarder` | `ok`, `no` |
//! | `forwarder-to-region-b` | `forwarder` | `region-b` | `post` |
//! | `region-b-to-forwarder` | `region-b` | `forwarder` | `ok`, `no` |
//! | `region-a-to-region-b` | `region-a` | `region-b` | `copy`, `ack` |
//! | `region-b-to-region-a` | `region-b` | `region-a` | `copy`, `ack` |
//!
//! Payment `n` has the reference `pay-n`. When a `pay` or a `copy` goes out again, its `attempt` is
//! above 1. A repeated `post` writes nothing and gets the same answer. Each `posted` row stands for
//! one balanced journal entry (lesson B2). The model does not show the entry.
//!
//! # State words and tables
//!
//! - `app`: `idle`, `waiting`, then `done` when each payment has an answer (`paid` or `no`). It
//!   changes to `unknown` when a payment has no answer at `answer-limit` (lesson A2). It can change
//!   to `done` later.
//! - `routes` rows, on the forwarder, from 0 ms: in `nearest` one row, key `all`, `region` `nearest`.
//!   In `home` one row for each account, with its home region. They do not change.
//! - `payments` rows: key the reference; `status` (`posted` or `rejected`), `account`, `amount` and
//!   `balance`. `balance` is the balance of the account in that region after the row.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `variant` | choice | `home` | `nearest`, `home` |
//! | `payments` | quantity, `payments` | 2 | 1 to 4 |
//! | `gap` | quantity, `milliseconds` | 100 | 1 to 60,000 |
//! | `opening` | money | 500.00 EUR | 1 to 10^12 minor units; EUR, PHP, JPY or KWD; each account |
//! | `amount` | money | 300.00 EUR | 1 to 10^12 minor units; the currency of `opening` |
//! | `latency` | quantity, `milliseconds` | 20 | 1 to 60,000; each edge of the forwarder |
//! | `region-latency` | quantity, `milliseconds` | 40 | 1 to 60,000; between the regions |
//! | `copy-lag` | quantity, `milliseconds` | 150 | 1 to 60,000 |
//! | `retry-after` | quantity, `milliseconds` | 400 | 1 to 60,000; `pay` and `copy` |
//! | `answer-limit` | quantity, `milliseconds` | 1,500 | 1 to 60,000 |
//!
//! The app sends a payment again after `retry-after`, and the wait doubles each time. It stops at
//! `answer-limit`, or after [`MAX_SENDS`] sends. A later answer still counts.
//!
//! # Faults
//!
//! `dependency-slow`, `dependency-down`, `partition`, `drop`, `delay` and `duplicate`.
//!
//! The naive design needs no fault: the two payments are 100 ms apart, and a copy needs 190 ms. The
//! faults that teach:
//!
//! | Fault | `nearest` | `home` |
//! | --- | --- | --- |
//! | `dependency-down` on `region-a` | each payment gets an answer from region B | no answer for `acc-1` |
//! | `partition` on `region-a-to-region-b` | an overdraft, also when the payments are far apart | no effect on the balance |
//!
//! # Invariants
//!
//! - `account-not-overdrawn` ("No account pays more than it has"): `measured` is the money of the
//!   payments that a region posted, each payment one time. `expected` is the same money, but for
//!   each account at most `opening`. A positive discrepancy is the money that the bank must collect.
//! - `answer-on-time` ("Each payment has an answer on time"): `measured` is the number of payments
//!   with no answer at `answer-limit`; `expected` is 0.
//!
//! # Markers
//!
//! | Marker | On |
//! | --- | --- |
//! | `start` | the app's first `pay` |
//! | `posted` | the first `posted` row |
//! | `paid` | the first `paid` that the forwarder sends |
//! | `sent-home` | the first `post` that does not go to the nearest region, in `home` |
//! | `second-debit` | the first row that a region posts without the other region's payment |
//! | `rejected` | the first `rejected` row |
//! | `refused` | the first `no` that the forwarder sends |
//! | `copied` | the first row that comes from a `copy` |
//! | `overdrawn` | a scene `marker` when a copy makes the balance of a region negative |
//! | `pay-retried` | the first `pay` with an `attempt` above 1 |
//! | `rerouted` | the first `post` of a second try to the other region, in `nearest` |
//! | `answer-late` | the app's first change to `unknown` |
//! | `done` | the app's change to `done` |

use alloc::boxed::Box;
use alloc::collections::{BTreeMap, BTreeSet};
use alloc::vec;
use alloc::vec::Vec;

use sim_core::model::{Ctx, Message, Model, ParamKind, ParamSpec, Params, Status, Table, actor};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Value};
use sim_core::{
    ActorId, Duration, EdgeId, Error, FaultKind, Invariant, Money, Next, Outcome, Slug, Text,
};

use crate::dr_active_passive::{
    ALL, APP, APP_TO_FORWARDER, FORWARDER, FORWARDER_TO_APP, REGION_A, REGION_A_TO_REGION_B,
    REGION_B, REGION_B_TO_REGION_A, ROUTES, first_send, longer, milliseconds, money, payments,
    reference, request_edges, word,
};
pub use crate::dr_active_passive::{
    AMOUNT, ANSWER_LIMIT, COPY_LAG, GAP, LATENCY, MAX_SENDS, OPENING, PAYMENTS, REGION_LATENCY,
    RETRY_AFTER, Region, VARIANT,
};

/// The model's id.
pub const ID: &str = "dr-active-active";

/// The id of the "No account pays more than it has" invariant.
pub const ACCOUNT_NOT_OVERDRAWN: &str = "account-not-overdrawn";
/// The id of the "Each payment has an answer on time" invariant.
pub const ANSWER_ON_TIME: &str = "answer-on-time";

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "start",
    "posted",
    "paid",
    "sent-home",
    "second-debit",
    "rejected",
    "refused",
    "copied",
    "overdrawn",
    "pay-retried",
    "rerouted",
    "answer-late",
    "done",
];

const PARAMS: &[ParamSpec] = &[
    ParamSpec {
        name: VARIANT,
        kind: ParamKind::Choice {
            options: &["nearest", "home"],
            default: "home",
        },
    },
    payments(2),
    milliseconds(GAP, 100),
    money(OPENING, 50_000),
    money(AMOUNT, 30_000),
    milliseconds(LATENCY, 20),
    milliseconds(REGION_LATENCY, 40),
    milliseconds(COPY_LAG, 150),
    milliseconds(RETRY_AFTER, 400),
    milliseconds(ANSWER_LIMIT, 1_500),
];

const FAULTS: &[FaultKind] = &[
    FaultKind::DependencySlow,
    FaultKind::DependencyDown,
    FaultKind::Partition,
    FaultKind::Drop,
    FaultKind::Delay,
    FaultKind::Duplicate,
];

/// The active-active model (lesson G4).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct DrActiveActive;

/// Which region takes a payment.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Variant {
    /// The nearest region (naive).
    Nearest,
    /// The home region of the account (the fix).
    Home,
}

/// One of the two accounts.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Account {
    /// The account of the payments 1 and 2. Its home is region A.
    One,
    /// The account of the payments 3 and 4. Its home is region B.
    Two,
}

impl Account {
    /// The account of a payment.
    #[must_use]
    pub const fn of(payment: u32) -> Self {
        if payment <= 2 { Self::One } else { Self::Two }
    }

    /// The home region.
    #[must_use]
    pub const fn home(self) -> Region {
        match self {
            Self::One => Region::A,
            Self::Two => Region::B,
        }
    }

    const fn name(self) -> &'static str {
        match self {
            Self::One => "acc-1",
            Self::Two => "acc-2",
        }
    }
}

/// The region that is nearest to the customer of a payment.
const fn nearest(payment: u32) -> Region {
    match payment {
        2 | 3 => Region::B,
        _ => Region::A,
    }
}

const fn other(region: Region) -> Region {
    match region {
        Region::A => Region::B,
        Region::B => Region::A,
    }
}

/// The edge from `region` to the other region.
const fn copy_edge(region: Region) -> &'static str {
    match region {
        Region::A => REGION_A_TO_REGION_B,
        Region::B => REGION_B_TO_REGION_A,
    }
}

/// What travels on messages and timers. `payment` counts from 1.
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
    /// The app's timer: `answer-limit` after the first send.
    LimitDue {
        /// Which payment.
        payment: u32,
    },
    /// The app asks for a payment.
    Pay {
        /// Which payment.
        payment: u32,
        /// Which send this is, from 1.
        attempt: u16,
    },
    /// The forwarder sends a payment to a region.
    Post {
        /// Which payment.
        payment: u32,
        /// The region.
        region: Region,
    },
    /// The region answers the forwarder.
    Decided {
        /// Which payment.
        payment: u32,
        /// `true` if the region posted it.
        is_posted: bool,
    },
    /// The forwarder answers the app.
    Answer {
        /// Which payment.
        payment: u32,
        /// `true` if a region posted it.
        is_posted: bool,
    },
    /// A region's timer: send the copy of a row.
    CopyDue {
        /// The payment of the row.
        payment: u32,
        /// The region that sends it.
        from: Region,
        /// Which send is next, from 1.
        attempt: u16,
        /// How long to wait after that send.
        wait: Duration,
    },
    /// A row on its way to the other region.
    Copy {
        /// The payment of the row.
        payment: u32,
        /// The region that gets it.
        to: Region,
    },
    /// The other region has the row.
    Copied {
        /// The payment of the row.
        payment: u32,
        /// The region that sent the copy.
        from: Region,
    },
}

/// What one region knows.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Books {
    table: Table,
    opening: Money,
    /// Each payment with a row. `true` if the row is `posted`.
    rows: BTreeMap<u32, bool>,
    /// The balance of each account with a posted row.
    balances: BTreeMap<Account, Money>,
    /// The rows that the other region has, as far as this region knows.
    acked: BTreeSet<u32>,
}

impl Books {
    fn new(region: Region, opening: Money) -> Result<Self, Error> {
        Ok(Self {
            table: Table::new(ActorId::new(region.actor())?, "payments")?,
            opening,
            rows: BTreeMap::new(),
            balances: BTreeMap::new(),
            acked: BTreeSet::new(),
        })
    }

    fn balance(&self, account: Account) -> Money {
        self.balances.get(&account).copied().unwrap_or(self.opening)
    }

    fn is_posted(&self, payment: u32) -> bool {
        self.rows.get(&payment) == Some(&true)
    }

    /// Writes the row of a payment. `Some` is the new balance of a posted row, `None` a refusal.
    fn write(
        &mut self,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        amount: Money,
        posted: Option<Money>,
        marker: Annotations,
    ) -> Result<(), Error> {
        let account = Account::of(payment);
        let balance = posted.unwrap_or_else(|| self.balance(account));
        let status = word(if posted.is_some() {
            "posted"
        } else {
            "rejected"
        })?;
        let shown = Value::Money(balance.to_wire());
        let key = reference(payment);
        if self.rows.contains_key(&payment) {
            // This region refused the payment, and the other region posted it.
            let set = [("status", status), ("balance", shown)];
            self.table.update(ctx, &key, &set, marker)?;
        } else {
            let mut row = Fields::new();
            row.insert(Slug::new("status")?, status)?;
            row.insert(Slug::new("account")?, word(account.name())?)?;
            row.insert(Slug::new("amount")?, Value::Money(amount.to_wire()))?;
            row.insert(Slug::new("balance")?, shown)?;
            self.table.insert(ctx, &key, row, marker)?;
        }
        self.rows.insert(payment, posted.is_some());
        if posted.is_some() {
            self.balances.insert(account, balance);
        }
        Ok(())
    }
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    variant: Variant,
    payments: u32,
    opening: Money,
    amount: Money,
    latency: Duration,
    region_latency: Duration,
    copy_lag: Duration,
    retry_after: Duration,
    answer_limit: Duration,
    app: Status,
    /// The payments with an answer in the app. `true` for `paid`.
    answers: BTreeMap<u32, bool>,
    /// The payments that had no answer at the limit.
    late: BTreeSet<u32>,
    a: Books,
    b: Books,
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

    /// The answer in the app: `true` for `paid`, `false` for `no`.
    #[must_use]
    pub fn answer(&self, payment: u32) -> Option<bool> {
        self.answers.get(&payment).copied()
    }

    /// The row of a payment in a region: `true` for `posted`, `false` for `rejected`.
    #[must_use]
    pub fn row(&self, region: Region, payment: u32) -> Option<bool> {
        self.books(region).rows.get(&payment).copied()
    }

    /// The balance of an account in a region.
    #[must_use]
    pub fn balance(&self, region: Region, account: Account) -> Money {
        self.books(region).balance(account)
    }

    /// The money of the posted payments of an account. A payment in the two regions counts once.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`] if the sum overflows.
    pub fn debited(&self, account: Account) -> Result<Money, Error> {
        let posted = (1..=self.payments)
            .filter(|&p| Account::of(p) == account)
            .filter(|&p| self.a.is_posted(p) || self.b.is_posted(p))
            .map(|_| self.amount);
        Money::checked_sum(self.amount.currency(), posted)
    }

    const fn books(&self, region: Region) -> &Books {
        match region {
            Region::A => &self.a,
            Region::B => &self.b,
        }
    }

    const fn books_mut(&mut self, region: Region) -> &mut Books {
        match region {
            Region::A => &mut self.a,
            Region::B => &mut self.b,
        }
    }

    /// The latency between the forwarder and `region` for a payment.
    fn way(&self, payment: u32, region: Region) -> Result<Duration, Error> {
        if region == nearest(payment) {
            Ok(self.latency)
        } else {
            self.latency.checked_add(self.region_latency)
        }
    }
}

/// "No account pays more than it has".
struct AccountNotOverdrawn {
    id: Slug,
}

impl Invariant<State> for AccountNotOverdrawn {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let mut measured = Money::zero(state.amount.currency());
        let mut expected = measured;
        for account in [Account::One, Account::Two] {
            let debited = state.debited(account)?;
            let is_over = debited.minor() > state.opening.minor();
            measured = measured.checked_add(debited)?;
            expected = expected.checked_add(if is_over { state.opening } else { debited })?;
        }
        Outcome::new(measured, expected)
    }
}

/// "Each payment has an answer on time".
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

impl DrActiveActive {
    /// The state before anything happens, from the parameters.
    fn state(params: &Params) -> Result<State, Error> {
        let (opening, amount) = (params.money(OPENING)?, params.money(AMOUNT)?);
        if opening.currency() != amount.currency() {
            return Err(Error::CurrencyMismatch);
        }
        Ok(State {
            variant: if params.choice(VARIANT)? == "nearest" {
                Variant::Nearest
            } else {
                Variant::Home
            },
            payments: u32::try_from(params.quantity(PAYMENTS)?)
                .map_err(|_| Error::AmountOverflow)?,
            opening,
            amount,
            latency: params.duration(LATENCY)?,
            region_latency: params.duration(REGION_LATENCY)?,
            copy_lag: params.duration(COPY_LAG)?,
            retry_after: params.duration(RETRY_AFTER)?,
            answer_limit: params.duration(ANSWER_LIMIT)?,
            app: Status::new(ActorId::new(APP)?, "idle")?,
            answers: BTreeMap::new(),
            late: BTreeSet::new(),
            a: Books::new(Region::A, opening)?,
            b: Books::new(Region::B, opening)?,
        })
    }

    /// A message about `payment`, with its reference and the amount.
    fn message(
        state: &State,
        (op, edge): (&str, &str),
        payment: u32,
        latency: Duration,
        data: Msg,
    ) -> Result<Message<Msg>, Error> {
        Ok(Message::new(EdgeId::new(edge)?, Slug::new(op)?, data)
            .latency(latency)
            .reference(Text::new(&reference(payment))?)
            .amount(state.amount))
    }

    // ---- The app ----

    fn app_pay(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        attempt: u16,
        wait: Duration,
    ) -> Result<(), Error> {
        if state.answers.contains_key(&payment) || state.late.contains(&payment) {
            return Ok(());
        }
        let app = ActorId::new(APP)?;
        let marker = if attempt == 1 {
            if state.late.is_empty() {
                state.app.set(ctx, "waiting", Annotations::NONE)?;
            }
            ctx.set_timer(app.clone(), state.answer_limit, Msg::LimitDue { payment })?;
            ctx.marker("start")?
        } else {
            ctx.marker("pay-retried")?
        };
        let data = Msg::Pay { payment, attempt };
        let pay = Self::message(
            state,
            ("pay", APP_TO_FORWARDER),
            payment,
            state.latency,
            data,
        )?;
        ctx.send(pay.attempt(attempt).on_send(marker))?;
        if attempt < MAX_SENDS {
            let data = Msg::PayDue {
                payment,
                attempt: attempt.saturating_add(1),
                wait: longer(wait)?,
            };
            ctx.set_timer(app, wait, data)?;
        }
        Ok(())
    }

    fn app_limit(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        if state.answers.contains_key(&payment) {
            return Ok(());
        }
        state.late.insert(payment);
        let marker = ctx.marker("answer-late")?;
        state.app.set(ctx, "unknown", marker)?;
        Ok(())
    }

    /// The first answer counts.
    fn app_answer(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        is_posted: bool,
    ) -> Result<(), Error> {
        state.answers.entry(payment).or_insert(is_posted);
        if (1..=state.payments).all(|p| state.answers.contains_key(&p)) {
            let marker = ctx.marker("done")?;
            state.app.set(ctx, "done", marker)?;
        }
        Ok(())
    }

    // ---- The forwarder ----

    fn forwarder_pay(
        state: &State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        attempt: u16,
    ) -> Result<(), Error> {
        let near = nearest(payment);
        let region = match state.variant {
            Variant::Home => Account::of(payment).home(),
            Variant::Nearest if attempt.is_multiple_of(2) => other(near),
            Variant::Nearest => near,
        };
        let marker = match state.variant {
            _ if region == near => Annotations::NONE,
            Variant::Home => ctx.marker("sent-home")?,
            Variant::Nearest => ctx.marker("rerouted")?,
        };
        let way = state.way(payment, region)?;
        let data = Msg::Post { payment, region };
        let post = Self::message(state, ("post", region.post_edge()), payment, way, data)?;
        ctx.send(post.on_send(marker)).map(|_| ())
    }

    fn forwarder_answer(
        state: &State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        is_posted: bool,
    ) -> Result<(), Error> {
        let (op, marker) = if is_posted {
            ("paid", ctx.marker("paid")?)
        } else {
            ("no", ctx.marker("refused")?)
        };
        let data = Msg::Answer { payment, is_posted };
        let answer = Self::message(state, (op, FORWARDER_TO_APP), payment, state.latency, data)?;
        ctx.send(answer.on_send(marker)).map(|_| ())
    }

    // ---- The regions ----

    fn post(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        region: Region,
    ) -> Result<(), Error> {
        let is_posted = match state.row(region, payment) {
            Some(is_posted) => is_posted,
            None => Self::decide(state, ctx, payment, region)?,
        };
        let op = if is_posted { "ok" } else { "no" };
        let way = state.way(payment, region)?;
        let data = Msg::Decided { payment, is_posted };
        ctx.send(Self::message(
            state,
            (op, region.answer_edge()),
            payment,
            way,
            data,
        )?)
        .map(|_| ())
    }

    /// Checks the balance of this region and writes the row. `true` if the payment is posted.
    fn decide(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        payment: u32,
        region: Region,
    ) -> Result<bool, Error> {
        let account = Account::of(payment);
        let amount = state.amount;
        let left = state.balance(region, account).checked_sub(amount)?;
        if left.minor() < 0 {
            let marker = ctx.marker("rejected")?;
            let books = state.books_mut(region);
            books.write(ctx, payment, amount, None, marker)?;
            return Ok(false);
        }
        // The other region posted a payment of this account, and this region does not have it.
        let is_blind = (1..=state.payments).any(|p| {
            p != payment
                && Account::of(p) == account
                && state.books(other(region)).is_posted(p)
                && !state.books(region).is_posted(p)
        });
        let marker = ctx.marker(if is_blind { "second-debit" } else { "posted" })?;
        let books = state.books_mut(region);
        books.write(ctx, payment, amount, Some(left), marker)?;
        let data = Msg::CopyDue {
            payment,
            from: region,
            attempt: 1,
            wait: state.retry_after,
        };
        ctx.set_timer(ActorId::new(region.actor())?, state.copy_lag, data)?;
        Ok(true)
    }

    fn send_copy(
        state: &State,
        ctx: &mut Ctx<Msg>,
        (payment, from): (u32, Region),
        attempt: u16,
        wait: Duration,
    ) -> Result<(), Error> {
        if state.books(from).acked.contains(&payment) {
            return Ok(());
        }
        let data = Msg::Copy {
            payment,
            to: other(from),
        };
        let way = state.region_latency;
        let copy = Self::message(state, ("copy", copy_edge(from)), payment, way, data)?;
        ctx.send(copy.attempt(attempt))?;
        if attempt < MAX_SENDS {
            let data = Msg::CopyDue {
                payment,
                from,
                attempt: attempt.saturating_add(1),
                wait: longer(wait)?,
            };
            ctx.set_timer(ActorId::new(from.actor())?, wait, data)?;
        }
        Ok(())
    }

    /// A region gets a row of the other region.
    fn copy(state: &mut State, ctx: &mut Ctx<Msg>, payment: u32, to: Region) -> Result<(), Error> {
        if !state.books(to).is_posted(payment) {
            let amount = state.amount;
            let left = state
                .balance(to, Account::of(payment))
                .checked_sub(amount)?;
            let marker = ctx.marker("copied")?;
            let books = state.books_mut(to);
            books.write(ctx, payment, amount, Some(left), marker)?;
            if left.minor() < 0 {
                ctx.record_marker(None, "overdrawn")?;
            }
        }
        let data = Msg::Copied {
            payment,
            from: other(to),
        };
        let way = state.region_latency;
        let ack = Self::message(state, ("ack", copy_edge(to)), payment, way, data)?;
        ctx.send(ack).map(|_| ())
    }
}

impl Model for DrActiveActive {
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
            actor(FORWARDER, "service")?,
            actor(REGION_A, "store")?,
            actor(REGION_B, "store")?,
        ])
    }

    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        request_edges()
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(AccountNotOverdrawn {
                id: Slug::new(ACCOUNT_NOT_OVERDRAWN)?,
            }),
            Box::new(AnswerOnTime {
                id: Slug::new(ANSWER_ON_TIME)?,
                unit: Slug::new("payments")?,
            }),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let state = Self::state(params)?;
        let mut routes = Table::new(ActorId::new(FORWARDER)?, ROUTES)?;
        let rows: &[(&str, &str)] = match state.variant {
            Variant::Nearest => &[(ALL, "nearest")],
            Variant::Home => &[
                (Account::One.name(), Account::One.home().actor()),
                (Account::Two.name(), Account::Two.home().actor()),
            ],
        };
        for (key, region) in rows {
            let mut row = Fields::new();
            row.insert(Slug::new("region")?, word(region)?)?;
            routes.insert(ctx, key, row, Annotations::NONE)?;
        }
        let gap = params.duration(GAP)?;
        for payment in 1..=state.payments {
            ctx.set_timer(
                state.app.actor().clone(),
                first_send(gap, payment)?,
                Msg::PayDue {
                    payment,
                    attempt: 1,
                    wait: state.retry_after,
                },
            )?;
        }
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
            Msg::LimitDue { payment } => Self::app_limit(state, ctx, payment),
            Msg::Pay { payment, attempt } => Self::forwarder_pay(state, ctx, payment, attempt),
            Msg::Post { payment, region } => Self::post(state, ctx, payment, region),
            Msg::Decided { payment, is_posted } => {
                Self::forwarder_answer(state, ctx, payment, is_posted)
            }
            Msg::Answer { payment, is_posted } => Self::app_answer(state, ctx, payment, is_posted),
            Msg::CopyDue {
                payment,
                from,
                attempt,
                wait,
            } => Self::send_copy(state, ctx, (payment, from), attempt, wait),
            Msg::Copy { payment, to } => Self::copy(state, ctx, payment, to),
            Msg::Copied { payment, from } => {
                state.books_mut(from).acked.insert(payment);
                Ok(())
            }
        }
    }
}
