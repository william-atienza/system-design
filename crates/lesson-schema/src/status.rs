//! Review state ("Content status") and the schema version.

use core::fmt;

use serde::{Deserialize, Deserializer, Serialize};

use crate::ident::checked_str;

/// The content review state. Separate from task status.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ReviewState {
    /// Not yet wired or not yet through peer review. Not published.
    Draft,
    /// Published, but the SME gate has not passed. Shown with an "Unreviewed" badge.
    Unreviewed,
    /// The Fintech SME Reviewer passed it; the SME Verifier has not yet signed.
    SmeReviewed,
    /// The SME Verifier signed, on the date in `verified_on`.
    Verified,
}

impl ReviewState {
    /// The identifier as written in `lesson.toml`.
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Draft => "draft",
            Self::Unreviewed => "unreviewed",
            Self::SmeReviewed => "sme-reviewed",
            Self::Verified => "verified",
        }
    }
}

impl fmt::Display for ReviewState {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// `major.minor` of the lesson schema, as a string: `"1.0"`. Major 1 only.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(transparent)]
pub struct SchemaVersion(String);

impl SchemaVersion {
    /// The version as text.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

fn check_version(s: &str) -> Result<(), String> {
    let minor = s.strip_prefix("1.").unwrap_or_default();
    let b = minor.as_bytes();
    let ok = minor == "0"
        || (matches!(b.first(), Some(b'1'..=b'9'))
            && b.len() <= 4
            && b.iter().all(u8::is_ascii_digit));
    if ok {
        Ok(())
    } else {
        Err(format!(
            "`{s}` is not a supported schema version; this reader supports \"1.<minor>\", written as \"{}\"",
            crate::SCHEMA_VERSION
        ))
    }
}

impl<'de> Deserialize<'de> for SchemaVersion {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        checked_str(d, "a version string, such as \"1.0\"", check_version).map(Self)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions() {
        for ok in ["1.0", "1.1", "1.9999"] {
            assert!(check_version(ok).is_ok(), "{ok}");
        }
        for bad in ["1", "1.", "1.01", "2.0", "1.0.0", "1.10000", "v1.0"] {
            assert!(check_version(bad).is_err(), "{bad}");
        }
    }
}
