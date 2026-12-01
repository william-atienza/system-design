//! Money in content: `{ minor = "12000", currency = "EUR" }` (ADR-003 rule 3).
//!
//! The amount is a canonical decimal string of integer minor units. A TOML float, a TOML
//! integer or a JSON number is rejected, with a message that shows the correct form.

use core::fmt;

use serde::{Deserialize, Deserializer, Serialize, Serializer};

use crate::ident::checked_str;
use crate::limits::MAX_MINOR_DIGITS;

/// The `expecting` text for money amounts; `sdc` quotes it to authors.
pub(crate) const MINOR_FORM: &str =
    "a string of integer minor units, such as minor = \"12000\" (never a number)";

/// A whole number of minor units: `"12000"` is 120.00 in a two-decimal currency.
///
/// Canonical form only: no leading zeros, no plus sign, no `-0`, at most 18 digits, so every
/// amount fits an `i64`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct MinorUnits(i64);

impl MinorUnits {
    /// Reads canonical minor units; the error says what is wrong.
    pub(crate) fn parse(s: &str) -> Result<Self, String> {
        check_minor(s)?;
        // At most 18 digits always fits an i64; the error arm cannot be reached.
        s.parse::<i64>()
            .map(Self)
            .map_err(|e| format!("`{s}`: {e}"))
    }

    /// The amount as an integer.
    #[must_use]
    pub fn get(self) -> i64 {
        self.0
    }
}

pub(crate) fn check_minor(s: &str) -> Result<(), String> {
    let digits = s.strip_prefix('-').unwrap_or(s);
    let canonical = s == "0"
        || (matches!(digits.as_bytes().first(), Some(b'1'..=b'9'))
            && digits.bytes().all(|c| c.is_ascii_digit()));
    if !canonical {
        return Err(format!(
            "`{s}` is not integer minor units: write digits only, with no decimal point, leading zero or plus sign, such as minor = \"12000\""
        ));
    }
    if digits.len() > MAX_MINOR_DIGITS {
        return Err(format!("`{s}` has more than {MAX_MINOR_DIGITS} digits"));
    }
    Ok(())
}

impl<'de> Deserialize<'de> for MinorUnits {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let s = checked_str(d, MINOR_FORM, check_minor)?;
        Self::parse(&s).map_err(serde::de::Error::custom)
    }
}

impl Serialize for MinorUnits {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.collect_str(&self.0)
    }
}

impl fmt::Display for MinorUnits {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

pub(crate) fn check_currency(s: &str) -> Result<(), String> {
    let b = s.as_bytes();
    let ok = b.len() == 3 && b.iter().all(u8::is_ascii_uppercase) && b.first() != Some(&b'X');
    if ok {
        Ok(())
    } else {
        Err(format!(
            "`{s}` is not an ISO 4217 code with a minor unit: three upper-case letters, not an X code, such as \"EUR\""
        ))
    }
}

/// An ISO 4217 alphabetic code with a defined minor unit: three upper-case letters, not one of
/// the `X` codes (`XAU`, `XXX`), which have none.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize)]
#[serde(transparent)]
pub struct Currency(String);

impl Currency {
    /// Reads a currency code; the error says what is wrong.
    pub(crate) fn parse(s: &str) -> Result<Self, String> {
        check_currency(s).map(|()| Self(s.to_owned()))
    }

    /// The code as text.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl<'de> Deserialize<'de> for Currency {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        checked_str(d, "a currency code string, such as \"EUR\"", check_currency).map(Self)
    }
}

/// An amount and its currency, side by side.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Money {
    /// Integer minor units, as a string.
    pub minor: MinorUnits,
    /// ISO 4217 code.
    pub currency: Currency,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn canonical_minor_units() {
        for ok in [
            "0",
            "1",
            "-1",
            "12000",
            "999999999999999999",
            "-999999999999999999",
        ] {
            assert!(check_minor(ok).is_ok(), "{ok}");
        }
        for bad in [
            "",
            "-",
            "-0",
            "+1",
            "01",
            "1.0",
            "1e3",
            " 1",
            "1000000000000000000",
        ] {
            assert!(check_minor(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn currencies() {
        assert!(check_currency("EUR").is_ok());
        for bad in ["eur", "EU", "EURO", "XAU", "XXX", "E1R"] {
            assert!(check_currency(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn money_rejects_numbers() {
        #[derive(Debug, Deserialize)]
        struct Doc {
            amount: Money,
        }
        for src in [
            "amount = { minor = 120.0, currency = \"EUR\" }",
            "amount = { minor = 12000, currency = \"EUR\" }",
            "amount = 120.0",
        ] {
            let err = toml::from_str::<Doc>(src).unwrap_err().to_string();
            assert!(
                err.contains("minor") || err.contains("struct Money"),
                "{src}: {err}"
            );
        }
        let ok: Doc = toml::from_str("amount = { minor = \"12000\", currency = \"EUR\" }").unwrap();
        assert_eq!(ok.amount.minor.get(), 12000);
    }
}
