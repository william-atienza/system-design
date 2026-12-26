//! Holds, authorisations and available balance (P1-39 slice B5, lesson B5): a hotel authorises
//! an amount, and captures it later. With no hold, a transfer spends the same money (MF-12).
//! With a hold that the capture cannot find, the money stays blocked (MF-24).
//!
//! # The model
//!
//! One customer has one debit account with `opening`. The merchant authorises `authorised`
//! (`auth-1`). When it is approved, the merchant waits for `capture-after` and then sends a
//! capture of `captured` (`ending` = `capture`), or a reversal (`ending` = `reversal`). At
//! `transfer-after` the customer sends `transfer` from the app (`tr-1`). Zero is no transfer.
//!
//! The account ledger is the one **balance authority**: each check and its write are one database
//! transaction there. It keeps three values apart:
//!
//! - **ledger balance**: the sum of the postings. An authorisation does not change it.
//! - **held**: the sum of the holds with the status `held`.
//! - **available**: the ledger balance minus held. It is calculated, not stored.
//!
//! The `design` parameter picks how the authorisation keeps its promise:
//!
//! - **`no-hold`** (naive): the authorisation service reads the available balance and compares. The
//!   ledger writes nothing, so the next check does not know about the authorisation.
//! - **`hold-amount`**: the ledger writes a hold. A capture looks for an open hold with **the same
//!   amount**. If there is none, the capture is posted and the hold stays. No sweeper runs.
//! - **`hold-reference`** (the fix, default): a capture finds its hold by the authorisation
//!   reference. The hold has an expiry time, `hold-for` after it is written. The hold sweeper then
//!   releases it.
//!
//! A transfer is safe in each design: the ledger checks the available balance and posts in one
//! transaction. The authorisation is the check that has no write.
//!
//! The ledger posts each capture, also with no open hold and also when the balance is too low: the
//! bank approved the payment. So "available is never negative" is a rule for the bank's own
//! channels and not a guarantee.
//!
//! A reversal goes with its reference through the authorisation service in each design. The
//! ledger releases the hold at once.
//!
//! # Simplifications
//!
//! One capture for one authorisation: no part capture, no increase of the authorisation. One debit
//! account, with no overdraft. One currency. One balance authority: often the card processor has a
//! balance too. A hold is a row and not a posting; some core systems write a memo entry. Time is
//! short: the defaults show one day as 400 ms, so `hold-for` is 7 days, as an example. The scheme
//! and the merchant type set the real time. No sender tries again, except the sweeper. The capture
//! has no answer.
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `app` | `client` | The mobile app: sends the transfer |
//! | `merchant` | `client` | The hotel: authorises, then captures or reverses |
//! | `processor` | `external` | The card processor: passes the messages on |
//! | `authorisation` | `service` | The authorisation service of the bank |
//! | `ledger` | `store` | The account ledger, table `account` |
//! | `sweeper` | `service` | The hold sweeper; only in `hold-reference` |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `merchant-to-processor` | `merchant` | `processor` | `authorise`, `capture`, `reverse` |
//! | `processor-to-merchant` | `processor` | `merchant` | `approved`, `declined` |
//! | `processor-to-authorisation` | `processor` | `authorisation` | `authorise`, `reverse` |
//! | `authorisation-to-processor` | `authorisation` | `processor` | `approved`, `declined` |
//! | `authorisation-to-ledger` | `authorisation` | `ledger` | `read-balance` (`no-hold`), `hold`, `release`, `transfer` |
//! | `ledger-to-authorisation` | `ledger` | `authorisation` | `balance` (`no-hold`), `held`, `posted`, `refused` |
//! | `processor-to-ledger` | `processor` | `ledger` | `capture` |
//! | `app-to-authorisation` | `app` | `authorisation` | `transfer` |
//! | `authorisation-to-app` | `authorisation` | `app` | `done`, `refused` |
//! | `sweeper-to-ledger` | `sweeper` | `ledger` | `release`; only in `hold-reference` |
//!
//! The sweeper reads the holds in place, so the reading has no edge.
//!
//! # State words and the table
//!
//! - `app`: `idle`, `waiting`, then `done` or `rejected`.
//! - `merchant`: `idle`, `waiting`, `authorised` or `declined`, then `capture-sent` or `reversed`.
//! - `account`: each row has a `status` and an `amount`. The rows `ledger` (`posted`), `held`
//!   (`held`) and `available` (`free`) are the three balances. The row `auth-1` is the hold. Its
//!   `status` is `held`, then `captured`, `released` (a reversal) or `expired` (the sweeper). Its
//!   `amount` stays the authorised amount.
//!
//! The rows of one transaction are one `concurrent` group. The journal has two legs for each
//! posting and uses the check of the ledger component (P1-03). It is not in the trace: a node with
//! `post-entry` events shows its postings and not its rows.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `design` | choice | `hold-reference` | `no-hold`, `hold-amount`, `hold-reference` |
//! | `opening` | money | 500.00 EUR | 0 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `authorised` | money | 120.00 EUR | 1 to 10^12 minor units |
//! | `captured` | money | 118.40 EUR | 1 to 10^12 minor units |
//! | `transfer` | money | 0.00 EUR | 0 to 10^12 minor units |
//! | `ending` | choice | `capture` | `capture`, `reversal` |
//! | `capture-after` | quantity, `milliseconds` | 400 | 1 to 60,000; from the approval |
//! | `transfer-after` | quantity, `milliseconds` | 600 | 1 to 60,000; from the start |
//! | `hold-for` | quantity, `milliseconds` | 2800 | 1 to 60,000 |
//! | `latency` | quantity, `milliseconds` | 20 | 1 to 60,000; every edge |
//!
//! Each amount is in the currency of `opening`, or the run ends with
//! [`Error::CurrencyMismatch`]. A zero `transfer` can be in any currency.
//!
//! # Faults
//!
//! `drop`, `duplicate` and `delay`. The ones that teach:
//!
//! - **The late capture:** `delay` on `processor-to-ledger`. A delay of one day puts the transfer
//!   between the authorisation and its capture (MF-12). A delay of seven days brings the capture
//!   after the expiry of its hold.
//! - **The lost end:** `drop` on `merchant-to-processor`, `nth` 2. The capture or the reversal
//!   never comes, so nothing closes the hold (MF-24). The sweeper does.
//!
//! # Invariants
//!
//! - `available-not-negative` ("Available balance is never negative"): `measured` is the available
//!   balance. `expected` is the same, or zero if it is below zero.
//! - `holds-closed` ("Each hold is captured, released or expired"): `measured` is held. `expected`
//!   is what must be held now: the hold, until its payment ends or its time is over. A hold is late
//!   one period of the sweeper after its expiry time. The period is `capture-after`, or two
//!   times `latency` if that is longer.
//! - `ledger-matches-postings` ("The ledger balance equals the sum of the postings"): `measured` is
//!   the balance that the table shows, `expected` is the sum of the journal lines.
//!
//! # Markers
//!
//! | Marker | On |
//! | --- | --- |
//! | `authorise-sent` | the authorisation leaves the merchant |
//! | `balance-read` | `no-hold`: the answer with the balance leaves the ledger |
//! | `hold-written` | the row of the hold |
//! | `approved` | the merchant, when it changes to `authorised` |
//! | `declined` | the merchant, when it changes to `declined` |
//! | `capture-sent` | the capture leaves the merchant |
//! | `capture-forwarded` | the capture leaves the processor |
//! | `transfer-sent` | the transfer leaves the app |
//! | `transfer-posted` | the first row of the transfer |
//! | `transfer-refused` | the refusal leaves the ledger |
//! | `transfer-answered` | the app, when it gets the answer |
//! | `hold-not-found` | a `marker` event on `ledger`: a capture finds no open hold |
//! | `capture-posted` | the `ledger` row, when the capture is posted: the first row of its transaction |
//! | `hold-captured` | the row of the hold, when it changes to `captured`: the last row |
//! | `overdrawn` | a `marker` event on `ledger`: available is below zero |
//! | `reversal-sent` | the reversal leaves the merchant |
//! | `hold-released` | the row of the hold, when a reversal releases it |
//! | `sweep-started` | the first `release` leaves the sweeper |
//! | `hold-expired` | the row of the hold, when the sweeper releases it |
//! | `hold-late` | a `marker` event on `ledger`: the time of the hold is over, and it is open for a payment that did not end |
//! | `done` | a scene `marker`: the authorisation and the transfer have ended |

use alloc::boxed::Box;
use alloc::format;
use alloc::vec;
use alloc::vec::Vec;

use sim_core::model::{
    Ctx, Message, Model, ParamKind, ParamSpec, Params, Status, Table, actor, edge,
};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Side, Value};
use sim_core::{
    ActorId, Duration, EdgeId, Error, FaultKind, Invariant, Money, Next, Outcome, Slug, Text,
};

use crate::ledger::{AccountSpec, AccountType, Chart, Ledger, Leg};

/// The model's id.
pub const ID: &str = "account-holds";

/// `no-hold`, `hold-amount` or `hold-reference`.
pub const DESIGN: &str = "design";
/// The opening balance of the customer.
pub const OPENING: &str = "opening";
/// The amount that the merchant authorises.
pub const AUTHORISED: &str = "authorised";
/// The amount that the merchant captures.
pub const CAPTURED: &str = "captured";
/// The amount that the customer sends from the app. Zero is no transfer.
pub const TRANSFER: &str = "transfer";
/// `capture` or `reversal`: how the merchant ends the authorisation.
pub const ENDING: &str = "ending";
/// Time from the approval to the capture or the reversal.
pub const CAPTURE_AFTER: &str = "capture-after";
/// Time from the start to the transfer.
pub const TRANSFER_AFTER: &str = "transfer-after";
/// Time from the writing of a hold to its expiry.
pub const HOLD_FOR: &str = "hold-for";
/// One-way latency of every edge.
pub const LATENCY: &str = "latency";

/// The id of the "Available balance is never negative" invariant.
pub const AVAILABLE_NOT_NEGATIVE: &str = "available-not-negative";
/// The id of the "Each hold is captured, released or expired" invariant.
pub const HOLDS_CLOSED: &str = "holds-closed";
/// The id of the "The ledger balance equals the sum of the postings" invariant.
pub const LEDGER_MATCHES_POSTINGS: &str = "ledger-matches-postings";

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "authorise-sent",
    "balance-read",
    "hold-written",
    "approved",
    "declined",
    "capture-sent",
    "capture-forwarded",
    "transfer-sent",
    "transfer-posted",
    "transfer-refused",
    "transfer-answered",
    "hold-not-found",
    "hold-captured",
    "capture-posted",
    "overdrawn",
    "reversal-sent",
    "hold-released",
    "sweep-started",
    "hold-expired",
    "hold-late",
    "done",
];

const APP: &str = "app";
const MERCHANT: &str = "merchant";
const PROCESSOR: &str = "processor";
const AUTHORISATION: &str = "authorisation";
const LEDGER: &str = "ledger";
const SWEEPER: &str = "sweeper";

/// Each actor and its kind.
const ACTORS: [(&str, &str); 6] = [
    (APP, "client"),
    (MERCHANT, "client"),
    (PROCESSOR, "external"),
    (AUTHORISATION, "service"),
    (LEDGER, "store"),
    (SWEEPER, "service"),
];

const MERCHANT_TO_PROCESSOR: &str = "merchant-to-processor";
const PROCESSOR_TO_MERCHANT: &str = "processor-to-merchant";
const PROCESSOR_TO_AUTHORISATION: &str = "processor-to-authorisation";
const AUTHORISATION_TO_PROCESSOR: &str = "authorisation-to-processor";
const AUTHORISATION_TO_LEDGER: &str = "authorisation-to-ledger";
const LEDGER_TO_AUTHORISATION: &str = "ledger-to-authorisation";
const PROCESSOR_TO_LEDGER: &str = "processor-to-ledger";
const APP_TO_AUTHORISATION: &str = "app-to-authorisation";
const AUTHORISATION_TO_APP: &str = "authorisation-to-app";
const SWEEPER_TO_LEDGER: &str = "sweeper-to-ledger";

/// Each edge, from and to.
const EDGES: [(&str, &str, &str); 10] = [
    (MERCHANT_TO_PROCESSOR, MERCHANT, PROCESSOR),
    (PROCESSOR_TO_MERCHANT, PROCESSOR, MERCHANT),
    (PROCESSOR_TO_AUTHORISATION, PROCESSOR, AUTHORISATION),
    (AUTHORISATION_TO_PROCESSOR, AUTHORISATION, PROCESSOR),
    (AUTHORISATION_TO_LEDGER, AUTHORISATION, LEDGER),
    (LEDGER_TO_AUTHORISATION, LEDGER, AUTHORISATION),
    (PROCESSOR_TO_LEDGER, PROCESSOR, LEDGER),
    (APP_TO_AUTHORISATION, APP, AUTHORISATION),
    (AUTHORISATION_TO_APP, AUTHORISATION, APP),
    (SWEEPER_TO_LEDGER, SWEEPER, LEDGER),
];

/// The reference of the authorisation, and the key of its hold.
const AUTH_REF: &str = "auth-1";
const TRANSFER_REF: &str = "tr-1";

/// The rows of the table `account` that show a balance.
const LEDGER_ROW: &str = "ledger";
const HELD_ROW: &str = "held";
const AVAILABLE_ROW: &str = "available";
const STATUS: &str = "status";
const AMOUNT: &str = "amount";

const CUSTOMER: &str = "customer";
const SETTLEMENT_BANK: &str = "settlement-bank";
/// What the bank owes to the card scheme for the merchant.
const CARD_SCHEME: &str = "card-scheme";
/// What the bank owes to the bank of the payee.
const OUTGOING: &str = "outgoing-transfers";

/// The chart of accounts.
const CHART: &[AccountSpec] = &[
    AccountSpec {
        id: SETTLEMENT_BANK,
        kind: AccountType::Asset,
    },
    owed(CUSTOMER),
    owed(CARD_SCHEME),
    owed(OUTGOING),
];

const fn owed(id: &'static str) -> AccountSpec {
    AccountSpec {
        id,
        kind: AccountType::Liability,
    }
}

const fn money(name: &'static str, min: i128, default: i128) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Money {
            currencies: &["EUR", "PHP", "JPY", "KWD"],
            min,
            max: 1_000_000_000_000,
            default,
        },
    }
}

const fn milliseconds(name: &'static str, default: i128) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Quantity {
            unit: "milliseconds",
            min: 1,
            max: 60_000,
            default,
        },
    }
}

const fn choice(
    name: &'static str,
    options: &'static [&'static str],
    default: &'static str,
) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Choice { options, default },
    }
}

const PARAMS: &[ParamSpec] = &[
    choice(
        DESIGN,
        &["no-hold", "hold-amount", "hold-reference"],
        "hold-reference",
    ),
    money(OPENING, 0, 50_000),
    money(AUTHORISED, 1, 12_000),
    money(CAPTURED, 1, 11_840),
    money(TRANSFER, 0, 0),
    choice(ENDING, &["capture", "reversal"], "capture"),
    milliseconds(CAPTURE_AFTER, 400),
    milliseconds(TRANSFER_AFTER, 600),
    milliseconds(HOLD_FOR, 2_800),
    milliseconds(LATENCY, 20),
];

const FAULTS: &[FaultKind] = &[FaultKind::Drop, FaultKind::Duplicate, FaultKind::Delay];

/// The model of holds and available balance (lesson B5).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct AccountHolds;

/// How the authorisation keeps its promise.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Design {
    /// It only reads the balance.
    NoHold,
    /// A hold, which a capture finds by its amount. No sweeper.
    MatchAmount,
    /// A hold, which a capture finds by its reference. The sweeper releases it at its expiry.
    MatchReference,
}

/// Where a hold is in its life.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HoldStatus {
    /// It blocks its amount.
    Held,
    /// A capture used it.
    Captured,
    /// A reversal released it.
    Released,
    /// The sweeper released it.
    Expired,
}

impl HoldStatus {
    const fn word(self) -> &'static str {
        match self {
            Self::Held => "held",
            Self::Captured => "captured",
            Self::Released => "released",
            Self::Expired => "expired",
        }
    }
}

/// What travels on messages and timers.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Msg {
    /// The merchant asks for the authorisation.
    Authorise,
    /// The authorisation service asks for the balance (`no-hold`).
    ReadBalance,
    /// The ledger answers with the available balance (`no-hold`).
    Balance(Money),
    /// The authorisation service asks for a hold.
    Hold,
    /// The answer to the merchant: approved or not.
    Decision(bool),
    /// The merchant's timer: capture or reverse.
    EndDue,
    /// The capture.
    Capture,
    /// The reversal.
    Reverse,
    /// The app's timer: send the transfer.
    TransferDue,
    /// The transfer.
    Transfer,
    /// The answer to the app: posted or not.
    TransferAnswer(bool),
    /// The sweeper's timer: look for the hold.
    SweepDue,
    /// The sweeper releases the hold that has expired.
    Expire,
    /// The time of the hold is over, and the time of the sweeper too.
    HoldLate,
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    design: Design,
    authorised: Money,
    captured: Money,
    transfer: Money,
    /// What the merchant sends after the approval: [`Msg::Capture`] or [`Msg::Reverse`].
    ending: Msg,
    capture_after: Duration,
    hold_for: Duration,
    latency: Duration,
    app: Status,
    merchant: Status,
    /// The table of the ledger, with what the scene shows.
    account: Table,
    /// Checks each posting set. The lines are in `journal`.
    books: Ledger,
    journal: Vec<Leg>,
    /// The balance that the ledger keeps for the customer.
    ledger_balance: Money,
    hold: Option<HoldStatus>,
    /// The hold must be closed: its payment ended, or its time is over.
    hold_must_end: bool,
    /// The ledger's answer to the hold and to the transfer. A second copy gets the same answer.
    hold_answer: Option<bool>,
    transfer_answer: Option<bool>,
    capture_posted: bool,
    /// The authorisation ended: declined, captured or reversed.
    authorisation_over: bool,
    /// How many database transactions changed the table.
    commits: u32,
}

impl State {
    /// The balance that the ledger keeps: money that is posted.
    #[must_use]
    pub const fn ledger_balance(&self) -> Money {
        self.ledger_balance
    }

    /// The sum of the open holds.
    #[must_use]
    pub const fn held(&self) -> Money {
        match self.hold {
            Some(HoldStatus::Held) => self.authorised,
            _ => Money::zero(self.authorised.currency()),
        }
    }

    /// The ledger balance minus held.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`].
    pub fn available(&self) -> Result<Money, Error> {
        self.ledger_balance.checked_sub(self.held())
    }

    /// The balance of `account` from the journal lines: credits minus debits.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`].
    pub fn posted(&self, account: &str) -> Result<Money, Error> {
        let mut sum = Money::zero(self.ledger_balance.currency());
        for leg in self
            .journal
            .iter()
            .filter(|l| l.account.as_str() == account)
        {
            sum = match leg.side {
                Side::Cr => sum.checked_add(leg.amount)?,
                Side::Dr => sum.checked_sub(leg.amount)?,
            };
        }
        Ok(sum)
    }

    /// Every journal line, in posting order.
    #[must_use]
    pub fn journal(&self) -> &[Leg] {
        &self.journal
    }

    /// The time between two releases of the sweeper for one hold: `capture-after`, and never less
    /// than the time of a message and its effect.
    fn sweep_every(&self) -> Result<Duration, Error> {
        let trip = self.latency.as_millis().saturating_mul(2);
        Duration::from_millis(self.capture_after.as_millis().max(trip))
    }

    /// The status of the hold, if there is one.
    #[must_use]
    pub const fn hold(&self) -> Option<HoldStatus> {
        self.hold
    }

    /// The table `account`.
    #[must_use]
    pub const fn account(&self) -> &Table {
        &self.account
    }
}

/// "Available balance is never negative". The discrepancy is the money that is short.
struct AvailableNotNegative(Slug);

impl Invariant<State> for AvailableNotNegative {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let measured = state.available()?;
        let expected = if measured.is_negative() {
            Money::zero(measured.currency())
        } else {
            measured
        };
        Outcome::new(measured, expected)
    }
}

/// "Each hold is captured, released or expired". The discrepancy is the money that a hold
/// blocks for no payment.
struct HoldsClosed(Slug);

impl Invariant<State> for HoldsClosed {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let measured = state.held();
        let expected = if state.hold_must_end {
            Money::zero(measured.currency())
        } else {
            measured
        };
        Outcome::new(measured, expected)
    }
}

/// "The ledger balance equals the sum of the postings".
struct LedgerMatchesPostings(Slug);

impl Invariant<State> for LedgerMatchesPostings {
    fn id(&self) -> &Slug {
        &self.0
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        Outcome::new(state.ledger_balance, state.posted(CUSTOMER)?)
    }
}

fn amount_cell(amount: Money) -> Value {
    Value::Money(amount.to_wire())
}

/// Sets a timer of `actor`.
fn timer(ctx: &mut Ctx<Msg>, actor: &str, after: Duration, data: Msg) -> Result<(), Error> {
    ctx.set_timer(ActorId::new(actor)?, after, data).map(|_| ())
}

/// A row of the table `account`.
fn row(status: &str, amount: Money) -> Result<Fields, Error> {
    let mut row = Fields::new();
    row.insert(Slug::new(STATUS)?, Value::Text(Text::new(status)?))?;
    row.insert(Slug::new(AMOUNT)?, amount_cell(amount))?;
    Ok(row)
}

fn has_sweeper(params: &Params) -> Result<bool, Error> {
    Ok(params.choice(DESIGN)? == "hold-reference")
}

/// Gives an annotation the group of a transaction.
fn grouped(mut note: Annotations, group: &Slug) -> Annotations {
    note.concurrent = Some(group.clone());
    note
}

impl AccountHolds {
    fn state(params: &Params) -> Result<State, Error> {
        let opening = params.money(OPENING)?;
        let currency = opening.currency();
        let same = |name: &str| {
            let amount = params.money(name)?;
            if amount.currency() == currency {
                Ok(amount)
            } else {
                Err(Error::CurrencyMismatch)
            }
        };
        let transfer = if params.money(TRANSFER)?.is_zero() {
            Money::zero(currency)
        } else {
            same(TRANSFER)?
        };
        Ok(State {
            design: match params.choice(DESIGN)? {
                "no-hold" => Design::NoHold,
                "hold-amount" => Design::MatchAmount,
                _ => Design::MatchReference,
            },
            authorised: same(AUTHORISED)?,
            captured: same(CAPTURED)?,
            transfer,
            ending: match params.choice(ENDING)? {
                "reversal" => Msg::Reverse,
                _ => Msg::Capture,
            },
            capture_after: params.duration(CAPTURE_AFTER)?,
            hold_for: params.duration(HOLD_FOR)?,
            latency: params.duration(LATENCY)?,
            app: Status::new(ActorId::new(APP)?, "idle")?,
            merchant: Status::new(ActorId::new(MERCHANT)?, "idle")?,
            account: Table::new(ActorId::new(LEDGER)?, "account")?,
            books: Ledger::new(ActorId::new(LEDGER)?, Chart::new(CHART, currency)?),
            journal: Vec::new(),
            ledger_balance: Money::zero(currency),
            hold: None,
            hold_must_end: false,
            hold_answer: None,
            transfer_answer: None,
            capture_posted: false,
            authorisation_over: false,
            commits: 0,
        })
    }

    /// Sends `op` on `edge` for `reference`.
    fn send(
        state: &State,
        ctx: &mut Ctx<Msg>,
        (edge, op, reference): (&str, &str, &str),
        amount: Option<Money>,
        data: Msg,
        note: Annotations,
    ) -> Result<(), Error> {
        let mut message = Message::new(EdgeId::new(edge)?, Slug::new(op)?, data)
            .latency(state.latency)
            .reference(Text::new(reference)?)
            .on_send(note);
        if let Some(amount) = amount {
            message = message.amount(amount);
        }
        ctx.send(message).map(|_| ())
    }

    // ---- The ledger ----

    /// Posts one entry: Dr `from`, Cr `to`. The row of the ledger balance changes in
    /// [`Self::show`].
    fn post(state: &mut State, from: &str, to: &str, amount: Money) -> Result<(), Error> {
        let legs = [Leg::debit(from, amount)?, Leg::credit(to, amount)?];
        // One positive amount, both accounts in the chart and in its currency, so it always
        // balances.
        let balanced = state
            .books
            .check(&legs)
            .map_err(|_| Error::AmountOverflow)?;
        state.journal.extend_from_slice(balanced.legs());
        state.ledger_balance = if from == CUSTOMER {
            state.ledger_balance.checked_sub(amount)?
        } else {
            state.ledger_balance.checked_add(amount)?
        };
        Ok(())
    }

    /// Writes the three balance rows of one transaction, and says if the account is overdrawn.
    /// `note` is on the first row that changes.
    fn show(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        group: &Slug,
        note: Annotations,
    ) -> Result<(), Error> {
        Self::balances(state, ctx, group, note)?;
        Self::warn(state, ctx)
    }

    fn balances(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        group: &Slug,
        note: Annotations,
    ) -> Result<(), Error> {
        let mut note = note;
        for (key, amount) in [
            (LEDGER_ROW, state.ledger_balance),
            (HELD_ROW, state.held()),
            (AVAILABLE_ROW, state.available()?),
        ] {
            let cells = [(AMOUNT, amount_cell(amount))];
            let annotations = grouped(note.clone(), group);
            if state.account.update(ctx, key, &cells, annotations)? {
                note = Annotations::NONE;
            }
        }
        Ok(())
    }

    fn warn(state: &State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        if state.available()?.is_negative() {
            ctx.record_marker(Some(ActorId::new(LEDGER)?), "overdrawn")?;
        }
        Ok(())
    }

    /// The group of the next database transaction.
    fn transaction(state: &mut State) -> Result<Slug, Error> {
        state.commits = state.commits.checked_add(1).ok_or(Error::CounterOverflow)?;
        Slug::new(&format!("commit-{}", state.commits))
    }

    /// Closes the hold with `to`, as a row of the transaction `group`.
    fn close(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        group: &Slug,
        to: HoldStatus,
        marker: &str,
    ) -> Result<(), Error> {
        state.hold = Some(to);
        let note = grouped(ctx.marker(marker)?, group);
        let cells = [(STATUS, Value::Text(Text::new(to.word())?))];
        state
            .account
            .update(ctx, AUTH_REF, &cells, note)
            .map(|_| ())
    }

    /// The check and the hold are one transaction.
    fn hold(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let approved = if let Some(answer) = state.hold_answer {
            answer
        } else {
            let approved = !state
                .available()?
                .checked_sub(state.authorised)?
                .is_negative();
            state.hold_answer = Some(approved);
            if approved {
                Self::write_hold(state, ctx)?;
            }
            approved
        };
        let (op, amount) = if approved {
            ("held", Some(state.authorised))
        } else {
            ("refused", None)
        };
        Self::send(
            state,
            ctx,
            (LEDGER_TO_AUTHORISATION, op, AUTH_REF),
            amount,
            Msg::Decision(approved),
            Annotations::NONE,
        )
    }

    fn write_hold(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let group = Self::transaction(state)?;
        state.hold = Some(HoldStatus::Held);
        let cells = row(HoldStatus::Held.word(), state.authorised)?;
        let note = grouped(ctx.marker("hold-written")?, &group);
        state.account.insert(ctx, AUTH_REF, cells, note)?;
        Self::show(state, ctx, &group, Annotations::NONE)?;
        if state.design == Design::MatchReference {
            timer(ctx, SWEEPER, state.hold_for, Msg::SweepDue)?;
        }
        let late = state
            .hold_for
            .as_millis()
            .checked_add(state.sweep_every()?.as_millis())
            .ok_or(Error::TimeOverflow)?;
        timer(ctx, LEDGER, Duration::from_millis(late)?, Msg::HoldLate)
    }

    /// The bank must post each capture, with or without a hold.
    fn capture(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        if state.capture_posted {
            return Ok(());
        }
        state.capture_posted = true;
        // The authorisation of this capture ended, so its hold must end too.
        state.hold_must_end = true;
        let is_match = state.hold == Some(HoldStatus::Held)
            && match state.design {
                Design::NoHold => false,
                Design::MatchAmount => state.captured == state.authorised,
                // One payment has one hold, so the reference of the capture is always that of the hold.
                Design::MatchReference => true,
            };
        let group = Self::transaction(state)?;
        if is_match {
            // The held amount below is without this hold.
            state.hold = Some(HoldStatus::Captured);
        } else if state.design != Design::NoHold {
            ctx.record_marker(Some(ActorId::new(LEDGER)?), "hold-not-found")?;
        }
        Self::post(state, CUSTOMER, CARD_SCHEME, state.captured)?;
        // The balances come first. A step that starts at `capture-posted` then has the full
        // transaction, and the step before it has none of it.
        let note = ctx.marker("capture-posted")?;
        Self::balances(state, ctx, &group, note)?;
        if is_match {
            Self::close(state, ctx, &group, HoldStatus::Captured, "hold-captured")?;
        }
        Self::warn(state, ctx)?;
        state.authorisation_over = true;
        Self::finish(state, ctx)
    }

    /// A reversal, or the sweeper, releases an open hold.
    fn release(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        to: HoldStatus,
        marker: &str,
    ) -> Result<(), Error> {
        if state.hold != Some(HoldStatus::Held) {
            return Ok(());
        }
        let group = Self::transaction(state)?;
        Self::close(state, ctx, &group, to, marker)?;
        Self::show(state, ctx, &group, Annotations::NONE)
    }

    fn reversal(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        Self::release(state, ctx, HoldStatus::Released, "hold-released")?;
        if !state.authorisation_over {
            state.authorisation_over = true;
            Self::finish(state, ctx)?;
        }
        Ok(())
    }

    /// The check and the posting are one transaction.
    fn transfer(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let posted = if let Some(answer) = state.transfer_answer {
            answer
        } else {
            let posted = !state
                .available()?
                .checked_sub(state.transfer)?
                .is_negative();
            state.transfer_answer = Some(posted);
            if posted {
                let group = Self::transaction(state)?;
                Self::post(state, CUSTOMER, OUTGOING, state.transfer)?;
                let note = ctx.marker("transfer-posted")?;
                Self::show(state, ctx, &group, note)?;
            }
            posted
        };
        let (op, note) = if posted {
            ("posted", Annotations::NONE)
        } else {
            ("refused", ctx.marker("transfer-refused")?)
        };
        Self::send(
            state,
            ctx,
            (LEDGER_TO_AUTHORISATION, op, TRANSFER_REF),
            None,
            Msg::TransferAnswer(posted),
            note,
        )
    }

    fn at_ledger(state: &mut State, ctx: &mut Ctx<Msg>, data: Msg) -> Result<(), Error> {
        match data {
            Msg::ReadBalance => {
                let note = ctx.marker("balance-read")?;
                let to = (LEDGER_TO_AUTHORISATION, "balance", AUTH_REF);
                let available = state.available()?;
                let answer = Msg::Balance(available);
                Self::send(state, ctx, to, Some(available), answer, note)
            }
            Msg::Hold => Self::hold(state, ctx),
            Msg::Capture => Self::capture(state, ctx),
            Msg::Reverse => Self::reversal(state, ctx),
            Msg::Expire => Self::release(state, ctx, HoldStatus::Expired, "hold-expired"),
            Msg::Transfer => Self::transfer(state, ctx),
            Msg::HoldLate => {
                if state.hold == Some(HoldStatus::Held) && !state.hold_must_end {
                    state.hold_must_end = true;
                    ctx.record_marker(Some(ActorId::new(LEDGER)?), "hold-late")?;
                }
                Ok(())
            }
            _ => Ok(()),
        }
    }

    // ---- The mobile app ----

    fn at_app(state: &mut State, ctx: &mut Ctx<Msg>, data: Msg) -> Result<(), Error> {
        match data {
            Msg::TransferDue => {
                let note = ctx.marker("transfer-sent")?;
                let to = (APP_TO_AUTHORISATION, "transfer", TRANSFER_REF);
                let amount = Some(state.transfer);
                Self::send(state, ctx, to, amount, Msg::Transfer, note)?;
                state.app.set(ctx, "waiting", Annotations::NONE).map(|_| ())
            }
            Msg::TransferAnswer(posted) if state.app.is("waiting") => {
                let note = ctx.marker("transfer-answered")?;
                let word = if posted { "done" } else { "rejected" };
                state.app.set(ctx, word, note)?;
                Self::finish(state, ctx)
            }
            _ => Ok(()),
        }
    }

    /// Records `done` when the authorisation and the transfer have ended.
    fn finish(state: &State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let transferred =
            state.transfer.is_zero() || state.app.is("done") || state.app.is("rejected");
        if state.authorisation_over && transferred {
            ctx.record_marker(None, "done")?;
        }
        Ok(())
    }

    // ---- The authorisation service ----

    fn at_authorisation(state: &State, ctx: &mut Ctx<Msg>, data: Msg) -> Result<(), Error> {
        let none = Annotations::NONE;
        match data {
            Msg::Authorise if state.design == Design::NoHold => {
                let to = (AUTHORISATION_TO_LEDGER, "read-balance", AUTH_REF);
                Self::send(state, ctx, to, None, Msg::ReadBalance, none)
            }
            Msg::Authorise => {
                let to = (AUTHORISATION_TO_LEDGER, "hold", AUTH_REF);
                Self::send(state, ctx, to, Some(state.authorised), Msg::Hold, none)
            }
            // The naive check: it compares, and nothing records the promise.
            Msg::Balance(balance) => {
                let approved = !balance.checked_sub(state.authorised)?.is_negative();
                Self::decide(state, ctx, AUTHORISATION_TO_PROCESSOR, approved)
            }
            Msg::Decision(approved) => {
                Self::decide(state, ctx, AUTHORISATION_TO_PROCESSOR, approved)
            }
            Msg::Reverse => {
                let to = (AUTHORISATION_TO_LEDGER, "release", AUTH_REF);
                Self::send(state, ctx, to, None, Msg::Reverse, none)
            }
            Msg::Transfer => {
                let to = (AUTHORISATION_TO_LEDGER, "transfer", TRANSFER_REF);
                Self::send(state, ctx, to, Some(state.transfer), Msg::Transfer, none)
            }
            Msg::TransferAnswer(posted) => {
                let op = if posted { "done" } else { "refused" };
                let to = (AUTHORISATION_TO_APP, op, TRANSFER_REF);
                Self::send(state, ctx, to, None, data, none)
            }
            _ => Ok(()),
        }
    }

    /// Sends the decision on the authorisation one step back.
    fn decide(state: &State, ctx: &mut Ctx<Msg>, edge: &str, approved: bool) -> Result<(), Error> {
        let (op, amount) = if approved {
            ("approved", Some(state.authorised))
        } else {
            ("declined", None)
        };
        let data = Msg::Decision(approved);
        Self::send(
            state,
            ctx,
            (edge, op, AUTH_REF),
            amount,
            data,
            Annotations::NONE,
        )
    }

    // ---- The card processor ----

    fn at_processor(state: &State, ctx: &mut Ctx<Msg>, data: Msg) -> Result<(), Error> {
        let (edge, op, amount, note) = match data {
            Msg::Decision(approved) => {
                return Self::decide(state, ctx, PROCESSOR_TO_MERCHANT, approved);
            }
            Msg::Authorise => (
                PROCESSOR_TO_AUTHORISATION,
                "authorise",
                Some(state.authorised),
                Annotations::NONE,
            ),
            Msg::Reverse => (
                PROCESSOR_TO_AUTHORISATION,
                "reverse",
                None,
                Annotations::NONE,
            ),
            Msg::Capture => (
                PROCESSOR_TO_LEDGER,
                "capture",
                Some(state.captured),
                ctx.marker("capture-forwarded")?,
            ),
            _ => return Ok(()),
        };
        Self::send(state, ctx, (edge, op, AUTH_REF), amount, data, note)
    }

    // ---- The merchant ----

    fn at_merchant(state: &mut State, ctx: &mut Ctx<Msg>, data: Msg) -> Result<(), Error> {
        match data {
            Msg::Decision(true) if state.merchant.is("waiting") => {
                let note = ctx.marker("approved")?;
                state.merchant.set(ctx, "authorised", note)?;
                timer(ctx, MERCHANT, state.capture_after, Msg::EndDue)
            }
            Msg::Decision(false) if state.merchant.is("waiting") => {
                let note = ctx.marker("declined")?;
                state.merchant.set(ctx, "declined", note)?;
                state.authorisation_over = true;
                Self::finish(state, ctx)
            }
            Msg::EndDue => {
                let ending = state.ending;
                let (word, op, amount, marker) = if ending == Msg::Reverse {
                    ("reversed", "reverse", None, "reversal-sent")
                } else {
                    let amount = Some(state.captured);
                    ("capture-sent", "capture", amount, "capture-sent")
                };
                let note = ctx.marker(marker)?;
                let to = (MERCHANT_TO_PROCESSOR, op, AUTH_REF);
                Self::send(state, ctx, to, amount, ending, note)?;
                state.merchant.set(ctx, word, Annotations::NONE).map(|_| ())
            }
            _ => Ok(()),
        }
    }

    // ---- The hold sweeper ----

    /// Sends a release for the hold, and again after [`State::sweep_every`] while it
    /// is open.
    fn sweep(state: &State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        if state.hold != Some(HoldStatus::Held) {
            return Ok(());
        }
        let note = ctx.marker("sweep-started")?;
        let to = (SWEEPER_TO_LEDGER, "release", AUTH_REF);
        Self::send(state, ctx, to, Some(state.authorised), Msg::Expire, note)?;
        timer(ctx, SWEEPER, state.sweep_every()?, Msg::SweepDue)
    }
}

impl Model for AccountHolds {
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

    fn actors(&self, params: &Params) -> Result<Vec<Actor>, Error> {
        let mut actors = Vec::new();
        for (id, kind) in ACTORS {
            if id != SWEEPER || has_sweeper(params)? {
                actors.push(actor(id, kind)?);
            }
        }
        Ok(actors)
    }

    fn edges(&self, params: &Params) -> Result<Vec<Edge>, Error> {
        let mut edges = Vec::new();
        for (id, from, to) in EDGES {
            if from != SWEEPER || has_sweeper(params)? {
                edges.push(edge(id, from, to)?);
            }
        }
        Ok(edges)
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(AvailableNotNegative(Slug::new(AVAILABLE_NOT_NEGATIVE)?)),
            Box::new(HoldsClosed(Slug::new(HOLDS_CLOSED)?)),
            Box::new(LedgerMatchesPostings(Slug::new(LEDGER_MATCHES_POSTINGS)?)),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let mut state = Self::state(params)?;
        let opening = params.money(OPENING)?;
        if !opening.is_zero() {
            Self::post(&mut state, SETTLEMENT_BANK, CUSTOMER, opening)?;
        }
        for (key, status, amount) in [
            (LEDGER_ROW, "posted", state.ledger_balance),
            (HELD_ROW, "held", state.held()),
            (AVAILABLE_ROW, "free", state.available()?),
        ] {
            let cells = row(status, amount)?;
            state.account.insert(ctx, key, cells, Annotations::NONE)?;
        }
        let note = ctx.marker("authorise-sent")?;
        let to = (MERCHANT_TO_PROCESSOR, "authorise", AUTH_REF);
        let amount = Some(state.authorised);
        Self::send(&state, ctx, to, amount, Msg::Authorise, note)?;
        state.merchant.set(ctx, "waiting", Annotations::NONE)?;
        if !state.transfer.is_zero() {
            timer(ctx, APP, params.duration(TRANSFER_AFTER)?, Msg::TransferDue)?;
        }
        Ok(state)
    }

    fn handle(&self, state: &mut State, next: Next<Msg>, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let (at, data) = match next {
            Next::Woke(w) => (w.actor, w.data),
            Next::Delivered(d) => (d.to, d.data),
            // None of `inject-message`, `concurrent-pair` or the rail faults.
            _ => return Ok(()),
        };
        match at.as_str() {
            APP => Self::at_app(state, ctx, data),
            MERCHANT => Self::at_merchant(state, ctx, data),
            PROCESSOR => Self::at_processor(state, ctx, data),
            AUTHORISATION => Self::at_authorisation(state, ctx, data),
            LEDGER => Self::at_ledger(state, ctx, data),
            _ => Self::sweep(state, ctx),
        }
    }
}
