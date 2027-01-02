//! Safe schema migration (P1-40 slice G5, lesson G5): the ledger column `amount` changes from
//! euros with 2 decimals to whole cents, while 2 versions of the payments service are in service.
//! A change in place records 1.20 EUR for a payment of 120.00 EUR. Expand and contract adds a
//! second column first, and removes the old one last. It also shows BK-43: old code does not know
//! a new field.
//!
//! # The model
//!
//! The ledger has one table, `postings`. One row is one posting, with the account to debit, the
//! account to credit and the amount. So the two sides of each row are equal. The ledger component
//! of P1-03 checks the accounts and the amount of each posting before the row is written.
//!
//! Version 1 sends `posting.amount` in euros. What version 2 sends depends on the run. The ledger
//! stores `posting.amount` in the unit of its column:
//!
//! - **`in-euros`**: as sent, `120.00`.
//! - **`in-cents`**: a whole number. Version 2 sends `12000`. Version 1 sends `120.00`, and the
//!   column stores `120`, which each reader reads as 1.20 EUR.
//! - **`amount-removed`**: a request that names the column gets `error`, and no row is written.
//!
//! The `design` parameter is `in-place` or `expand-contract` (default). The `step` parameter is
//! the part of the change that the run shows:
//!
//! - **`none`**: version 1 only. `amount` has the unit euro.
//! - **`change`** (default): with `in-place`, the job changes `amount` to cents, and then the two
//!   versions write. With `expand-contract`, the table has the new column `amount-minor`, the two
//!   versions write, and then the job fills the new column and does the check.
//! - **`old-writer`**: version 1 writes one more row after the fill. The check finds it.
//! - **`contract-early`**: the job removes `amount` while version 1 is in service.
//! - **`contract`**: the check finds 0 rows, and the job removes `amount`. Version 2 writes only
//!   `amount-minor`.
//!
//! The readers use `amount`, or `amount-minor` in the two contract steps.
//!
//! # Simplifications
//!
//! No run adds a column: a run starts with the columns that it needs. A removed column stays in
//! the rows with no value. The currency is EUR only. Version 2 pays for a second customer, whose
//! app is not in the run. A real version 1 also reads the balance in euros: here, the ledger gives
//! the balance as money. The column with cents rounds to a whole number, half away from zero, as
//! `PostgreSQL` does. The app has no timer. The model supports no fault, and it draws no value
//! from the seed.
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `app` | `client` | The app of our customer, wallet `w-1`; not with `contract` |
//! | `payments-v1` | `service` | The old version; not with `contract` |
//! | `payments-v2` | `service` | The new version, wallet `w-2`; not with `none` |
//! | `job` | `service` | The migration job; not with `none` |
//! | `ledger` | `store` | Table `postings` |
//!
//! | Edge | Carries |
//! | --- | --- |
//! | `app-to-payments-v1` | `pay` |
//! | `payments-v1-to-app` | `done` or `failed`, then `balance` |
//! | `payments-v1-to-ledger` | `post`, `read` |
//! | `ledger-to-payments-v1` | `posted`, `error`, `balance` |
//! | `payments-v2-to-ledger` | `post` |
//! | `ledger-to-payments-v2` | `posted` |
//! | `job-to-ledger` | `convert`, `fill`, `check`, `drop-column` |
//! | `ledger-to-job` | `converted`, `filled`, `checked`, `dropped` |
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `design` | choice | `expand-contract` | `in-place`, `expand-contract` |
//! | `step` | choice | `change` | `none`, `change`, `old-writer`, `contract-early`, `contract` |
//! | `opening` | money | 500.00 EUR | 100 to 10^12 minor units; each of the 2 wallets |
//! | `amount` | money | 120.00 EUR | 100 to 10^12 minor units; each payment |
//! | `latency` | quantity, `milliseconds` | 4 | 1 to 60,000; each edge |
//! | `fill-group` | quantity, `rows` | 2 | 1 to 4; the rows of one `fill` |
//!
//! `in-place` has only the steps `none` and `change`. An `amount` above `opening` is refused,
//! because no version checks the balance.
//!
//! # Invariants
//!
//! - `amount-as-paid` ("Each posting has the amount that the customer paid"): `measured` is the
//!   sum of the payment postings as the readers read them. `expected` is the sum that the
//!   customers paid for them.
//! - `columns-agree` ("The last check found 0 rows that differ"): `measured` is the count of the
//!   last `checked`. Before the first check it is 0.
//! - `no-removed-column` ("No version in service uses a removed column"): `measured` is the number
//!   of requests that named a removed column.

use alloc::boxed::Box;
use alloc::format;
use alloc::string::{String, ToString};
use alloc::vec;
use alloc::vec::Vec;

use sim_core::content::{Format, Part};
use sim_core::model::{
    Ctx, Message, Model, ParamError, ParamKind, ParamProblem, ParamSpec, Params, Table, actor, edge,
};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Value};
use sim_core::{
    ActorId, Content, Currency, Duration, EdgeId, Error, FaultKind, Invariant, Money, MsgId, Next,
    Outcome, Slug, Text,
};

use crate::ledger::{AccountSpec, AccountType, Chart, Ledger, Leg};

/// The model's id.
pub const ID: &str = "schema-migration";

/// `in-place` or `expand-contract`.
pub const DESIGN: &str = "design";
/// `none`, `change`, `old-writer`, `contract-early` or `contract`.
pub const STEP: &str = "step";
/// The opening balance of each of the 2 wallets.
pub const OPENING: &str = "opening";
/// The amount of each payment.
pub const AMOUNT: &str = "amount";
/// One-way latency of each edge.
pub const LATENCY: &str = "latency";
/// The most rows that one `fill` changes.
pub const FILL_GROUP: &str = "fill-group";

/// The id of the "Each posting has the amount that the customer paid" invariant.
pub const AMOUNT_AS_PAID: &str = "amount-as-paid";
/// The id of the "The last check found 0 rows that differ" invariant.
pub const COLUMNS_AGREE: &str = "columns-agree";
/// The id of the "No version in service uses a removed column" invariant.
pub const NO_REMOVED_COLUMN: &str = "no-removed-column";

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "ready",
    "convert-sent",
    "converted",
    "new-post-sent",
    "quiet-pay-sent",
    "pay-sent",
    "post-sent",
    "posted",
    "post-refused",
    "quiet-done-sent",
    "done-sent",
    "failed-sent",
    "read-sent",
    "balance-sent",
    "fill-sent",
    "filled",
    "fill-ended",
    "check-sent",
    "check-found",
    "check-clean",
    "drop-sent",
    "dropped",
];

const APP: &str = "app";
const V1: &str = "payments-v1";
const V2: &str = "payments-v2";
const JOB: &str = "job";
const LEDGER: &str = "ledger";

const APP_TO_V1: &str = "app-to-payments-v1";
const V1_TO_APP: &str = "payments-v1-to-app";
const V1_TO_LEDGER: &str = "payments-v1-to-ledger";
const LEDGER_TO_V1: &str = "ledger-to-payments-v1";
const V2_TO_LEDGER: &str = "payments-v2-to-ledger";
const LEDGER_TO_V2: &str = "ledger-to-payments-v2";
const JOB_TO_LEDGER: &str = "job-to-ledger";
const LEDGER_TO_JOB: &str = "ledger-to-job";

/// Each edge: id, from, to.
const EDGES: [(&str, &str, &str); 8] = [
    (APP_TO_V1, APP, V1),
    (V1_TO_APP, V1, APP),
    (V1_TO_LEDGER, V1, LEDGER),
    (LEDGER_TO_V1, LEDGER, V1),
    (V2_TO_LEDGER, V2, LEDGER),
    (LEDGER_TO_V2, LEDGER, V2),
    (JOB_TO_LEDGER, JOB, LEDGER),
    (LEDGER_TO_JOB, LEDGER, JOB),
];

const AMOUNT_MINOR: &str = "amount-minor";
const ROWS: &str = "rows";

const BANK: &str = "bank";
const OUR_WALLET: &str = "w-1";
const OTHER_WALLET: &str = "w-2";
const MERCHANT: &str = "m-1";

/// The postings that a run can have: the payment of our customer, and those of the other one.
const OURS: &str = "p-41";
const THEIRS: &str = "p-40";
const THEIRS_LATER: &str = "p-42";

const CHART: &[AccountSpec] = &[
    AccountSpec {
        id: BANK,
        kind: AccountType::Asset,
    },
    AccountSpec {
        id: OUR_WALLET,
        kind: AccountType::Liability,
    },
    AccountSpec {
        id: OTHER_WALLET,
        kind: AccountType::Liability,
    },
    AccountSpec {
        id: MERCHANT,
        kind: AccountType::Liability,
    },
];

const fn money(name: &'static str, default: i128) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Money {
            currencies: &["EUR"],
            min: 100,
            max: 1_000_000_000_000,
            default,
        },
    }
}

const PARAMS: &[ParamSpec] = &[
    ParamSpec {
        name: DESIGN,
        kind: ParamKind::Choice {
            options: &["in-place", "expand-contract"],
            default: "expand-contract",
        },
    },
    ParamSpec {
        name: STEP,
        kind: ParamKind::Choice {
            options: &["none", "change", "old-writer", "contract-early", "contract"],
            default: "change",
        },
    },
    money(OPENING, 50_000),
    money(AMOUNT, 12_000),
    ParamSpec {
        name: LATENCY,
        kind: ParamKind::Quantity {
            unit: "milliseconds",
            min: 1,
            max: 60_000,
            default: 4,
        },
    },
    ParamSpec {
        name: FILL_GROUP,
        kind: ParamKind::Quantity {
            unit: ROWS,
            min: 1,
            max: 4,
            default: 2,
        },
    },
];

/// The model of the schema migration (lesson G5).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct SchemaMigration;

/// The part of the change that the run shows.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Step {
    Quiet,
    InPlace,
    Expand,
    OldWriter,
    ContractEarly,
    Contract,
}

impl Step {
    /// `true` if the readers use `amount-minor`.
    const fn reads_minor(self) -> bool {
        matches!(self, Self::ContractEarly | Self::Contract)
    }

    /// The good day has its own markers for the payment. Compare mode goes forward through the
    /// markers of the lesson: with one name, the good day would already play the break.
    const fn or_quiet(self, marker: &'static str, quiet: &'static str) -> &'static str {
        if matches!(self, Self::Quiet) {
            quiet
        } else {
            marker
        }
    }

    /// `true` if the table has the column `amount-minor`.
    const fn has_minor(self) -> bool {
        !matches!(self, Self::Quiet | Self::InPlace)
    }
}

/// The unit of the column `amount`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Column {
    Euros,
    Cents,
    Removed,
}

impl Column {
    const fn word(self) -> &'static str {
        match self {
            Self::Euros => "in-euros",
            Self::Cents => "in-cents",
            Self::Removed => "amount-removed",
        }
    }

    /// The text of a cell that the readers read as `amount`.
    fn cell(self, amount: Money) -> Result<Value, Error> {
        match self {
            Self::Euros => text(&euros(amount)),
            Self::Cents => text(&amount.minor().to_string()),
            Self::Removed => Ok(Value::Null),
        }
    }
}

/// Who pays.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Payer {
    /// Our customer, through version 1.
    Ours,
    /// The second customer, through version 2.
    Theirs,
}

/// The unit in which a version sends `posting.amount`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Sent {
    /// Euros with 2 decimals.
    Euros,
    /// Whole cents.
    Cents,
}

/// One `post`: the values that the version sends, and the money that the customer paid.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Post {
    id: &'static str,
    payer: Payer,
    paid: Money,
    /// The unit of `posting.amount`, if the body has it.
    amount: Option<Sent>,
    /// `true` if the body has `posting.amount_minor`.
    minor: bool,
}

/// What the job asks of the ledger.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ask {
    /// Change `amount` to cents in place.
    Convert,
    /// Write `amount-minor` in the next group of rows.
    Fill,
    /// Count the rows where the 2 columns differ.
    Check,
    /// Remove `amount`.
    Drop,
}

/// What travels on messages and timers.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Msg {
    /// A timer: this customer pays.
    PayDue(Payer),
    /// A timer: the job starts.
    JobDue(Ask),
    /// `pay` arrives at version 1.
    Pay,
    /// `post` arrives at the ledger.
    Post(Post),
    /// `posted` arrives at its sender, with the balance of the wallet.
    Posted(Payer, Money),
    /// `error` arrives at version 1.
    Refused,
    /// The timer of version 1 after `failed`: read the balance.
    ReadDue,
    /// `read` arrives at the ledger.
    Read,
    /// The balance arrives at version 1.
    BalanceRead(Money),
    /// The timer of version 1: send the balance to the app.
    BalanceDue(Money),
    /// `done` or `failed` arrives at the app.
    Answered(bool),
    /// The balance arrives at the app.
    Balance,
    /// A request of the job arrives at the ledger.
    Asked(Ask),
    /// The reply arrives at the job, with its count of rows.
    Replied(Ask, usize),
}

/// One row, as the ledger keeps it.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Row {
    key: &'static str,
    debit: &'static str,
    credit: &'static str,
    /// The money that the customer paid. `None` is an opening row.
    paid: Option<Money>,
    /// `amount`, as a reader reads it in the unit of the column.
    amount: Option<Money>,
    /// `amount-minor`, as a reader reads it.
    minor: Option<Money>,
}

impl Row {
    /// `true` if the 2 columns differ. After the contract, a row with the new column only is
    /// correct.
    fn differs(&self) -> bool {
        match (self.amount, self.minor) {
            (Some(amount), Some(minor)) => amount != minor,
            (_, None) => true,
            (None, Some(_)) => false,
        }
    }
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    step: Step,
    amount: Money,
    latency: Duration,
    fill_group: usize,
    app: &'static str,
    job: &'static str,
    column: Column,
    books: Ledger,
    rows: Vec<Row>,
    table: Table,
    /// The fills that changed a row.
    fills: u32,
    /// The count of the last check.
    differ: usize,
    /// The requests that named a removed column.
    removed_uses: u32,
}

impl State {
    /// The state word of the app.
    #[must_use]
    pub const fn app(&self) -> &str {
        self.app
    }

    /// The count of the last check.
    #[must_use]
    pub const fn differ(&self) -> usize {
        self.differ
    }

    /// The rows where the 2 amount columns differ now.
    #[must_use]
    pub fn rows_that_differ(&self) -> usize {
        self.rows.iter().filter(|r| r.differs()).count()
    }

    /// The table of the ledger.
    #[must_use]
    pub const fn table(&self) -> &Table {
        &self.table
    }

    /// The amount of a row, as the readers of this step read it. An empty cell reads as zero.
    fn read(&self, row: &Row) -> Money {
        if self.step.reads_minor() {
            row.minor
        } else {
            row.amount
        }
        .unwrap_or_else(|| Money::zero(self.amount.currency()))
    }

    /// The credits of a wallet minus its debits.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`] if the sum does not fit.
    pub fn balance(&self, wallet: &str) -> Result<Money, Error> {
        let mut sum = Money::zero(self.amount.currency());
        for row in &self.rows {
            if row.credit == wallet {
                sum = sum.checked_add(self.read(row))?;
            }
            if row.debit == wallet {
                sum = sum.checked_sub(self.read(row))?;
            }
        }
        Ok(sum)
    }
}

/// "Each posting has the amount that the customer paid".
struct AmountAsPaid(Slug);

impl Invariant<State> for AmountAsPaid {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let zero = Money::zero(state.amount.currency());
        let (mut recorded, mut paid) = (zero, zero);
        for row in &state.rows {
            if let Some(p) = row.paid {
                recorded = recorded.checked_add(state.read(row))?;
                paid = paid.checked_add(p)?;
            }
        }
        Outcome::new(recorded, paid)
    }
}

/// "The last check found 0 rows that differ".
struct ColumnsAgree(Slug, Slug);

impl Invariant<State> for ColumnsAgree {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        Outcome::quantity(whole(state.differ)?, 0, self.1.clone())
    }
}

/// "No version in service uses a removed column".
struct NoRemovedColumn(Slug, Slug);

impl Invariant<State> for NoRemovedColumn {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        Outcome::quantity(i128::from(state.removed_uses), 0, self.1.clone())
    }
}

fn whole(n: usize) -> Result<i128, Error> {
    i128::try_from(n).map_err(|_| Error::CounterOverflow)
}

fn text(s: &str) -> Result<Value, Error> {
    Ok(Value::Text(Text::new(s)?))
}

/// An amount as version 1 writes it: euros with 2 decimals.
fn euros(amount: Money) -> String {
    let minor = amount.minor();
    format!("{}.{:02}", minor.div_euclid(100), minor.rem_euclid(100))
}

/// What a column of whole numbers keeps of an amount in euros, as its readers read it: 120.00
/// becomes `120`, which is 1.20 EUR. A half goes away from zero.
fn euros_in_cents(amount: Money) -> Result<Money, Error> {
    let minor = amount.minor();
    let up = i128::from(minor.rem_euclid(100) >= 50);
    let kept = minor
        .div_euclid(100)
        .checked_add(up)
        .ok_or(Error::AmountOverflow)?;
    Ok(Money::from_minor(kept, amount.currency()))
}

/// Sets a timer of `actor`.
fn timer(ctx: &mut Ctx<Msg>, actor: &str, after: Duration, data: Msg) -> Result<(), Error> {
    ctx.set_timer(ActorId::new(actor)?, after, data).map(|_| ())
}

fn after(ms: u64) -> Result<Duration, Error> {
    Duration::from_millis(ms)
}

fn message(state: &State, edge: &str, op: &str, data: Msg) -> Result<Message<Msg>, Error> {
    Ok(Message::new(EdgeId::new(edge)?, Slug::new(op)?, data).latency(state.latency))
}

/// A note with the group `name`.
fn grouped(mut note: Annotations, name: &str) -> Result<Annotations, Error> {
    note.concurrent = Some(Slug::new(name)?);
    Ok(note)
}

fn status(code: &str) -> Result<Content, Error> {
    Content::new(Format::HttpResponse).with(Part::Line, "status", text(code)?)
}

impl SchemaMigration {
    fn state(params: &Params) -> Result<State, Error> {
        let bad = |index, problem| Err(Error::Param(ParamError { index, problem }));
        let amount = params.money(AMOUNT)?;
        if amount.minor() > params.money(OPENING)?.minor() {
            return bad(3, ParamProblem::OutOfRange);
        }
        let step = match (params.choice(DESIGN)?, params.choice(STEP)?) {
            (_, "none") => Step::Quiet,
            ("in-place", "change") => Step::InPlace,
            ("in-place", _) => return bad(1, ParamProblem::NotAnOption),
            (_, "old-writer") => Step::OldWriter,
            (_, "contract-early") => Step::ContractEarly,
            (_, "contract") => Step::Contract,
            _ => Step::Expand,
        };
        let currency: Currency = amount.currency();
        Ok(State {
            step,
            amount,
            latency: params.duration(LATENCY)?,
            fill_group: usize::try_from(params.quantity(FILL_GROUP)?)
                .map_err(|_| Error::CounterOverflow)?,
            app: "idle",
            job: "idle",
            column: Column::Euros,
            books: Ledger::new(ActorId::new(LEDGER)?, Chart::new(CHART, currency)?),
            rows: Vec::new(),
            table: Table::new(ActorId::new(LEDGER)?, "postings")?,
            fills: 0,
            differ: 0,
            removed_uses: 0,
        })
    }

    // ---- The app ----

    fn app_state(state: &mut State, ctx: &mut Ctx<Msg>, to: &'static str) -> Result<(), Error> {
        ctx.state(&ActorId::new(APP)?, state.app, to, Annotations::NONE)?;
        state.app = to;
        Ok(())
    }

    fn pay(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let note = ctx.marker(state.step.or_quiet("pay-sent", "quiet-pay-sent"))?;
        let pay = message(state, APP_TO_V1, "pay", Msg::Pay)?
            .reference(Text::new(OURS)?)
            .amount(state.amount)
            .on_send(note);
        ctx.send(pay)?;
        Self::app_state(state, ctx, "waiting")
    }

    // ---- The 2 versions of the payments service ----

    /// Sends the `post` of one payment. What is in it depends on the version and on the step.
    fn post(state: &State, ctx: &mut Ctx<Msg>, payer: Payer) -> Result<(), Error> {
        let (id, edge, wallet, marker) = match payer {
            Payer::Ours => (OURS, V1_TO_LEDGER, OUR_WALLET, "post-sent"),
            Payer::Theirs if state.step == Step::Contract => {
                (THEIRS_LATER, V2_TO_LEDGER, OTHER_WALLET, "new-post-sent")
            }
            Payer::Theirs => (THEIRS, V2_TO_LEDGER, OTHER_WALLET, "new-post-sent"),
        };
        let post = Post {
            id,
            payer,
            paid: state.amount,
            amount: match (payer, state.step) {
                (Payer::Theirs, Step::InPlace) => Some(Sent::Cents),
                (Payer::Theirs, Step::Contract) => None,
                (Payer::Ours | Payer::Theirs, _) => Some(Sent::Euros),
            },
            minor: payer == Payer::Theirs && state.step.has_minor(),
        };
        let mut body = Content::new(Format::HttpRequest)
            .with(Part::Line, "method", text("POST")?)?
            .with(Part::Line, "path", text("/postings")?)?
            .with(Part::Body, "posting.credit", text(MERCHANT)?)?
            .with(Part::Body, "posting.debit", text(wallet)?)?
            .with(Part::Body, "posting.id", text(id)?)?;
        let cents = state.amount.minor().to_string();
        if let Some(unit) = post.amount {
            let sent = match unit {
                Sent::Cents => cents.clone(),
                Sent::Euros => euros(state.amount),
            };
            body = body.with(Part::Body, "posting.amount", text(&sent)?)?;
        }
        if post.minor {
            body = body.with(Part::Body, "posting.amount_minor", text(&cents)?)?;
        }
        let note = ctx.marker(marker)?;
        let post = message(state, edge, "post", Msg::Post(post))?
            .reference(Text::new(id)?)
            .amount(state.amount)
            .content(body)
            .on_send(note);
        ctx.send(post).map(|_| ())
    }

    /// Version 1 tells the app the result.
    fn answer(state: &State, ctx: &mut Ctx<Msg>, done: bool) -> Result<(), Error> {
        let (op, marker) = if done {
            ("done", state.step.or_quiet("done-sent", "quiet-done-sent"))
        } else {
            ("failed", "failed-sent")
        };
        let note = ctx.marker(marker)?;
        let answer = message(state, V1_TO_APP, op, Msg::Answered(done))?
            .reference(Text::new(OURS)?)
            .amount(state.amount)
            .on_send(note);
        ctx.send(answer).map(|_| ())
    }

    fn send_balance(state: &State, ctx: &mut Ctx<Msg>, balance: Money) -> Result<(), Error> {
        let note = ctx.marker("balance-sent")?;
        let balance = message(state, V1_TO_APP, "balance", Msg::Balance)?
            .amount(balance)
            .on_send(note);
        ctx.send(balance).map(|_| ())
    }

    // ---- The ledger ----

    /// The cells of a row, in the columns of this run.
    fn cells(state: &State, row: &Row) -> Result<Fields, Error> {
        let mut cells = Fields::new();
        let amount = row.amount.map(|a| state.column.cell(a)).transpose()?;
        cells.insert(Slug::new(AMOUNT)?, amount.unwrap_or(Value::Null))?;
        if state.step.has_minor() {
            let minor = row.minor.map(|a| Column::Cents.cell(a)).transpose()?;
            cells.insert(Slug::new(AMOUNT_MINOR)?, minor.unwrap_or(Value::Null))?;
        }
        cells.insert(Slug::new("credit")?, text(row.credit)?)?;
        cells.insert(Slug::new("debit")?, text(row.debit)?)?;
        Ok(cells)
    }

    /// Checks one posting and writes its row.
    fn insert(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        row: Row,
        note: Annotations,
    ) -> Result<(), Error> {
        let amount = state.read(&row);
        let legs = [
            Leg::debit(row.debit, amount)?,
            Leg::credit(row.credit, amount)?,
        ];
        state
            .books
            .check(&legs)
            .map_err(|_| Error::InvariantArithmetic)?;
        let cells = Self::cells(state, &row)?;
        state.table.insert(ctx, row.key, cells, note)?;
        state.rows.push(row);
        Ok(())
    }

    fn write(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        post: &Post,
        request: MsgId,
    ) -> Result<(), Error> {
        let (edge, wallet) = match post.payer {
            Payer::Ours => (LEDGER_TO_V1, OUR_WALLET),
            Payer::Theirs => (LEDGER_TO_V2, OTHER_WALLET),
        };
        if post.amount.is_some() && state.column == Column::Removed {
            state.removed_uses = state
                .removed_uses
                .checked_add(1)
                .ok_or(Error::CounterOverflow)?;
            let note = ctx.marker("post-refused")?;
            let body = status("500")?.with(Part::Body, "reason", text("no column amount")?)?;
            let error = message(state, edge, "error", Msg::Refused)?
                .reference(Text::new(post.id)?)
                .content(body)
                .reply_to(request)
                .on_send(note);
            return ctx.send(error).map(|_| ());
        }
        let amount = match (post.amount, state.column) {
            (Some(Sent::Euros), Column::Cents) => Some(euros_in_cents(post.paid)?),
            (Some(_), _) => Some(post.paid),
            (None, _) => None,
        };
        let row = Row {
            key: post.id,
            debit: wallet,
            credit: MERCHANT,
            paid: Some(post.paid),
            amount,
            minor: post.minor.then_some(post.paid),
        };
        let recorded = state.read(&row);
        let note = if post.id == THEIRS {
            Annotations::NONE
        } else {
            ctx.marker("posted")?
        };
        Self::insert(state, ctx, row, note)?;
        let balance = state.balance(wallet)?;
        let body = status("201")?
            .with(Part::Body, "balance", Value::Money(balance.to_wire()))?
            .with(Part::Body, "posting.id", text(post.id)?)?;
        let posted = message(state, edge, "posted", Msg::Posted(post.payer, balance))?
            .reference(Text::new(post.id)?)
            .amount(recorded)
            .content(body)
            .reply_to(request);
        ctx.send(posted).map(|_| ())
    }

    /// Changes the unit of `amount`, or removes it. All the rows and the new word are one change.
    fn change_column(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        to: Column,
        group: &str,
        marker: &str,
    ) -> Result<(), Error> {
        for row in &mut state.rows {
            let amount = row.amount.map(|a| to.cell(a)).transpose()?;
            if to == Column::Removed {
                row.amount = None;
            }
            let note = grouped(ctx.marker(marker)?, group)?;
            let set = [(AMOUNT, amount.unwrap_or(Value::Null))];
            state.table.update(ctx, row.key, &set, note)?;
        }
        let ledger = ActorId::new(LEDGER)?;
        let note = grouped(Annotations::NONE, group)?;
        ctx.state(&ledger, state.column.word(), to.word(), note)?;
        state.column = to;
        Ok(())
    }

    /// Writes `amount-minor` in the next rows that do not have it, and returns their number.
    fn fill(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<usize, Error> {
        let empty = state.rows.iter().filter(|r| r.minor.is_none()).count();
        let count = empty.min(state.fill_group);
        if count > 0 {
            state.fills = state.fills.checked_add(1).ok_or(Error::CounterOverflow)?;
        }
        let group = format!("fill-{}", state.fills);
        let next = state.rows.iter_mut().filter(|r| r.minor.is_none());
        for row in next.take(state.fill_group) {
            row.minor = row.amount;
            let cell = row.amount.map(|a| Column::Cents.cell(a)).transpose()?;
            let mut note = ctx.marker("filled")?;
            if count > 1 {
                note = grouped(note, &group)?;
            }
            let set = [(AMOUNT_MINOR, cell.unwrap_or(Value::Null))];
            state.table.update(ctx, row.key, &set, note)?;
        }
        Ok(count)
    }

    /// The ledger does what the job asks, and replies.
    fn serve(state: &mut State, ctx: &mut Ctx<Msg>, ask: Ask, request: MsgId) -> Result<(), Error> {
        let (op, count) = match ask {
            Ask::Convert => {
                Self::change_column(state, ctx, Column::Cents, "convert", "converted")?;
                ("converted", 0)
            }
            Ask::Drop => {
                Self::change_column(state, ctx, Column::Removed, "drop", "dropped")?;
                ("dropped", 0)
            }
            Ask::Fill => ("filled", Self::fill(state, ctx)?),
            Ask::Check => {
                state.differ = state.rows_that_differ();
                ("checked", state.differ)
            }
        };
        let field = match ask {
            Ask::Fill => Some("rows"),
            Ask::Check => Some("differ"),
            Ask::Convert | Ask::Drop => None,
        };
        let note = match (ask, count) {
            (Ask::Check, 0) => ctx.marker("check-clean")?,
            (Ask::Check, _) => ctx.marker("check-found")?,
            // The job asks no more: the group is not full.
            (Ask::Fill, count) if count < state.fill_group => ctx.marker("fill-ended")?,
            _ => Annotations::NONE,
        };
        let mut reply = message(state, LEDGER_TO_JOB, op, Msg::Replied(ask, count))?
            .reply_to(request)
            .on_send(note);
        if let Some(field) = field {
            let body = status("200")?.with(Part::Body, field, text(&count.to_string())?)?;
            reply = reply.content(body);
        }
        ctx.send(reply).map(|_| ())
    }

    // ---- The migration job ----

    fn ask(state: &State, ctx: &mut Ctx<Msg>, ask: Ask) -> Result<(), Error> {
        let (op, marker) = match ask {
            Ask::Convert => ("convert", "convert-sent"),
            Ask::Fill => ("fill", "fill-sent"),
            Ask::Check => ("check", "check-sent"),
            Ask::Drop => ("drop-column", "drop-sent"),
        };
        let note = ctx.marker(marker)?;
        let ask = message(state, JOB_TO_LEDGER, op, Msg::Asked(ask))?.on_send(note);
        ctx.send(ask).map(|_| ())
    }

    /// The job reads a reply and sends the next request, if there is one.
    fn replied(state: &mut State, ctx: &mut Ctx<Msg>, ask: Ask, count: usize) -> Result<(), Error> {
        match ask {
            Ask::Convert | Ask::Drop => Ok(()),
            // A full group: there can be more rows.
            Ask::Fill if count == state.fill_group => Self::ask(state, ctx, Ask::Fill),
            Ask::Fill => Self::ask(state, ctx, Ask::Check),
            Ask::Check => {
                // A table has 4 rows at most.
                let to = ["differ-0", "differ-1", "differ-2", "differ-3", "differ-4"]
                    .get(count)
                    .copied()
                    .ok_or(Error::CounterOverflow)?;
                ctx.state(&ActorId::new(JOB)?, state.job, to, Annotations::NONE)?;
                state.job = to;
                if count > 0 {
                    Self::ask(state, ctx, Ask::Fill)
                } else if state.step == Step::Contract {
                    Self::ask(state, ctx, Ask::Drop)
                } else {
                    Ok(())
                }
            }
        }
    }
}

impl Model for SchemaMigration {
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
        &[]
    }

    fn actors(&self, params: &Params) -> Result<Vec<Actor>, Error> {
        let step = Self::state(params)?.step;
        [
            (APP, "client"),
            (V1, "service"),
            (V2, "service"),
            (JOB, "service"),
            (LEDGER, "store"),
        ]
        .iter()
        .filter(|(id, _)| Self::in_run(step, id))
        .map(|(id, kind)| actor(id, kind))
        .collect()
    }

    fn edges(&self, params: &Params) -> Result<Vec<Edge>, Error> {
        let step = Self::state(params)?.step;
        EDGES
            .iter()
            .filter(|(_, from, to)| Self::in_run(step, from) && Self::in_run(step, to))
            .map(|(id, from, to)| edge(id, from, to))
            .collect()
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(AmountAsPaid(Slug::new(AMOUNT_AS_PAID)?)),
            Box::new(ColumnsAgree(Slug::new(COLUMNS_AGREE)?, Slug::new(ROWS)?)),
            Box::new(NoRemovedColumn(
                Slug::new(NO_REMOVED_COLUMN)?,
                Slug::new("requests")?,
            )),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let mut state = Self::state(params)?;
        let opening = params.money(OPENING)?;
        let ready = ctx.marker("ready")?;
        let ledger = ActorId::new(LEDGER)?;
        ctx.state(&ledger, "empty", state.column.word(), ready)?;
        // The steps after the fill start with a full new column, and with the payment of the
        // second customer.
        let filled = state.step.has_minor() && state.step != Step::Expand;
        let mut rows = vec![
            ("open-1", BANK, OUR_WALLET, None),
            ("open-2", BANK, OTHER_WALLET, None),
        ];
        if filled {
            rows.push((THEIRS, OTHER_WALLET, MERCHANT, Some(state.amount)));
        }
        for (key, debit, credit, paid) in rows {
            let amount = Some(paid.unwrap_or(opening));
            let row = Row {
                key,
                debit,
                credit,
                paid,
                amount,
                minor: if filled { amount } else { None },
            };
            let note = grouped(Annotations::NONE, "opening")?;
            Self::insert(&mut state, ctx, row, note)?;
        }
        // When each customer pays, and when the job starts.
        let (theirs, ours, job) = match state.step {
            Step::Quiet => (None, Some(20), None),
            Step::InPlace => (Some(40), Some(60), Some((20, Ask::Convert))),
            Step::Expand => (Some(40), Some(60), Some((100, Ask::Fill))),
            Step::OldWriter => (None, Some(20), Some((60, Ask::Check))),
            Step::ContractEarly => (None, Some(40), Some((20, Ask::Drop))),
            Step::Contract => (Some(40), None, Some((20, Ask::Check))),
        };
        if let Some(at) = theirs {
            timer(ctx, V2, after(at)?, Msg::PayDue(Payer::Theirs))?;
        }
        if let Some(at) = ours {
            timer(ctx, APP, after(at)?, Msg::PayDue(Payer::Ours))?;
        }
        if let Some((at, ask)) = job {
            timer(ctx, JOB, after(at)?, Msg::JobDue(ask))?;
        }
        Ok(state)
    }

    fn handle(&self, state: &mut State, next: Next<Msg>, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let (data, msg) = match next {
            Next::Woke(w) => (w.data, None),
            Next::Delivered(d) => (d.data, Some(d.msg)),
            // The model declares no fault that makes a message or a step.
            _ => return Ok(()),
        };
        match (data, msg) {
            (Msg::PayDue(Payer::Ours), _) => Self::pay(state, ctx),
            (Msg::PayDue(Payer::Theirs), _) => Self::post(state, ctx, Payer::Theirs),
            (Msg::JobDue(ask), _) => Self::ask(state, ctx, ask),
            (Msg::Pay, _) => Self::post(state, ctx, Payer::Ours),
            (Msg::Post(post), Some(msg)) => Self::write(state, ctx, &post, msg),
            (Msg::Posted(Payer::Ours, balance), _) => {
                Self::answer(state, ctx, true)?;
                timer(ctx, V1, state.latency, Msg::BalanceDue(balance))
            }
            (Msg::Refused, _) => {
                Self::answer(state, ctx, false)?;
                timer(ctx, V1, state.latency, Msg::ReadDue)
            }
            (Msg::ReadDue, _) => {
                let note = ctx.marker("read-sent")?;
                let read = message(state, V1_TO_LEDGER, "read", Msg::Read)?.on_send(note);
                ctx.send(read).map(|_| ())
            }
            (Msg::Read, _) => {
                let balance = state.balance(OUR_WALLET)?;
                let reply = message(state, LEDGER_TO_V1, "balance", Msg::BalanceRead(balance))?
                    .amount(balance);
                ctx.send(reply).map(|_| ())
            }
            (Msg::BalanceRead(balance) | Msg::BalanceDue(balance), _) => {
                Self::send_balance(state, ctx, balance)
            }
            (Msg::Answered(done), _) => {
                Self::app_state(state, ctx, if done { "done" } else { "failed" })
            }
            (Msg::Asked(ask), Some(msg)) => Self::serve(state, ctx, ask, msg),
            (Msg::Replied(ask, count), _) => Self::replied(state, ctx, ask, count),
            (Msg::Balance | Msg::Posted(Payer::Theirs, _) | Msg::Post(_) | Msg::Asked(_), _) => {
                Ok(())
            }
        }
    }
}

impl SchemaMigration {
    /// `true` if the actor is in a run of this step.
    fn in_run(step: Step, actor: &str) -> bool {
        match actor {
            APP | V1 => step != Step::Contract,
            V2 | JOB => step != Step::Quiet,
            _ => true,
        }
    }
}
