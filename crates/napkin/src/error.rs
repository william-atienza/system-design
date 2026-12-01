//! The one error type every formula returns.

use core::fmt;

/// Why a formula could not produce its working.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Error {
    /// An intermediate or final value does not fit in 128 bits.
    Overflow,
    /// A divisor was zero, such as a month with no transactions.
    DivideByZero,
    /// Two amounts are in different currencies.
    CurrencyMismatch,
    /// An input is outside its allowed domain. The field names the input.
    InvalidInput(&'static str),
    /// A range has its low end above its high end. The field names the input.
    InvalidRange(&'static str),
    /// Any other error from the money types.
    Money(sim_core::Error),
}

impl Error {
    /// A stable slug for the error, for the WebAssembly boundary and for `sdc`.
    #[must_use]
    pub const fn code(self) -> &'static str {
        match self {
            Self::Overflow => "overflow",
            Self::DivideByZero => "divide-by-zero",
            Self::CurrencyMismatch => "currency-mismatch",
            Self::InvalidInput(_) => "invalid-input",
            Self::InvalidRange(_) => "invalid-range",
            Self::Money(_) => "invalid-money",
        }
    }
}

impl From<sim_core::Error> for Error {
    fn from(e: sim_core::Error) -> Self {
        match e {
            sim_core::Error::AmountOverflow => Self::Overflow,
            sim_core::Error::DivideByZero => Self::DivideByZero,
            sim_core::Error::CurrencyMismatch => Self::CurrencyMismatch,
            other => Self::Money(other),
        }
    }
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidInput(field) => write!(f, "invalid input: {field}"),
            Self::InvalidRange(field) => write!(f, "range low end above high end: {field}"),
            Self::Money(e) => write!(f, "money: {e}"),
            other => f.write_str(other.code()),
        }
    }
}
