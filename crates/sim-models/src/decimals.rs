//! Decimals and rounding in ledgers (P1-73, lesson B7): a break that is smaller than one minor
//! unit on each line, and 8,000.00 EUR on the batch.
//!
//! # The model
//!
//! `payments` sends the lines of a batch. `calculator` calculates an amount for each line and
//! tells the `ledger` what to post. `ledger` posts it and sends its total to `control`. `control`
//! has its own copy of the lines and compares the total with the correct one.
//!
//! The `variant` parameter picks the design:
//!
//! - **`naive`:** a binary float at the boundary, one rounding for each line or part, a second
//!   rounding mode in `control`, a rounding rule that is not symmetric, and a 32-bit total.
//! - **`fixed`** (default): integer minor units, one rounding mode, one rounding point, and the
//!   largest-remainder allocation of [`Money::allocate`].
//!
//! # Calculations
//!
//! The `calculation` parameter picks what the batch is:
//!
//! | Calculation | One line | `naive` | `fixed` |
//! | --- | --- | --- | --- |
//! | `payment` | A payment of `amount` | Reads the amount as a binary float, multiplies it by 100 and drops the fraction | Uses the integer minor units |
//! | `fee` | A fee of `amount` × `rate` | Rounds the fee of each line | Rounds the total one time, then allocates it to the lines |
//! | `statement` | A fee of `amount` × 1, 3, 5 or 7 × `rate` | `control` rounds half-even. The calculator uses `rounding` | Both use `rounding` |
//! | `interest` | One day of interest: `amount` × `rate` / 365 | Rounds and posts each day | Accrues with no rounding, then rounds and posts one time |
//! | `split` | One payment of `amount`, divided by `split` | Rounds each part | Allocates by largest remainder |
//! | `refund` | A fee of `amount` × `rate`, then its full refund | An exact half goes toward positive infinity | Rounds the absolute value, then applies the sign |
//!
//! `payment`, `fee` and `interest` have `lines` lines. The first three are separate messages. The
//! other lines travel as one bulk message with the reference `rest`, so a batch of 2,000,000
//! lines has the same number of events as a batch of four. `statement` always has four lines,
//! `split` has one and `refund` has two.
//!
//! In `fee`, the fixed variant allocates the total to the three separate lines and the bulk, by
//! their amounts. The bulk is one line of that allocation.
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `payments` | `service` | Sends the lines |
//! | `calculator` | `service` | Calculates each amount. Its table `lines` has the amounts before and after the rounding |
//! | `ledger` | `ledger` | Posts the entries and adds the total |
//! | `control` | `service` | Compares the total: `waiting`, then `done` or `break` |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `payments-to-calculator` | `payments` | `calculator` | `line`, `refund` |
//! | `calculator-to-ledger` | `calculator` | `ledger` | `post` |
//! | `ledger-to-control` | `ledger` | `control` | `total` |
//!
//! The field `exact-eur` of the table (or `exact-jpy`, by the currency) is the amount before the
//! rounding, as text in the main unit of the currency, like the posted amount beside it. It is for
//! display only: the model never reads it. It has at most four decimals more than a minor unit.
//! For a binary float these are the first four: `19.989999` for 1998.9999999999998 minor units.
//!
//! An amount that rounds to zero has no journal entry. A negative amount (a refund) is an entry
//! with the two accounts exchanged.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `variant` | choice | `fixed` | `naive`, `fixed` |
//! | `calculation` | choice | `fee` | `payment`, `fee`, `statement`, `interest`, `split`, `refund` |
//! | `rounding` | choice | `half-up` | `half-up`, `half-even` |
//! | `split` | choice | `two-parts` | `two-parts` (70/30), `three-parts` (equal) |
//! | `amount` | money | 12.70 EUR | 1 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `rate` | rate | 0.02 | 0 to 1; per year for `interest` |
//! | `lines` | quantity, `lines` | 2,000,000 | 1 to 2,000,000 |
//! | `gap` | quantity, `milliseconds` | 100 | 1 to 60,000; between two lines |
//! | `latency` | quantity, `milliseconds` | 20 | 1 to 60,000; each edge |
//!
//! A calculation ignores the parameters that it does not use. The model draws no random number,
//! so the seed does not change the events.
//!
//! # Faults
//!
//! `delay` on any edge. No fault is necessary to break the naive variant.
//!
//! # Invariants
//!
//! - `parts-equal-whole` ("Sum of parts equals the whole"): `measured` is the total in the
//!   ledger. `expected` is the correct total of the lines posted until now. It is zero and zero
//!   for `refund`.
//! - `charge-refund-zero` ("Charge plus refund equals zero"): `measured` is the fee plus its
//!   refund after both are posted, and `expected` is zero. It is zero and zero for the other
//!   calculations.
//!
//! # Markers
//!
//! | Marker | On |
//! | --- | --- |
//! | `start` | the first line sent |
//! | `last-line-sent` | the last line sent, when there is more than one and it is not the refund |
//! | `refund-sent` | the refund sent |
//! | `exact-amount` | the first row of `payment` in `fixed`: integer minor units |
//! | `float-read` | the first row of `payment` in `naive`: the binary float times 100 |
//! | `rounded-alone` | the first row whose line or part is rounded by itself |
//! | `accrued` | the first row that keeps its fraction |
//! | `rounded-once` | a `marker` event on the calculator: the total is rounded one time |
//! | `float-truncated` | the first `post` that lost a minor unit in the cut of the float |
//! | `wrong-exponent` | the first `post` of a currency that does not have two decimals, times 100 |
//! | `rounded-to-zero` | the first `post` of zero for a fee or interest that is not zero |
//! | `mode-mismatch` | the first `post` that `control` rounds to a different amount |
//! | `remainder-allocated` | the row of the first fee that gets a minor unit that was left; in `split`, the `post` |
//! | `first-post-sent` | the first `post` that is not the last and has no other marker |
//! | `last-post-sent` | the last `post`, when it has no other marker |
//! | `first-posted` | the first journal line |
//! | `rest-posted` | the first journal line of the bulk |
//! | `refund-posted` | the first journal line of the refund |
//! | `total-wrapped` | a `marker` event on the ledger: the 32-bit total wraps |
//! | `total-sent` | the total sent to `control` |
//! | `totals-match` | `control` changes to `done` |
//! | `break-found` | `control` changes to `break` |

use alloc::boxed::Box;
use alloc::format;
use alloc::string::String;
use alloc::vec;
use alloc::vec::Vec;

use sim_core::model::{
    Ctx, Journal, Leg, Message, Model, ParamKind, ParamSpec, Params, Status, Table, actor, edge,
};
use sim_core::money::rounding::div_round;
use sim_core::money::{RATE_SCALE, Rate, RoundingMode};
use sim_core::trace::{Actor, Annotations, Edge, Fields, Value};
use sim_core::{
    ActorId, Duration, EdgeId, Error, FaultKind, Invariant, Money, Next, Outcome, Slug, Text,
};

use crate::decimals_naive_f64::{in_32_bits, round_half_ceiling, through_a_float};

/// The model's id.
pub const ID: &str = "decimals";

/// `naive` or `fixed`.
pub const VARIANT: &str = "variant";
/// What the batch is.
pub const CALCULATION: &str = "calculation";
/// The rounding mode of the calculator.
pub const ROUNDING: &str = "rounding";
/// How a payment is divided.
pub const SPLIT: &str = "split";
/// The amount of each line.
pub const AMOUNT: &str = "amount";
/// The fee rate, or the interest rate for one year.
pub const RATE: &str = "rate";
/// The number of lines in the batch.
pub const LINES: &str = "lines";
/// The time between two lines.
pub const GAP: &str = "gap";
/// One-way latency of each edge.
pub const LATENCY: &str = "latency";

/// The id of the "Sum of parts equals the whole" invariant.
pub const PARTS_EQUAL_WHOLE: &str = "parts-equal-whole";
/// The id of the "Charge plus refund equals zero" invariant.
pub const CHARGE_REFUND_ZERO: &str = "charge-refund-zero";

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "start",
    "last-line-sent",
    "refund-sent",
    "exact-amount",
    "float-read",
    "rounded-alone",
    "accrued",
    "rounded-once",
    "float-truncated",
    "wrong-exponent",
    "rounded-to-zero",
    "mode-mismatch",
    "remainder-allocated",
    "first-post-sent",
    "last-post-sent",
    "first-posted",
    "rest-posted",
    "refund-posted",
    "total-wrapped",
    "total-sent",
    "totals-match",
    "break-found",
];

const PAYMENTS: &str = "payments";
const CALCULATOR: &str = "calculator";
const LEDGER: &str = "ledger";
const CONTROL: &str = "control";
const TO_CALCULATOR: &str = "payments-to-calculator";
const TO_LEDGER: &str = "calculator-to-ledger";
const TO_CONTROL: &str = "ledger-to-control";

/// The reference of the bulk message.
const REST: &str = "rest";
/// The reference of the refund.
const REFUND: &str = "refund";
/// Lines with a message of their own when the batch has more than four.
const SEPARATE: i128 = 3;
const DAYS_IN_YEAR: i128 = 365;

const fn quantity(name: &'static str, unit: &'static str, max: i128, default: i128) -> ParamSpec {
    ParamSpec {
        name,
        kind: ParamKind::Quantity {
            unit,
            min: 1,
            max,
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
    choice(VARIANT, &["naive", "fixed"], "fixed"),
    choice(
        CALCULATION,
        &["payment", "fee", "statement", "interest", "split", "refund"],
        "fee",
    ),
    choice(ROUNDING, &["half-up", "half-even"], "half-up"),
    choice(SPLIT, &["two-parts", "three-parts"], "two-parts"),
    ParamSpec {
        name: AMOUNT,
        kind: ParamKind::Money {
            currencies: &["EUR", "PHP", "JPY", "KWD"],
            min: 1,
            max: 1_000_000_000_000,
            default: 1_270,
        },
    },
    ParamSpec {
        name: RATE,
        kind: ParamKind::Rate {
            min: 0,
            max: RATE_SCALE,
            default: RATE_SCALE / 50,
        },
    },
    quantity(LINES, "lines", 2_000_000, 2_000_000),
    quantity(GAP, "milliseconds", 60_000, 100),
    quantity(LATENCY, "milliseconds", 60_000, 20),
];

/// The decimals and rounding model (lesson B7).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Decimals;

/// What the batch is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Calculation {
    /// Payments of one amount.
    Payment,
    /// A fee on each payment.
    Fee,
    /// Four fees that end in exactly half a minor unit at the lesson's values.
    Statement,
    /// One day of interest on each line.
    Interest,
    /// One payment between two or three accounts.
    Split,
    /// A fee and its full refund.
    Refund,
}

impl Calculation {
    /// The start of the reference of each line.
    const fn prefix(self) -> &'static str {
        match self {
            Self::Payment | Self::Split => "payment",
            Self::Fee | Self::Statement | Self::Refund => "fee",
            Self::Interest => "day",
        }
    }

    /// The accounts that a posting debits and credits.
    const fn accounts(self) -> (&'static str, &'static str) {
        match self {
            Self::Payment | Self::Split => ("customer", "merchant"),
            Self::Fee | Self::Statement | Self::Refund => ("merchant", "fees"),
            Self::Interest => ("interest-expense", "customer"),
        }
    }
}

/// What travels on messages and timers.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Msg {
    /// The timer of `payments`: time to send the line with this number.
    Due(usize),
    /// The line on its way to the calculator.
    Line(usize),
    /// The order to the ledger with this number.
    Post(usize),
    /// The total of the ledger.
    Total,
}

/// One order to the ledger. The ledger posts all of it in one step.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Order {
    /// The line it is for, or `None` for all lines of the batch.
    line: Option<usize>,
    postings: Vec<Posting>,
}

/// One amount to post.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Posting {
    reference: Text,
    /// The account to credit, if it is not the usual one.
    credit: Option<&'static str>,
    amount: Money,
}

/// One line of the batch, or the bulk.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Line {
    reference: Text,
    /// The amount that the calculation starts from. It is negative for a refund.
    base: Money,
    /// The number of equal lines that this one stands for.
    count: i128,
    received: bool,
    posted: bool,
}

impl Line {
    /// The base of all the lines it stands for.
    fn volume(&self) -> Result<Money, Error> {
        self.base.checked_mul_int(self.count)
    }
}

/// Everything the actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    naive: bool,
    calculation: Calculation,
    rounding: RoundingMode,
    weights: &'static [(&'static str, u64)],
    rate: Rate,
    latency: Duration,
    lines: Vec<Line>,
    /// What the calculator told the ledger to post, in the order sent.
    orders: Vec<Order>,
    table: Table,
    journal: Journal,
    /// The exact sum of what the ledger posted.
    posted: Money,
    control: Status,
}

impl State {
    /// The journal, for tests.
    #[must_use]
    pub const fn journal(&self) -> &Journal {
        &self.journal
    }

    /// The rows of the calculator, for tests.
    #[must_use]
    pub const fn table(&self) -> &Table {
        &self.table
    }

    /// The exact sum of the amounts posted. A refund counts as a negative amount.
    #[must_use]
    pub const fn posted(&self) -> Money {
        self.posted
    }

    /// The total as the ledger holds it. In the naive variant it is a 32-bit field.
    ///
    /// # Errors
    /// None in the bounds of the parameters.
    pub fn total(&self) -> Result<Money, Error> {
        if self.naive {
            let minor = in_32_bits(self.posted.minor())?;
            Ok(Money::from_minor(minor, self.posted.currency()))
        } else {
            Ok(self.posted)
        }
    }

    /// The correct total of the lines posted until now.
    ///
    /// # Errors
    /// None in the bounds of the parameters.
    pub fn whole(&self) -> Result<Money, Error> {
        let mut volume = Money::zero(self.posted.currency());
        let mut rounded = volume;
        for line in self.lines.iter().filter(|l| l.posted) {
            volume = volume.checked_add(line.volume()?)?;
            if self.calculation == Calculation::Statement {
                rounded = rounded.checked_add(self.round(line.base, self.control_mode())?)?;
            }
        }
        match self.calculation {
            Calculation::Payment | Calculation::Split => Ok(volume),
            Calculation::Fee | Calculation::Interest => self.round(volume, self.rounding),
            Calculation::Statement => Ok(rounded),
            Calculation::Refund => Ok(Money::zero(self.posted.currency())),
        }
    }

    /// `true` when the total is correct and the fee and its refund add to zero.
    fn correct(&self) -> Result<bool, Error> {
        Ok(self.total()? == self.whole()?)
    }

    /// The rounding mode of `control`: a second one in the naive variant (MF-48).
    const fn control_mode(&self) -> RoundingMode {
        if self.naive {
            RoundingMode::HalfEven
        } else {
            self.rounding
        }
    }

    /// The number that divides `amount × rate units`.
    fn divisor(&self) -> Result<i128, Error> {
        if self.calculation == Calculation::Interest {
            RATE_SCALE
                .checked_mul(DAYS_IN_YEAR)
                .ok_or(Error::AmountOverflow)
        } else {
            Ok(RATE_SCALE)
        }
    }

    /// The fee or interest on `base`, rounded with `mode`. This is the only rounding point of
    /// the fixed variant.
    fn round(&self, base: Money, mode: RoundingMode) -> Result<Money, Error> {
        base.mul_div(self.rate.units(), self.divisor()?, mode)
    }

    /// The exact fee or interest on `base`, as `numerator / denominator` minor units.
    fn exact(&self, base: Money) -> Result<(i128, i128), Error> {
        let numerator = base
            .minor()
            .checked_mul(self.rate.units())
            .ok_or(Error::AmountOverflow)?;
        Ok((numerator, self.divisor()?))
    }

    /// Exact minor units as the table shows them.
    fn text(&self, exact: (i128, i128)) -> Result<String, Error> {
        shown(
            exact,
            self.posted.currency().exponent(),
            RoundingMode::HalfEven,
        )
    }

    /// `true` if the calculator waits for all lines, then posts one time.
    const fn in_batch(&self) -> bool {
        !self.naive && matches!(self.calculation, Calculation::Fee | Calculation::Interest)
    }

    fn line(&self, i: usize) -> Result<&Line, Error> {
        self.lines.get(i).ok_or(Error::UnknownRow)
    }
}

/// One of the two invariants.
struct Promise {
    id: Slug,
    refund: bool,
}

impl Invariant<State> for Promise {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &State) -> Result<Outcome, Error> {
        let zero = Money::zero(state.posted.currency());
        let is_refund = state.calculation == Calculation::Refund;
        if self.refund != is_refund || (is_refund && state.lines.iter().any(|l| !l.posted)) {
            return Outcome::new(zero, zero);
        }
        Outcome::new(state.total()?, state.whole()?)
    }
}

/// `digits / 10^places` as text, with no zeros at the end of the fraction. The minus sign is that
/// of the player's amounts.
pub(crate) fn decimal(digits: i128, places: u32) -> Result<String, Error> {
    let scale = 10_u128.checked_pow(places).ok_or(Error::AmountOverflow)?;
    let magnitude = digits.unsigned_abs();
    let whole = magnitude.checked_div(scale).ok_or(Error::DivideByZero)?;
    let rest = magnitude.checked_rem(scale).ok_or(Error::DivideByZero)?;
    let sign = if digits < 0 { "\u{2212}" } else { "" };
    if rest == 0 {
        return Ok(format!("{sign}{whole}"));
    }
    let width = usize::try_from(places).map_err(|_| Error::AmountOverflow)?;
    let fraction = format!("{rest:0width$}");
    Ok(format!("{sign}{whole}.{}", fraction.trim_end_matches('0')))
}

/// `numerator / denominator` minor units as text in the main unit of a currency with `exponent`
/// decimals, for the field `exact-eur`. It has at most four decimals more than a minor unit.
pub(crate) fn shown(
    (numerator, denominator): (i128, i128),
    exponent: u8,
    mode: RoundingMode,
) -> Result<String, Error> {
    // The whole part is separate, so the product stays small.
    let whole = numerator
        .checked_div(denominator)
        .ok_or(Error::DivideByZero)?;
    let rest = numerator
        .checked_rem(denominator)
        .and_then(|r| r.checked_mul(10_000))
        .ok_or(Error::AmountOverflow)?;
    let fraction = div_round(rest, denominator, mode)?;
    let digits = whole
        .checked_mul(10_000)
        .and_then(|w| w.checked_add(fraction))
        .ok_or(Error::AmountOverflow)?;
    decimal(digits, u32::from(exponent) + 4)
}

/// Sends one message, with the marker `marker` if there is one.
fn tell(
    state: &State,
    ctx: &mut Ctx<Msg>,
    (edge, op): (&str, &str),
    data: Msg,
    reference: Text,
    amount: Money,
    marker: Option<&str>,
) -> Result<(), Error> {
    let marker = marker_of(ctx, marker)?;
    let message = Message::new(EdgeId::new(edge)?, Slug::new(op)?, data)
        .reference(reference)
        .latency(state.latency)
        .amount(amount)
        .on_send(marker);
    ctx.send(message).map(|_| ())
}

fn marker_of(ctx: &mut Ctx<Msg>, name: Option<&str>) -> Result<Annotations, Error> {
    name.map_or(Ok(Annotations::NONE), |n| ctx.marker(n))
}

/// Adds a row to the table of the calculator.
fn add_row(
    state: &mut State,
    ctx: &mut Ctx<Msg>,
    key: &Text,
    exact: Option<&str>,
    posted: Option<Money>,
    marker: &str,
) -> Result<(), Error> {
    let mut fields = Fields::new();
    if let Some(text) = exact {
        let name = format!(
            "exact-{}",
            state.posted.currency().code().as_str().to_ascii_lowercase()
        );
        fields.insert(Slug::new(&name)?, Value::Text(Text::new(text)?))?;
    }
    if let Some(amount) = posted {
        fields.insert(Slug::new("posted")?, Value::Money(amount.to_wire()))?;
    }
    let marker = ctx.marker(marker)?;
    state.table.insert(ctx, key.as_str(), fields, marker)
}

fn is_naive(params: &Params) -> Result<bool, Error> {
    Ok(params.choice(VARIANT)? == "naive")
}

impl Decimals {
    /// The lines of the batch, in the order sent.
    fn batch(params: &Params, calculation: Calculation) -> Result<Vec<Line>, Error> {
        let amount = params.money(AMOUNT)?;
        let (factors, bulk): (Vec<i128>, i128) = match calculation {
            Calculation::Statement => (vec![1, 3, 5, 7], 0),
            Calculation::Split => (vec![1], 0),
            Calculation::Refund => (vec![1, -1], 0),
            Calculation::Payment | Calculation::Fee | Calculation::Interest => {
                let lines = params.quantity(LINES)?;
                let bulk = if lines > SEPARATE + 1 {
                    lines.checked_sub(SEPARATE).ok_or(Error::CounterOverflow)?
                } else {
                    0
                };
                let separate = lines.checked_sub(bulk).ok_or(Error::CounterOverflow)?;
                ((0..separate).map(|_| 1).collect(), bulk)
            }
        };
        let mut lines = Vec::new();
        for (n, factor) in (1_u32..).zip(factors) {
            let reference = if factor < 0 {
                Text::new(REFUND)?
            } else {
                Text::new(&format!("{}-{n}", calculation.prefix()))?
            };
            lines.push(Line {
                reference,
                base: amount.checked_mul_int(factor)?,
                count: 1,
                received: false,
                posted: false,
            });
        }
        if bulk > 0 {
            lines.push(Line {
                reference: Text::new(REST)?,
                base: amount,
                count: bulk,
                received: false,
                posted: false,
            });
        }
        Ok(lines)
    }

    /// `payments` sends line `i`.
    fn send(state: &State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        let line = state.line(i)?;
        let refund = line.base.is_negative();
        let (op, marker) = if refund {
            (REFUND, "refund-sent")
        } else if i > 0 && state.lines.get(i.saturating_add(1)).is_none() {
            ("line", "last-line-sent")
        } else {
            ("line", "start")
        };
        tell(
            state,
            ctx,
            (TO_CALCULATOR, op),
            Msg::Line(i),
            line.reference.clone(),
            line.volume()?.checked_abs()?,
            Some(marker),
        )
    }

    /// The calculator receives line `i`.
    fn calculate(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        state.lines.get_mut(i).ok_or(Error::UnknownRow)?.received = true;
        if state.calculation == Calculation::Split {
            return Self::divide(state, ctx, i);
        }
        if state.in_batch() {
            let line = state.line(i)?;
            let text = state.text(state.exact(line.volume()?)?)?;
            let key = line.reference.clone();
            add_row(state, ctx, &key, Some(&text), None, "accrued")?;
            return if state.lines.iter().all(|l| l.received) {
                Self::close(state, ctx)
            } else {
                Ok(())
            };
        }
        Self::one_line(state, ctx, i)
    }

    /// Calculates line `i` by itself, and posts it at once.
    fn one_line(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        let line = state.line(i)?;
        let (reference, base, count) = (line.reference.clone(), line.base, line.count);
        let currency = base.currency();
        let volume = line.volume()?;
        let mut on_post = None;
        let (text, one, on_row) = match state.calculation {
            Calculation::Payment if state.naive => {
                let (text, minor) = through_a_float(base.minor(), currency.exponent())?;
                if currency.exponent() != 2 {
                    on_post = Some("wrong-exponent");
                } else if minor != base.minor() {
                    on_post = Some("float-truncated");
                }
                // The float is the value of one line, so the bulk row does not show it.
                (
                    (count == 1).then_some(text),
                    Money::from_minor(minor, currency),
                    "float-read",
                )
            }
            Calculation::Payment => {
                let text = decimal(volume.minor(), u32::from(currency.exponent()))?;
                (Some(text), base, "exact-amount")
            }
            _ => {
                let exact = state.exact(base)?;
                let one = if state.naive && state.calculation == Calculation::Refund {
                    Money::from_minor(round_half_ceiling(exact.0, exact.1)?, currency)
                } else {
                    state.round(base, state.rounding)?
                };
                if one.is_zero() && exact.0 != 0 {
                    on_post = Some("rounded-to-zero");
                }
                if state.calculation == Calculation::Statement
                    && one != state.round(base, state.control_mode())?
                {
                    on_post = Some("mode-mismatch");
                }
                (
                    Some(state.text(state.exact(volume)?)?),
                    one,
                    "rounded-alone",
                )
            }
        };
        let amount = one.checked_mul_int(count)?;
        add_row(
            state,
            ctx,
            &reference,
            text.as_deref(),
            Some(amount),
            on_row,
        )?;
        let posting = Posting {
            reference,
            credit: None,
            amount,
        };
        Self::order(state, ctx, Some(i), vec![posting], on_post)
    }

    /// Rounds the total of the batch one time, and posts it.
    fn close(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let currency = state.posted.currency();
        let mut volume = Money::zero(currency);
        let mut floors = Vec::new();
        let mut weights = Vec::new();
        for line in &state.lines {
            let one = line.volume()?;
            weights.push(u64::try_from(one.minor()).map_err(|_| Error::AmountOverflow)?);
            volume = volume.checked_add(one)?;
            floors.push(state.round(one, RoundingMode::TowardZero)?);
        }
        let whole = state.round(volume, state.rounding)?;
        ctx.record_marker(Some(ActorId::new(CALCULATOR)?), "rounded-once")?;
        if state.calculation == Calculation::Interest {
            let posting = Posting {
                reference: Text::new("interest")?,
                credit: None,
                amount: whole,
            };
            return Self::order(state, ctx, None, vec![posting], None);
        }
        let parts = whole.allocate(&weights)?;
        let mut postings = Vec::new();
        for (line, amount) in state.lines.iter().zip(parts) {
            postings.push(Posting {
                reference: line.reference.clone(),
                credit: None,
                amount,
            });
        }
        // First each fee without its fraction, then the minor units that are left.
        for last in [false, true] {
            for (posting, floor) in postings.iter().zip(&floors) {
                let (amount, marker) = if last && posting.amount != *floor {
                    (posting.amount, Some("remainder-allocated"))
                } else {
                    (*floor, None)
                };
                let marker = marker_of(ctx, marker)?;
                let posted = Value::Money(amount.to_wire());
                let key = posting.reference.as_str();
                // The second pass writes no event for a fee that keeps its amount.
                state
                    .table
                    .update(ctx, key, &[("posted", posted)], marker)?;
            }
        }
        Self::order(state, ctx, None, postings, None)
    }

    /// Divides the payment `i` between the accounts.
    fn divide(state: &mut State, ctx: &mut Ctx<Msg>, i: usize) -> Result<(), Error> {
        let amount = state.line(i)?.base;
        let weights: Vec<u64> = state.weights.iter().map(|(_, w)| *w).collect();
        let sum = weights
            .iter()
            .try_fold(0_i128, |a, w| a.checked_add(i128::from(*w)))
            .ok_or(Error::AmountOverflow)?;
        let allocated = amount.allocate(&weights)?;
        let mut postings = Vec::new();
        let mut floor = Money::zero(amount.currency());
        for ((n, (account, weight)), part) in (1_u32..).zip(state.weights).zip(allocated) {
            let weight = i128::from(*weight);
            floor = floor.checked_add(amount.mul_div(weight, sum, RoundingMode::TowardZero)?)?;
            let part = if state.naive {
                amount.mul_div(weight, sum, state.rounding)?
            } else {
                part
            };
            let exact = amount
                .minor()
                .checked_mul(weight)
                .ok_or(Error::AmountOverflow)?;
            let reference = Text::new(&format!("part-{n}"))?;
            let marker = if state.naive {
                "rounded-alone"
            } else {
                "accrued"
            };
            let text = state.text((exact, sum))?;
            add_row(state, ctx, &reference, Some(&text), Some(part), marker)?;
            postings.push(Posting {
                reference,
                credit: Some(*account),
                amount: part,
            });
        }
        let marker = (!state.naive && floor != amount).then_some("remainder-allocated");
        Self::order(state, ctx, None, postings, marker)
    }

    /// The calculator tells the ledger what to post.
    fn order(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        line: Option<usize>,
        postings: Vec<Posting>,
        marker: Option<&str>,
    ) -> Result<(), Error> {
        let amount =
            Money::checked_sum(state.posted.currency(), postings.iter().map(|p| p.amount))?;
        let reference = match postings.as_slice() {
            [one] => one.reference.clone(),
            _ => Text::new("batch")?,
        };
        let data = Msg::Post(state.orders.len());
        let last = state.lines.iter().all(|l| l.received);
        let sent = if last {
            "last-post-sent"
        } else {
            "first-post-sent"
        };
        tell(
            state,
            ctx,
            (TO_LEDGER, "post"),
            data,
            reference,
            amount,
            marker.or(Some(sent)),
        )?;
        state.orders.push(Order { line, postings });
        Ok(())
    }

    /// The ledger posts an order. After the last one it sends the total to `control`.
    fn post(state: &mut State, ctx: &mut Ctx<Msg>, n: usize) -> Result<(), Error> {
        let order = state.orders.get(n).ok_or(Error::UnknownRow)?;
        let (debit, credit) = state.calculation.accounts();
        for posting in &order.postings {
            state.posted = state.posted.checked_add(posting.amount)?;
            if posting.amount.is_zero() {
                continue;
            }
            let credit = posting.credit.unwrap_or(credit);
            let amount = posting.amount.checked_abs()?;
            let legs = if posting.amount.is_negative() {
                [Leg::debit(credit, amount)?, Leg::credit(debit, amount)?]
            } else {
                [Leg::debit(debit, amount)?, Leg::credit(credit, amount)?]
            };
            let marker = ctx.marker(match posting.reference.as_str() {
                REST => "rest-posted",
                REFUND => "refund-posted",
                _ => "first-posted",
            })?;
            state
                .journal
                .post(ctx, posting.reference.as_str(), &legs, marker)?;
        }
        for (i, line) in state.lines.iter_mut().enumerate() {
            line.posted |= order.line.is_none_or(|n| n == i);
        }
        let total = state.total()?;
        if total != state.posted {
            ctx.record_marker(Some(ActorId::new(LEDGER)?), "total-wrapped")?;
        }
        if state.lines.iter().all(|l| l.posted) {
            tell(
                state,
                ctx,
                (TO_CONTROL, "total"),
                Msg::Total,
                Text::new("total")?,
                total,
                Some("total-sent"),
            )?;
        }
        Ok(())
    }

    /// `control` compares the total with its own.
    fn compare(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let (word, marker) = if state.correct()? {
            ("done", "totals-match")
        } else {
            ("break", "break-found")
        };
        let marker = ctx.marker(marker)?;
        state.control.set(ctx, word, marker).map(|_| ())
    }
}

impl Model for Decimals {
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
        &[FaultKind::Delay]
    }

    fn actors(&self, _: &Params) -> Result<Vec<Actor>, Error> {
        Ok(vec![
            actor(PAYMENTS, "service")?,
            actor(CALCULATOR, "service")?,
            actor(LEDGER, "ledger")?,
            actor(CONTROL, "service")?,
        ])
    }

    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        Ok(vec![
            edge(TO_CALCULATOR, PAYMENTS, CALCULATOR)?,
            edge(TO_LEDGER, CALCULATOR, LEDGER)?,
            edge(TO_CONTROL, LEDGER, CONTROL)?,
        ])
    }

    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        Ok(vec![
            Box::new(Promise {
                id: Slug::new(PARTS_EQUAL_WHOLE)?,
                refund: false,
            }),
            Box::new(Promise {
                id: Slug::new(CHARGE_REFUND_ZERO)?,
                refund: true,
            }),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let calculation = match params.choice(CALCULATION)? {
            "payment" => Calculation::Payment,
            "statement" => Calculation::Statement,
            "interest" => Calculation::Interest,
            "split" => Calculation::Split,
            "refund" => Calculation::Refund,
            _ => Calculation::Fee,
        };
        let state = State {
            naive: is_naive(params)?,
            calculation,
            rounding: match params.choice(ROUNDING)? {
                "half-even" => RoundingMode::HalfEven,
                _ => RoundingMode::HalfUp,
            },
            weights: match params.choice(SPLIT)? {
                "three-parts" => &[("seller-1", 1), ("seller-2", 1), ("seller-3", 1)],
                _ => &[("merchant", 70), ("platform", 30)],
            },
            rate: params.rate(RATE)?,
            latency: params.duration(LATENCY)?,
            lines: Self::batch(params, calculation)?,
            orders: Vec::new(),
            table: Table::new(ActorId::new(CALCULATOR)?, "lines")?,
            journal: Journal::new(ActorId::new(LEDGER)?),
            posted: Money::zero(params.money(AMOUNT)?.currency()),
            control: Status::new(ActorId::new(CONTROL)?, "waiting")?,
        };
        let gap = params.duration(GAP)?.as_millis();
        for (n, i) in (0_u64..).zip(0..state.lines.len()) {
            let after = gap.checked_mul(n).ok_or(Error::TimeOverflow)?;
            ctx.set_timer(
                ActorId::new(PAYMENTS)?,
                Duration::from_millis(after)?,
                Msg::Due(i),
            )?;
        }
        Ok(state)
    }

    fn handle(&self, state: &mut State, next: Next<Msg>, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        match next {
            Next::Woke(w) => match w.data {
                Msg::Due(i) => Self::send(state, ctx, i),
                _ => Ok(()),
            },
            Next::Delivered(d) => match d.data {
                Msg::Line(i) => Self::calculate(state, ctx, i),
                Msg::Post(n) => Self::post(state, ctx, n),
                Msg::Total => Self::compare(state, ctx),
                Msg::Due(_) => Ok(()),
            },
            // The model supports `delay` only.
            _ => Ok(()),
        }
    }
}
