//! `Currency`: an ISO 4217 code with its minor-unit exponent from the pinned table.

use core::fmt;

use super::iso4217;
use crate::error::Error;
use crate::trace::CurrencyCode;

/// A currency the engine can hold money in: an ISO 4217 code and its exponent.
///
/// The exponent comes from [`iso4217::TABLE`], never from an assumption: JPY has 0, EUR and
/// PHP have 2, KWD has 3 (MF-34).
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Currency {
    code: CurrencyCode,
    exponent: u8,
}

impl Currency {
    /// Looks `code` up in the pinned table.
    ///
    /// # Errors
    /// [`Error::UnknownCurrency`] if the code is not in the table.
    pub fn from_code(code: &str) -> Result<Self, Error> {
        // The table is stricter than the wire rule CurrencyCode::new applies (the contract
        // denylist): a code can be valid in a trace and still unknown to the money types.
        let exponent = iso4217::exponent(code).ok_or(Error::UnknownCurrency)?;
        let code = CurrencyCode::new(code).map_err(|_| Error::UnknownCurrency)?;
        Ok(Self { code, exponent })
    }

    /// The wire code.
    #[must_use]
    pub const fn code(self) -> CurrencyCode {
        self.code
    }

    /// Number of decimal places in one major unit (0 to 4).
    #[must_use]
    pub const fn exponent(self) -> u8 {
        self.exponent
    }

    /// Minor units in one major unit: 10 to the power of the exponent.
    #[must_use]
    pub const fn minor_per_major(self) -> i128 {
        match self.exponent {
            0 => 1,
            1 => 10,
            2 => 100,
            3 => 1_000,
            _ => 10_000,
        }
    }
}

impl fmt::Display for Currency {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.code.as_str())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lookup() {
        let jpy = Currency::from_code("JPY").unwrap();
        assert_eq!((jpy.exponent(), jpy.minor_per_major()), (0, 1));
        let kwd = Currency::from_code("KWD").unwrap();
        assert_eq!((kwd.exponent(), kwd.minor_per_major()), (3, 1_000));
        assert_eq!(Currency::from_code("XAU"), Err(Error::UnknownCurrency));
        assert_eq!(Currency::from_code("ZZZ"), Err(Error::UnknownCurrency));
        // Pinned split: the wire accepts any code the contract does; money needs the table.
        assert!(CurrencyCode::new("ZZZ").is_ok());
        assert!(CurrencyCode::new("HRK").is_ok());
        assert_eq!(Currency::from_code("HRK"), Err(Error::UnknownCurrency));
        let eur = Currency::from_code("EUR").unwrap();
        assert_eq!(alloc::format!("{eur}"), "EUR");
    }
}
