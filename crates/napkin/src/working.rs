//! Shown working: the ordered lines every formula returns.
//!
//! A sheet is a ledger page: input lines, then step lines in the order they are computed, then
//! one or more result lines. Each line has a label, a value and a unit, and names the rounding
//! mode when the line was rounded. The calculator (P1-83) draws these lines and `sdc` (P1-84)
//! compares them with the figures in guides, so the labels and units are part of the contract.

use alloc::string::String;
use alloc::vec::Vec;

use sim_core::{Money, Rate, RoundingMode};

use crate::error::Error;

/// Which formula set produced a working.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Sheet {
    /// Peak transactions per second ([`crate::tps`]).
    PeakTps,
    /// Storage growth ([`crate::storage`]).
    StorageGrowth,
    /// Latency budget ([`crate::latency`]).
    LatencyBudget,
    /// Availability of serial and redundant components ([`crate::availability`]).
    Availability,
    /// Cost per transaction ([`crate::cost`]).
    CostPerTransaction,
    /// Runtime efficiency ranges ([`crate::runtime`]).
    RuntimeEfficiency,
}

impl Sheet {
    /// All sheets, in the order the calculator shows them.
    pub const ALL: [Self; 6] = [
        Self::PeakTps,
        Self::StorageGrowth,
        Self::LatencyBudget,
        Self::Availability,
        Self::CostPerTransaction,
        Self::RuntimeEfficiency,
    ];

    /// A stable slug, used on the WebAssembly boundary and in guide front matter.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::PeakTps => "peak-tps",
            Self::StorageGrowth => "storage-growth",
            Self::LatencyBudget => "latency-budget",
            Self::Availability => "availability",
            Self::CostPerTransaction => "cost-per-transaction",
            Self::RuntimeEfficiency => "runtime-efficiency",
        }
    }

    /// The sheet for a slug.
    #[must_use]
    pub fn from_slug(slug: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|s| s.as_str() == slug)
    }
}

/// The role of a line on the sheet.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Kind {
    /// A value the caller supplied, echoed so the working reads on its own.
    Input,
    /// An intermediate value.
    Step,
    /// A result: drawn underlined twice.
    Result,
}

impl Kind {
    /// A stable slug.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Input => "input",
            Self::Step => "step",
            Self::Result => "result",
        }
    }
}

/// The unit of a line's value. Money lines carry their currency in the value itself.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Unit {
    /// Transactions per day.
    TxPerDay,
    /// Transactions per second.
    TxPerSecond,
    /// Transactions per month.
    TxPerMonth,
    /// A multiplier, such as a peak factor of 3.
    Factor,
    /// A fraction between 0 and 1, such as an availability of 0.999.
    Ratio,
    /// A percentage: the ratio times 100.
    Percent,
    /// Records per day.
    RecordsPerDay,
    /// Bytes per record.
    BytesPerRecord,
    /// Bytes per day.
    BytesPerDay,
    /// Bytes.
    Bytes,
    /// Days.
    Days,
    /// Stored copies of the data.
    Copies,
    /// Replicas in a redundant group.
    Replicas,
    /// Milliseconds.
    Milliseconds,
    /// Seconds of downtime per 365-day year.
    SecondsPerYear,
    /// Money per month.
    MoneyPerMonth,
    /// Money per transaction.
    MoneyPerTransaction,
    /// Requests per second.
    RequestsPerSecond,
    /// CPU milliseconds per request.
    CpuMsPerRequest,
    /// CPU cores kept busy.
    Cores,
    /// Mebibytes of memory.
    Mebibytes,
    /// Running instances.
    Instances,
}

impl Unit {
    /// A stable slug.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::TxPerDay => "tx-per-day",
            Self::TxPerSecond => "tx-per-second",
            Self::TxPerMonth => "tx-per-month",
            Self::Factor => "factor",
            Self::Ratio => "ratio",
            Self::Percent => "percent",
            Self::RecordsPerDay => "records-per-day",
            Self::BytesPerRecord => "bytes-per-record",
            Self::BytesPerDay => "bytes-per-day",
            Self::Bytes => "bytes",
            Self::Days => "days",
            Self::Copies => "copies",
            Self::Replicas => "replicas",
            Self::Milliseconds => "ms",
            Self::SecondsPerYear => "seconds-per-year",
            Self::MoneyPerMonth => "money-per-month",
            Self::MoneyPerTransaction => "money-per-transaction",
            Self::RequestsPerSecond => "requests-per-second",
            Self::CpuMsPerRequest => "cpu-ms-per-request",
            Self::Cores => "cores",
            Self::Mebibytes => "mib",
            Self::Instances => "instances",
        }
    }
}

/// An inclusive range of whole numbers, `low ≤ high`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Range {
    low: i128,
    high: i128,
}

impl Range {
    /// The range `low..=high`.
    ///
    /// # Errors
    /// [`Error::InvalidRange`] naming `field` if `low > high`.
    pub const fn new(low: i128, high: i128, field: &'static str) -> Result<Self, Error> {
        if low > high {
            Err(Error::InvalidRange(field))
        } else {
            Ok(Self { low, high })
        }
    }

    /// The range holding one value.
    #[must_use]
    pub const fn exactly(value: i128) -> Self {
        Self {
            low: value,
            high: value,
        }
    }

    /// The low end.
    #[must_use]
    pub const fn low(self) -> i128 {
        self.low
    }

    /// The high end.
    #[must_use]
    pub const fn high(self) -> i128 {
        self.high
    }
}

/// A line's value.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Value {
    /// A whole number.
    Integer(i128),
    /// A decimal with 18 fractional digits, held as a [`Rate`].
    Decimal(Rate),
    /// An amount of money.
    Money(Money),
    /// A range of whole numbers.
    Range(Range),
}

/// One line of working.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Line {
    /// Input, step or result.
    pub kind: Kind,
    /// What the line is, in words, such as "Average TPS (daily ÷ 86,400 s)".
    pub label: String,
    /// The value.
    pub value: Value,
    /// The unit.
    pub unit: Unit,
    /// The rounding mode, when computing this line has a rounding step; `None` when the
    /// line is exact by construction.
    pub rounding: Option<RoundingMode>,
}

/// A formula's full working: its sheet and its lines in order.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Working {
    /// The formula set.
    pub sheet: Sheet,
    /// Lines in reading order: each input comes before the steps that use it, and the
    /// results come last.
    pub lines: Vec<Line>,
}

impl Working {
    pub(crate) const fn new(sheet: Sheet) -> Self {
        Self {
            sheet,
            lines: Vec::new(),
        }
    }

    pub(crate) fn push(
        &mut self,
        kind: Kind,
        label: impl Into<String>,
        value: Value,
        unit: Unit,
        rounding: Option<RoundingMode>,
    ) {
        self.lines.push(Line {
            kind,
            label: label.into(),
            value,
            unit,
            rounding,
        });
    }

    /// The result lines, in order.
    pub fn results(&self) -> impl Iterator<Item = &Line> {
        self.lines.iter().filter(|l| l.kind == Kind::Result)
    }

    /// The first line with this label.
    #[must_use]
    pub fn line(&self, label: &str) -> Option<&Line> {
        self.lines.iter().find(|l| l.label == label)
    }
}
