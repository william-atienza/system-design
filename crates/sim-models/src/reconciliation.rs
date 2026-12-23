//! Reconciliation of the ledger against an external statement (P1-09, lesson G1). The last
//! control: it finds what the earlier defences missed, and says what kind of break it is.
//!
//! # The model
//!
//! The payments service collects `payments` payments from customers through an external
//! processor. The processor later pays the money to the service's bank account. For each
//! payment the service does two things at once: it sends `collect` to the processor, and it
//! sends `book` to its ledger. The booking is Dr `clearing`, Cr `merchant`: the
//! processor now owes the money. The reference of payment `n` is `in-n`.
//!
//! The processor records what it actually processed. At the cut-off (`cut-off`) it sends a
//! statement for day 1, and one `cut-off` later a statement for day 2. An item that it
//! processes before the cut-off has value date day 1. An item that it processes after the
//! cut-off has value date day 2. An item that it processes after the day-2 statement is on
//! no statement in this run.
//!
//! The reconciler reads each statement line against the payments service's register (the
//! references it issued) and the ledger.
//!
//! # Settlement
//!
//! The `settlement` parameter says how the processor pays, with a fee of `fee` per item:
//!
//! - **`net`** (default): one line per item. The amount on the line is the gross amount less
//!   the fee. The reconciler posts one entry: Dr `bank` (net), Dr `fees`
//!   (fee), Cr `clearing` (gross).
//! - **`gross`**: one line with the gross amount, and a separate `fee-line` for the fee. The
//!   fee line posts Dr `fees`, Cr `bank`.
//!
//! With `fee` at zero the two are the same.
//!
//! The fee of a duplicate is disputed money, so it is not a cost. It goes to `suspense` and not
//! to `fees`. In `net`, the break of the line covers it: the discrepancy is the gross
//! amount. In `gross`, the second fee line of a reference gets its own `duplicate` break, for
//! the amount of the fee (verify with SME).
//!
//! The fee of an `unmatched-reference` line still posts as a cost, in `fees`. This is a
//! simplification: that money also has no known owner (verify with SME).
//!
//! # Matching
//!
//! The reconciler matches on the reference first. Then it compares the amount, the currency
//! and the value date. The first rule that fits gives the result of a line:
//!
//! | Order | Rule | Break class | Money |
//! | --- | --- | --- | --- |
//! | 1 | The register has no such reference | `unmatched-reference` | parked in `suspense` |
//! | 2 | An earlier line already had this reference | `duplicate` | parked in `suspense` |
//! | 3 | The ledger has no booking | `missing-in-ledger` | parked in `suspense` |
//! | 4 | The amount or the currency differs | `amount-mismatch` | the line amount settles |
//! | 5 | The value date differs | `timing-difference` | settles; the break is cleared |
//! | 6 | All agree | none: the line is matched | settles |
//!
//! At each close, a booking with no statement line is `missing-in-statement`. A line that
//! arrives later is judged again: a day-2 line clears the break as a `timing-difference`. In
//! `gross` settlement, a settled item with no fee line is also `missing-in-statement`, for the
//! amount of the fee. A booking that arrives after its line moves the money from `suspense`
//! back to `clearing`.
//!
//! **Money tolerance is zero** in the fixed design. A line with a different currency posts
//! nothing, and stays a break.
//!
//! # Variants
//!
//! The `variant` parameter picks the design:
//!
//! - **`none`** (naive): no one reads the statement. Lines stay unread, and `clearing`
//!   never returns to zero.
//! - **`tolerance`** (naive): as `exact`, but an amount that differs by at most `tolerance`
//!   counts as matched. A small real break hides, and its difference stays in
//!   `clearing`.
//! - **`exact`** (the fix, default): zero tolerance.
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `payments` | `service` | Collects payments; holds the register of references |
//! | `ledger` | `ledger` | The journal |
//! | `processor` | `external` | Processes payments and sends the statement |
//! | `reconciler` | `service` | Matches lines and classifies breaks |
//! | `breaks` | `store` | The `breaks` table |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `payments-to-processor` | `payments` | `processor` | `collect` |
//! | `payments-to-ledger` | `payments` | `ledger` | `book` |
//! | `processor-to-reconciler` | `processor` | `reconciler` | `line`, `fee-line` |
//!
//! The key of a statement line is its value date and its place: `d1-1`, `d2-1`. The
//! reconciler reads a line with the same key once, so a statement that arrives twice is not a
//! duplicate payment.
//!
//! # State words and tables
//!
//! - `reconciler`: `waiting`, `processing` after the day-1 close, `done` after the day-2
//!   close. It stays `waiting` in `none`.
//! - `breaks` rows: key the reference (`in-1-2` for a second break of one reference,
//!   `in-1-fee` for a fee). A key that is too long is cut to the text limit, before its suffix.
//!   `status` is a short word for the break class ([`BreakClass::status`]).
//!   `discrepancy` is the money at issue.
//!   `resolution` is `open` or `cleared`. The table shows four rows. [`State::breaks`] holds
//!   all of them.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `variant` | choice | `exact` | `none`, `tolerance`, `exact` |
//! | `settlement` | choice | `net` | `net`, `gross` |
//! | `payments` | quantity, `payments` | 3 | 1 to 4 |
//! | `gap` | quantity, `milliseconds` | 100 | 1 to 100 |
//! | `amount` | money | 120.00 EUR | 1 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `fee` | money | 0 | 0 to 10^12 minor units; below `amount`, same currency |
//! | `tolerance` | money | 1.00 EUR | 0 to 10^12 minor units; `tolerance` only, same currency |
//! | `latency` | quantity, `milliseconds` | 20 | 1 to 100 |
//! | `cut-off` | quantity, `milliseconds` | 1,000 | 500 to 60,000 |
//!
//! The bounds keep every payment of a run with no fault on day 1.
//!
//! # Faults
//!
//! `drop`, `delay`, `duplicate` and `inject-message`. Each break class has a named fault, all
//! on the default run:
//!
//! | Break class | Fault |
//! | --- | --- |
//! | `missing-in-ledger` | `drop` on `payments-to-ledger` |
//! | `missing-in-statement` | `drop` on `payments-to-processor` |
//! | `amount-mismatch` | `inject-message` on `payments-to-processor`: `op` `amend`, `ref`, `amount` |
//! | `duplicate` | `duplicate` on `payments-to-processor` |
//! | `timing-difference` | `delay` on `payments-to-processor`, `by` 1,200 ms |
//! | `unmatched-reference` | `inject-message` on `payments-to-processor`: `op` `collect`, a new `ref`, `amount` |
//!
//! An injected `amend` changes what the processor takes for a reference. It has an effect
//! only before the statement line of that reference leaves. The processor refuses an injected
//! message with no reference or amount, or with an amount that is not above the fee or is
//! above 10^12 minor units. It refuses a `collect` in another currency. A message injected on
//! another edge has no effect.
//!
//! # Invariants
//!
//! - `lines-classified` ("Every statement line is matched or classified"): `measured` is the
//!   number of lines that arrived and are neither matched nor a break; `expected` is 0.
//! - `clearing-zero` ("Clearing and suspense accounts return to zero after settlement"):
//!   `measured` is the money left in `clearing` and `suspense` that no open break
//!   explains; `expected` is 0. A reference counts after the day-1 close or after its first
//!   principal line, whichever is first. With no break, the two accounts are zero.
//!
//! # Markers
//!
//! | Marker | On |
//! | --- | --- |
//! | `start` | the first `collect` |
//! | `booked` | the first ledger entry |
//! | `statement` | the first statement line sent |
//! | `unread` | a scene `marker` after the first line in `none` |
//! | `matched` | the first settlement entry of a matched line |
//! | `tolerated` | a scene `marker` after the first difference that the tolerance accepts |
//! | `suspense` | the first entry that parks money in `suspense` |
//! | `missing-in-ledger` | the first break of this class |
//! | `missing-in-statement` | the first break of this class |
//! | `amount-mismatch` | the first break of this class |
//! | `duplicate` | the first break of this class |
//! | `timing-difference` | the first break of this class |
//! | `unmatched-reference` | the first break of this class |
//! | `cleared` | a scene `marker` after the first break that is `cleared` |
//! | `table-full` | a scene `marker` when a fifth break does not fit in the table |
//! | `cut-off` | a scene `marker` at the day-1 close |
//! | `day-1-closed` | a scene `marker` after the breaks of the day-1 close |
//! | `next-statement` | a scene `marker` at the day-2 close |
//! | `done` | the reconciler's change to `done` |

use alloc::boxed::Box;
use alloc::collections::BTreeSet;
use alloc::format;
use alloc::string::{String, ToString};
use alloc::vec;
use alloc::vec::Vec;

use sim_core::ids::TEXT_MAX;
use sim_core::model::{
    Ctx, MAX_VISIBLE_ROWS, Message, Model, ParamError, ParamKind, ParamProblem, ParamSpec, Params,
    Status, Table, actor, edge,
};
use sim_core::trace::{Actor, Annotations, Edge, Fields, SendPayload, Side, Value};
use sim_core::{
    ActorId, Currency, Duration, EdgeId, Error, FaultKind, Invariant, Money, Next, Outcome, Slug,
    Text,
};

use crate::ledger::{AccountSpec, AccountType, Chart, Ledger, Leg};

/// The model's id.
pub const ID: &str = "reconciliation";

/// `none`, `tolerance` or `exact`.
pub const VARIANT: &str = "variant";
/// `net` or `gross`.
pub const SETTLEMENT: &str = "settlement";
/// How many payments the service collects.
pub const PAYMENTS: &str = "payments";
/// Time between two payments.
pub const GAP: &str = "gap";
/// The gross amount of each payment.
pub const AMOUNT: &str = "amount";
/// The processor's fee for each item.
pub const FEE: &str = "fee";
/// The largest difference the `tolerance` variant accepts.
pub const TOLERANCE: &str = "tolerance";
/// One-way latency of every edge.
pub const LATENCY: &str = "latency";
/// When the day ends for the statement.
pub const CUT_OFF: &str = "cut-off";

/// The id of the "Every statement line is matched or classified" invariant.
pub const LINES_CLASSIFIED: &str = "lines-classified";
/// The id of the "Clearing and suspense accounts return to zero after settlement" invariant.
pub const CLEARING_ZERO: &str = "clearing-zero";

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "start",
    "booked",
    "statement",
    "unread",
    "matched",
    "tolerated",
    "suspense",
    "missing-in-ledger",
    "missing-in-statement",
    "amount-mismatch",
    "duplicate",
    "timing-difference",
    "unmatched-reference",
    "cleared",
    "table-full",
    "cut-off",
    "day-1-closed",
    "next-statement",
    "done",
];

const SERVICE: &str = "payments";
const LEDGER: &str = "ledger";
const PROCESSOR: &str = "processor";
const RECONCILER: &str = "reconciler";
const BREAKS: &str = "breaks";

const PAYMENTS_TO_PROCESSOR: &str = "payments-to-processor";
const PAYMENTS_TO_LEDGER: &str = "payments-to-ledger";
const PROCESSOR_TO_RECONCILER: &str = "processor-to-reconciler";

const SETTLEMENT_BANK: &str = "bank";
const CLEARING: &str = "clearing";
const WALLET: &str = "merchant";
const SUSPENSE: &str = "suspense";
const FEE_EXPENSE: &str = "fees";

/// The model's chart of accounts, all in the currency of `amount`.
const ACCOUNTS: &[AccountSpec] = &[
    AccountSpec {
        id: SETTLEMENT_BANK,
        kind: AccountType::Asset,
    },
    AccountSpec {
        id: CLEARING,
        kind: AccountType::Asset,
    },
    AccountSpec {
        id: WALLET,
        kind: AccountType::Liability,
    },
    AccountSpec {
        id: SUSPENSE,
        kind: AccountType::Liability,
    },
    AccountSpec {
        id: FEE_EXPENSE,
        kind: AccountType::Expense,
    },
];

const CURRENCIES: &[&str] = &["EUR", "PHP", "JPY", "KWD"];
/// The largest amount a parameter or an injected message may carry, in minor units.
const MAX_MINOR: i128 = 1_000_000_000_000;

const fn quantity(
    name: &'static str,
    unit: &'static str,
    min: i128,
    max: i128,
    default: i128,
) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Quantity {
            unit,
            min,
            max,
            default,
        },
    }
}

const fn money(name: &'static str, min: i128, default: i128) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Money {
            currencies: CURRENCIES,
            min,
            max: MAX_MINOR,
            default,
        },
    }
}

const PARAMS: &[ParamSpec] = &[
    ParamSpec {
        name: VARIANT,
        kind: ParamKind::Choice {
            options: &["none", "tolerance", "exact"],
            default: "exact",
        },
    },
    ParamSpec {
        name: SETTLEMENT,
        kind: ParamKind::Choice {
            options: &["net", "gross"],
            default: "net",
        },
    },
    // At most four, so that one fault on every payment fills the table and no more.
    quantity(PAYMENTS, "payments", 1, 4, 3),
    quantity(GAP, "milliseconds", 1, 100, 100),
    money(AMOUNT, 1, 12_000),
    money(FEE, 0, 0),
    money(TOLERANCE, 0, 100),
    quantity(LATENCY, "milliseconds", 1, 100, 20),
    quantity(CUT_OFF, "milliseconds", 500, 60_000, 1_000),
];

/// The position of `fee` and `tolerance` in [`PARAMS`], for their cross-parameter checks.
const FEE_INDEX: u8 = 5;
const TOLERANCE_INDEX: u8 = 6;

const FAULTS: &[FaultKind] = &[
    FaultKind::Drop,
    FaultKind::Delay,
    FaultKind::Duplicate,
    FaultKind::InjectMessage,
];

/// The reconciliation model (lesson G1).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Reconciliation;

/// Which design reads the statement.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Variant {
    /// No one reads it (naive).
    None,
    /// Small differences count as matched (naive).
    Tolerance,
    /// Zero tolerance (the fix).
    Exact,
}

/// The class of a break.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum BreakClass {
    /// The statement has it and the ledger does not.
    MissingInLedger,
    /// The ledger has it and the statement does not.
    MissingInStatement,
    /// The amount or the currency differs.
    AmountMismatch,
    /// The statement has the reference twice.
    Duplicate,
    /// The value date differs: the item crossed the cut-off.
    TimingDifference,
    /// No one issued the reference.
    UnmatchedReference,
}

impl BreakClass {
    /// Every class.
    pub const ALL: [Self; 6] = [
        Self::MissingInLedger,
        Self::MissingInStatement,
        Self::AmountMismatch,
        Self::Duplicate,
        Self::TimingDifference,
        Self::UnmatchedReference,
    ];

    /// The `status` of a row in the `breaks` table: a word that fits the column at every scale.
    #[must_use]
    pub const fn status(self) -> &'static str {
        match self {
            Self::MissingInLedger => "no-entry",
            Self::MissingInStatement => "no-line",
            Self::AmountMismatch => "amount",
            Self::Duplicate => "twice",
            Self::TimingDifference => "late",
            Self::UnmatchedReference => "no-match",
        }
    }

    /// The name of the class, and of its marker.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::MissingInLedger => "missing-in-ledger",
            Self::MissingInStatement => "missing-in-statement",
            Self::AmountMismatch => "amount-mismatch",
            Self::Duplicate => "duplicate",
            Self::TimingDifference => "timing-difference",
            Self::UnmatchedReference => "unmatched-reference",
        }
    }
}

/// One break.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Break {
    /// The row key: the reference, with a suffix for a second break of it.
    pub key: String,
    /// The reference of the payment.
    pub reference: String,
    /// What kind of break it is.
    pub class: BreakClass,
    /// The money at issue.
    pub discrepancy: Money,
    /// `true` until the money and the records agree.
    pub open: bool,
    /// `true` for the break of a fee line: it did not arrive, or it arrived twice.
    pub fee: bool,
}

/// One line of the statement.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Line {
    /// The value date and the place in that statement.
    pub key: String,
    /// The reference the processor gives.
    pub reference: String,
    /// What the line says, net of the fee in `net` settlement.
    pub amount: Money,
    /// The fee that the line holds back (`net`), else zero.
    pub held_fee: Money,
    /// The value date: day 1 or day 2.
    pub day: u8,
    /// `true` for a fee line.
    pub is_fee: bool,
}

/// One payment the service issued.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Item {
    reference: String,
    /// The ledger has its booking.
    booked: bool,
    /// The first principal line with this reference: its gross amount and value date.
    line: Option<(Money, u8)>,
    /// A fee line arrived for it.
    fee_line: bool,
}

/// One item the processor processed.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Processed {
    reference: String,
    amount: Money,
    day: u8,
    sent: bool,
}

/// What travels on messages and timers.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Msg {
    /// The payments service's timer: time to collect a payment.
    Due {
        /// Which payment, from 1.
        payment: u32,
    },
    /// The processor takes a payment.
    Collect {
        /// The reference.
        reference: String,
    },
    /// The ledger books a payment.
    Book {
        /// The reference.
        reference: String,
    },
    /// The processor's timer: send the statement of a day.
    StatementDue {
        /// The day.
        day: u8,
    },
    /// A statement line on its way.
    Line(Line),
    /// The reconciler's timer: close a day.
    Close {
        /// The day.
        day: u8,
    },
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    variant: Variant,
    gross: bool,
    payments: u32,
    amount: Money,
    fee: Money,
    tolerance: Money,
    latency: Duration,
    cut_off: Duration,
    ledger: Ledger,
    register: Vec<Item>,
    processed: Vec<Processed>,
    /// Injected amounts for references the processor has not processed yet.
    amendments: Vec<(String, Money)>,
    /// Keys of the lines that arrived, and of those that are matched or a break.
    received: BTreeSet<String>,
    handled: BTreeSet<String>,
    /// References that a principal line named.
    seen: BTreeSet<String>,
    closed: bool,
    reconciler: Status,
    table: Table,
    breaks: Vec<Break>,
}

impl State {
    /// The design this run used.
    #[must_use]
    pub const fn variant(&self) -> Variant {
        self.variant
    }

    /// The reconciler's state word.
    #[must_use]
    pub fn reconciler_state(&self) -> &str {
        self.reconciler.get()
    }

    /// The journal.
    #[must_use]
    pub const fn ledger(&self) -> &Ledger {
        &self.ledger
    }

    /// The `breaks` table: at most four rows.
    #[must_use]
    pub const fn table(&self) -> &Table {
        &self.table
    }

    /// Every break, in the order it was found.
    #[must_use]
    pub fn breaks(&self) -> &[Break] {
        &self.breaks
    }

    /// Number of statement lines that arrived, repeats not counted.
    #[must_use]
    pub fn lines_received(&self) -> usize {
        self.received.len()
    }

    /// Debits less credits of `account` for `reference`, or for all references.
    fn net_debit(&self, account: &str, reference: Option<&str>) -> Result<Money, Error> {
        let mut sum = Money::zero(self.amount.currency());
        for l in self.ledger.lines().iter().filter(|l| {
            l.account.as_str() == account && reference.is_none_or(|r| l.transfer.as_str() == r)
        }) {
            sum = match l.side {
                Side::Dr => sum.checked_add(l.amount)?,
                Side::Cr => sum.checked_sub(l.amount)?,
            };
        }
        Ok(sum)
    }

    /// The money in `clearing` and `suspense` that no open break explains.
    fn unexplained(&self) -> Result<Money, Error> {
        let mut references: BTreeSet<&str> = self.seen.iter().map(String::as_str).collect();
        if self.closed {
            references.extend(
                self.register
                    .iter()
                    .filter(|i| i.booked)
                    .map(|i| i.reference.as_str()),
            );
        }
        let mut total = Money::zero(self.amount.currency());
        for r in references {
            if self.breaks.iter().any(|b| b.open && b.reference == r) {
                continue;
            }
            for account in [CLEARING, SUSPENSE] {
                total = total.checked_add(self.net_debit(account, Some(r))?.checked_abs()?)?;
            }
        }
        Ok(total)
    }
}

struct LinesClassified(Slug);

impl Invariant<State> for LinesClassified {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let open = state.received.difference(&state.handled).count();
        Outcome::quantity(
            i128::try_from(open).map_err(|_| Error::AmountOverflow)?,
            0,
            Slug::new("lines")?,
        )
    }
}

struct ClearingZero(Slug);

impl Invariant<State> for ClearingZero {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        Outcome::new(state.unexplained()?, Money::zero(state.amount.currency()))
    }
}

fn word(text: &str) -> Result<Value, Error> {
    Ok(Value::Text(Text::new(text)?))
}

/// `base` with `suffix`. The base is cut if the two together are too long for a key: an injected
/// reference can have the full length of a text.
fn suffixed(base: &str, suffix: &str) -> String {
    let room = TEXT_MAX.saturating_sub(suffix.chars().count());
    let mut key: String = base.chars().take(room).collect();
    key.push_str(suffix);
    key
}

fn bad_param(index: u8) -> Error {
    Error::Param(ParamError {
        index,
        problem: ParamProblem::OutOfRange,
    })
}

/// `money`, in the run's currency. A zero amount counts in any currency.
fn in_currency(money: Money, currency: Currency, index: u8) -> Result<Money, Error> {
    if money.is_zero() {
        Ok(Money::zero(currency))
    } else if money.currency() == currency {
        Ok(money)
    } else {
        Err(bad_param(index))
    }
}

impl Reconciliation {
    /// The state before anything happens, from the parameters.
    fn state(params: &Params) -> Result<State, Error> {
        let variant = match params.choice(VARIANT)? {
            "none" => Variant::None,
            "tolerance" => Variant::Tolerance,
            _ => Variant::Exact,
        };
        let amount = params.money(AMOUNT)?;
        let currency = amount.currency();
        let fee = in_currency(params.money(FEE)?, currency, FEE_INDEX)?;
        if fee.checked_cmp(amount)?.is_ge() {
            return Err(bad_param(FEE_INDEX));
        }
        let tolerance = if variant == Variant::Tolerance {
            in_currency(params.money(TOLERANCE)?, currency, TOLERANCE_INDEX)?
        } else {
            Money::zero(currency)
        };
        let payments =
            u32::try_from(params.quantity(PAYMENTS)?).map_err(|_| Error::AmountOverflow)?;
        Ok(State {
            variant,
            gross: params.choice(SETTLEMENT)? == "gross",
            payments,
            amount,
            fee,
            tolerance,
            latency: params.duration(LATENCY)?,
            cut_off: params.duration(CUT_OFF)?,
            ledger: Ledger::new(ActorId::new(LEDGER)?, Chart::new(ACCOUNTS, currency)?),
            register: (1..=payments)
                .map(|n| Item {
                    reference: format!("in-{n}"),
                    booked: false,
                    line: None,
                    fee_line: false,
                })
                .collect(),
            processed: Vec::new(),
            amendments: Vec::new(),
            received: BTreeSet::new(),
            handled: BTreeSet::new(),
            seen: BTreeSet::new(),
            closed: false,
            reconciler: Status::new(ActorId::new(RECONCILER)?, "waiting")?,
            table: Table::new(ActorId::new(BREAKS)?, BREAKS)?,
            breaks: Vec::new(),
        })
    }

    fn message(
        state: &State,
        edge: &str,
        op: &str,
        reference: &str,
        amount: Money,
        data: Msg,
    ) -> Result<Message<Msg>, Error> {
        Ok(Message::new(EdgeId::new(edge)?, Slug::new(op)?, data)
            .latency(state.latency)
            .reference(Text::new(reference)?)
            .amount(amount))
    }

    /// Posts `legs` as one entry for `reference`. A leg of zero is left out.
    fn post(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        reference: &str,
        legs: &[(Side, &str, Money)],
        marker: Option<&str>,
    ) -> Result<(), Error> {
        let mut set = Vec::new();
        for (side, account, amount) in legs {
            if amount.is_zero() {
                continue;
            }
            set.push(match side {
                Side::Dr => Leg::debit(account, *amount)?,
                Side::Cr => Leg::credit(account, *amount)?,
            });
        }
        // Every set comes from positive amounts whose two sides add up, so it balances.
        let balanced = state
            .ledger
            .check(&set)
            .map_err(|_| Error::AmountOverflow)?;
        let note = match marker {
            Some(m) => ctx.marker(m)?,
            None => Annotations::NONE,
        };
        state.ledger.commit(ctx, reference, balanced, note)?;
        Ok(())
    }

    // ---- The payments service, the ledger and the processor ----

    fn collect(state: &State, ctx: &mut Ctx<Msg>, payment: u32) -> Result<(), Error> {
        let reference = format!("in-{payment}");
        let start = ctx.marker("start")?;
        let data = Msg::Collect {
            reference: reference.clone(),
        };
        let collect = Self::message(
            state,
            PAYMENTS_TO_PROCESSOR,
            "collect",
            &reference,
            state.amount,
            data,
        )?;
        ctx.send(collect.on_send(start))?;
        let data = Msg::Book {
            reference: reference.clone(),
        };
        let book = Self::message(
            state,
            PAYMENTS_TO_LEDGER,
            "book",
            &reference,
            state.amount,
            data,
        )?;
        ctx.send(book).map(|_| ())
    }

    /// The processor takes a payment. It does not look for a reference it took before.
    fn process(state: &mut State, ctx: &Ctx<Msg>, reference: String, amount: Money) {
        let now = ctx.now().as_millis();
        let day = if now < state.cut_off.as_millis() {
            1
        } else {
            2
        };
        let amount = match state.amendments.iter().position(|(r, _)| *r == reference) {
            Some(n) => state.amendments.remove(n).1,
            None => amount,
        };
        state.processed.push(Processed {
            reference,
            amount,
            day,
            sent: false,
        });
    }

    /// A message that a fault put on the wire. Only what reaches the processor counts.
    fn forged(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        edge: &str,
        payload: SendPayload,
    ) -> Result<(), Error> {
        if edge != PAYMENTS_TO_PROCESSOR {
            return Ok(());
        }
        let (Some(reference), Some(wire)) = (payload.reference, payload.amount) else {
            return Ok(());
        };
        let amount = Money::from_wire(wire)?;
        if amount.is_negative() || amount.minor() > MAX_MINOR || amount.minor() <= state.fee.minor()
        {
            return Ok(());
        }
        let reference = reference.as_str().to_string();
        match payload.op.as_str() {
            "collect" if amount.currency() == state.amount.currency() => {
                Self::process(state, ctx, reference, amount);
                Ok(())
            }
            "amend" => {
                match state
                    .processed
                    .iter_mut()
                    .find(|p| p.reference == reference)
                {
                    Some(p) if !p.sent => p.amount = amount,
                    Some(_) => {}
                    None => state.amendments.push((reference, amount)),
                }
                Ok(())
            }
            _ => Ok(()),
        }
    }

    /// Sends the lines of `day` that the processor has not sent.
    fn statement(state: &mut State, ctx: &mut Ctx<Msg>, day: u8) -> Result<(), Error> {
        let mut lines = Vec::new();
        for p in state.processed.iter_mut().filter(|p| !p.sent) {
            if p.day > day {
                continue;
            }
            p.sent = true;
            lines.push((p.reference.clone(), p.amount, p.day));
        }
        let zero = Money::zero(state.amount.currency());
        let mut place = 0_u32;
        for (reference, amount, value_day) in lines {
            let same = amount.currency() == state.fee.currency();
            let (shown, held) = if state.gross || !same {
                (amount, zero)
            } else {
                (amount.checked_sub(state.fee)?, state.fee)
            };
            let mut parts = vec![(shown, held, false)];
            if state.gross && !state.fee.is_zero() && same {
                parts.push((state.fee, zero, true));
            }
            for (shown, held, is_fee) in parts {
                place = place.checked_add(1).ok_or(Error::CounterOverflow)?;
                let line = Line {
                    key: format!("d{value_day}-{place}"),
                    reference: reference.clone(),
                    amount: shown,
                    held_fee: held,
                    day: value_day,
                    is_fee,
                };
                let op = if is_fee { "fee-line" } else { "line" };
                let key = Text::new(&line.key)?;
                let marker = ctx.marker("statement")?;
                let msg = Self::message(
                    state,
                    PROCESSOR_TO_RECONCILER,
                    op,
                    &reference,
                    shown,
                    Msg::Line(line),
                )?;
                ctx.send(msg.key(key).on_send(marker))?;
            }
        }
        Ok(())
    }

    /// The ledger books a payment, once.
    fn book(state: &mut State, ctx: &mut Ctx<Msg>, reference: &str) -> Result<(), Error> {
        let Some(item) = state.register.iter_mut().find(|i| i.reference == reference) else {
            return Ok(());
        };
        if item.booked {
            return Ok(());
        }
        item.booked = true;
        let line = item.line;
        let amount = state.amount;
        Self::post(
            state,
            ctx,
            reference,
            &[(Side::Dr, CLEARING, amount), (Side::Cr, WALLET, amount)],
            Some("booked"),
        )?;
        if state.variant == Variant::None {
            return Ok(());
        }
        match line {
            // Its line came first and the money waits in suspense: put it where it belongs.
            Some((gross, day)) => {
                if gross.currency() == amount.currency() {
                    let matched = Self::judge(state, gross, day)?.is_none();
                    Self::post(
                        state,
                        ctx,
                        reference,
                        &[(Side::Dr, SUSPENSE, gross), (Side::Cr, CLEARING, gross)],
                        matched.then_some("matched"),
                    )?;
                }
                Self::rejudge(state, ctx, reference, gross, day)
            }
            None if state.closed => Self::add_break(
                state,
                ctx,
                reference,
                BreakClass::MissingInStatement,
                amount,
                false,
            ),
            None => Ok(()),
        }
    }

    // ---- The reconciler ----

    /// The result of matching a line that has a booking: the break it leaves, if any, with
    /// its money and whether it is open.
    fn judge(
        state: &State,
        gross: Money,
        day: u8,
    ) -> Result<Option<(BreakClass, Money, bool)>, Error> {
        if gross.currency() != state.amount.currency() {
            return Ok(Some((BreakClass::AmountMismatch, state.amount, true)));
        }
        let difference = gross.checked_sub(state.amount)?.checked_abs()?;
        if difference.checked_cmp(state.tolerance)?.is_gt() {
            return Ok(Some((BreakClass::AmountMismatch, difference, true)));
        }
        if day != 1 {
            return Ok(Some((BreakClass::TimingDifference, state.amount, false)));
        }
        Ok(None)
    }

    fn line(state: &mut State, ctx: &mut Ctx<Msg>, line: &Line) -> Result<(), Error> {
        if !state.received.insert(line.key.clone()) {
            return Ok(());
        }
        if !line.is_fee {
            state.seen.insert(line.reference.clone());
        }
        if state.variant == Variant::None {
            ctx.record_marker(Some(ActorId::new(RECONCILER)?), "unread")?;
            return Ok(());
        }
        state.handled.insert(line.key.clone());
        let reference = line.reference.as_str();
        let currency = state.amount.currency();
        let same = line.amount.currency() == currency;
        if line.is_fee {
            return Self::fee_line(state, ctx, reference, line.amount, same);
        }
        let gross = line.amount.checked_add(if same {
            line.held_fee
        } else {
            Money::zero(line.amount.currency())
        })?;
        let item = state.register.iter_mut().find(|i| i.reference == reference);
        let (class, booked) = match item {
            None => (Some(BreakClass::UnmatchedReference), false),
            Some(i) if i.line.is_some() => (Some(BreakClass::Duplicate), false),
            Some(i) => {
                i.line = Some((gross, line.day));
                if i.booked {
                    (None, true)
                } else {
                    (Some(BreakClass::MissingInLedger), false)
                }
            }
        };
        if same {
            let (account, marker) = if booked {
                // A marker names a matched line only if the line is matched.
                let matched = Self::judge(state, gross, line.day)?.is_none();
                (CLEARING, matched.then_some("matched"))
            } else {
                (SUSPENSE, Some("suspense"))
            };
            // The money reaches the bank, less the fee that the line holds back.
            let fee_account = if class == Some(BreakClass::Duplicate) {
                SUSPENSE
            } else {
                FEE_EXPENSE
            };
            let legs = [
                (Side::Dr, SETTLEMENT_BANK, line.amount),
                (Side::Dr, fee_account, line.held_fee),
                (Side::Cr, account, gross),
            ];
            Self::post(state, ctx, reference, &legs, marker)?;
        }
        match class {
            Some(class) => Self::add_break(state, ctx, reference, class, gross, false),
            None => Self::rejudge(state, ctx, reference, gross, line.day),
        }
    }

    fn fee_line(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        reference: &str,
        fee: Money,
        same: bool,
    ) -> Result<(), Error> {
        // An earlier fee line already had this reference: the processor charged the fee again.
        let duplicate = state
            .register
            .iter_mut()
            .find(|i| i.reference == reference)
            .is_some_and(|i| core::mem::replace(&mut i.fee_line, true));
        if same {
            let (account, marker) = if duplicate {
                (SUSPENSE, Some("suspense"))
            } else {
                (FEE_EXPENSE, None)
            };
            let legs = [(Side::Dr, account, fee), (Side::Cr, SETTLEMENT_BANK, fee)];
            Self::post(state, ctx, reference, &legs, marker)?;
        }
        if duplicate {
            return Self::add_break(state, ctx, reference, BreakClass::Duplicate, fee, true);
        }
        let late = state
            .breaks
            .iter()
            .position(|b| b.open && b.fee && b.reference == reference);
        match late {
            Some(n) => Self::change_break(state, ctx, n, BreakClass::MissingInStatement, false),
            None => Ok(()),
        }
    }

    /// Judges the line of a booked payment. An open "missing" break of the payment changes to
    /// the result; otherwise a new break starts.
    fn rejudge(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        reference: &str,
        gross: Money,
        day: u8,
    ) -> Result<(), Error> {
        let result = Self::judge(state, gross, day)?;
        if result.is_none() && gross != state.amount {
            ctx.record_marker(Some(ActorId::new(RECONCILER)?), "tolerated")?;
        }
        let missing = state.breaks.iter().position(|b| {
            b.open
                && !b.fee
                && b.reference == reference
                && matches!(
                    b.class,
                    BreakClass::MissingInLedger | BreakClass::MissingInStatement
                )
        });
        match (missing, result) {
            (Some(n), Some((class, discrepancy, open))) => {
                if let Some(b) = state.breaks.get_mut(n) {
                    b.discrepancy = discrepancy;
                }
                Self::change_break(state, ctx, n, class, open)
            }
            (Some(n), None) => {
                let Some(class) = state.breaks.get(n).map(|b| b.class) else {
                    return Ok(());
                };
                Self::change_break(state, ctx, n, class, false)
            }
            (None, Some((class, discrepancy, open))) => {
                Self::insert_break(state, ctx, reference, class, discrepancy, open, false)
            }
            (None, None) => Ok(()),
        }
    }

    /// A new open break, for `money`.
    fn add_break(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        reference: &str,
        class: BreakClass,
        money: Money,
        fee: bool,
    ) -> Result<(), Error> {
        Self::insert_break(state, ctx, reference, class, money, true, fee)
    }

    fn insert_break(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        reference: &str,
        class: BreakClass,
        discrepancy: Money,
        open: bool,
        fee: bool,
    ) -> Result<(), Error> {
        let earlier = state
            .breaks
            .iter()
            .filter(|b| b.reference == reference && !b.fee)
            .count();
        let key = if fee {
            suffixed(reference, "-fee")
        } else if earlier == 0 {
            reference.to_string()
        } else {
            suffixed(reference, &format!("-{}", earlier.saturating_add(1)))
        };
        // An injected reference can spell a key that is taken, and a cut key can be taken too.
        let taken = |key: &str| state.breaks.iter().any(|b| b.key == key);
        let mut unique = key.clone();
        let mut n = state.breaks.len();
        while taken(&unique) {
            unique = suffixed(&key, &format!("-{n}"));
            n = n.saturating_add(1);
        }
        let key = unique;
        state.breaks.push(Break {
            key: key.clone(),
            reference: reference.to_string(),
            class,
            discrepancy,
            open,
            fee,
        });
        if state.table.len() >= MAX_VISIBLE_ROWS {
            ctx.record_marker(Some(ActorId::new(BREAKS)?), "table-full")?;
            return Ok(());
        }
        let mut row = Fields::new();
        row.insert(Slug::new("status")?, word(class.status())?)?;
        row.insert(
            Slug::new("discrepancy")?,
            Value::Money(discrepancy.to_wire()),
        )?;
        row.insert(
            Slug::new("resolution")?,
            word(if open { "open" } else { "cleared" })?,
        )?;
        let marker = ctx.marker(class.as_str())?;
        state.table.insert(ctx, &key, row, marker)?;
        Self::note_cleared(ctx, open)
    }

    /// Changes the class or the resolution of break `n`.
    fn change_break(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        n: usize,
        class: BreakClass,
        open: bool,
    ) -> Result<(), Error> {
        let Some(b) = state.breaks.get_mut(n) else {
            return Ok(());
        };
        b.class = class;
        b.open = open;
        let (key, discrepancy) = (b.key.clone(), b.discrepancy);
        if state.table.get(&key).is_none() {
            return Ok(());
        }
        let marker = ctx.marker(class.as_str())?;
        let set = [
            ("status", word(class.status())?),
            ("discrepancy", Value::Money(discrepancy.to_wire())),
            ("resolution", word(if open { "open" } else { "cleared" })?),
        ];
        state.table.update(ctx, &key, &set, marker)?;
        Self::note_cleared(ctx, open)
    }

    fn note_cleared(ctx: &mut Ctx<Msg>, open: bool) -> Result<(), Error> {
        if !open {
            ctx.record_marker(Some(ActorId::new(BREAKS)?), "cleared")?;
        }
        Ok(())
    }

    /// Closes `day`: what the ledger expects and no statement showed is a break.
    fn close(state: &mut State, ctx: &mut Ctx<Msg>, day: u8) -> Result<(), Error> {
        state.closed = true;
        ctx.record_marker(
            Some(ActorId::new(RECONCILER)?),
            if day == 1 {
                "cut-off"
            } else {
                "next-statement"
            },
        )?;
        if state.variant == Variant::None {
            return Ok(());
        }
        for n in 0..state.register.len() {
            let Some(item) = state.register.get(n).filter(|i| i.booked) else {
                continue;
            };
            let reference = item.reference.clone();
            let (has_line, has_fee) = (item.line.is_some(), item.fee_line);
            let known = |fee: bool| {
                state
                    .breaks
                    .iter()
                    .any(|b| b.fee == fee && b.reference == reference && (b.open || fee))
            };
            let class = BreakClass::MissingInStatement;
            if !has_line && !known(false) {
                let amount = state.amount;
                Self::add_break(state, ctx, &reference, class, amount, false)?;
            } else if has_line && !has_fee && state.gross && !state.fee.is_zero() && !known(true) {
                let fee = state.fee;
                Self::add_break(state, ctx, &reference, class, fee, true)?;
            }
        }
        if day == 1 {
            state.reconciler.set(ctx, "processing", Annotations::NONE)?;
            ctx.record_marker(Some(ActorId::new(RECONCILER)?), "day-1-closed")?;
        } else {
            let done = ctx.marker("done")?;
            state.reconciler.set(ctx, "done", done)?;
        }
        Ok(())
    }
}

impl Model for Reconciliation {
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
            actor(SERVICE, "service")?,
            actor(LEDGER, "ledger")?,
            actor(PROCESSOR, "external")?,
            actor(RECONCILER, "service")?,
            actor(BREAKS, "store")?,
        ])
    }

    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        Ok(vec![
            edge(PAYMENTS_TO_PROCESSOR, SERVICE, PROCESSOR)?,
            edge(PAYMENTS_TO_LEDGER, SERVICE, LEDGER)?,
            edge(PROCESSOR_TO_RECONCILER, PROCESSOR, RECONCILER)?,
        ])
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(LinesClassified(Slug::new(LINES_CLASSIFIED)?)),
            Box::new(ClearingZero(Slug::new(CLEARING_ZERO)?)),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let state = Self::state(params)?;
        let gap = params.duration(GAP)?.as_millis();
        for payment in 1..=state.payments {
            let after = gap
                .checked_mul(u64::from(payment.saturating_sub(1)))
                .ok_or(Error::TimeOverflow)?;
            ctx.set_timer(
                ActorId::new(SERVICE)?,
                Duration::from_millis(after)?,
                Msg::Due { payment },
            )?;
        }
        let cut_off = state.cut_off.as_millis();
        let transit = state.latency.as_millis().saturating_mul(2);
        for day in [1_u8, 2] {
            let end = cut_off
                .checked_mul(u64::from(day))
                .ok_or(Error::TimeOverflow)?;
            ctx.set_timer(
                ActorId::new(PROCESSOR)?,
                Duration::from_millis(end)?,
                Msg::StatementDue { day },
            )?;
            // The close waits for the lines: they take one latency.
            let close = end.checked_add(transit).ok_or(Error::TimeOverflow)?;
            ctx.set_timer(
                ActorId::new(RECONCILER)?,
                Duration::from_millis(close)?,
                Msg::Close { day },
            )?;
        }
        Ok(state)
    }

    fn handle(&self, state: &mut State, next: Next<Msg>, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let data = match next {
            Next::Woke(w) => w.data,
            Next::Delivered(d) => d.data,
            Next::Forged(f) => return Self::forged(state, ctx, f.edge.as_str(), f.payload),
            // None of `concurrent-pair` or the rail faults.
            _ => return Ok(()),
        };
        match data {
            Msg::Due { payment } => Self::collect(state, ctx, payment),
            Msg::Collect { reference } => {
                let amount = state.amount;
                Self::process(state, ctx, reference, amount);
                Ok(())
            }
            Msg::Book { reference } => Self::book(state, ctx, &reference),
            Msg::StatementDue { day } => Self::statement(state, ctx, day),
            Msg::Line(line) => Self::line(state, ctx, &line),
            Msg::Close { day } => Self::close(state, ctx, day),
        }
    }
}
