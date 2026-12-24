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
    /// Every state, in review order.
    pub const ALL: &'static [Self] = &[
        Self::Draft,
        Self::Unreviewed,
        Self::SmeReviewed,
        Self::Verified,
    ];

    /// The identifier as written in `lesson.toml`.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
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

/// `major.minor` of the lesson schema, as a string. This reader accepts the versions in
/// [`crate::LESSON_SCHEMA_VERSIONS`]: `"1.0"`, `"1.1"` (P0-82: step card text and checklist
/// outcomes), `"1.2"` (P0-83: step companions), `"1.3"` (P1-279: the step field `inspect`) and
/// `"1.4"` (P1-279, slice 2: field notes).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(transparent)]
pub struct SchemaVersion(String);

impl SchemaVersion {
    /// The version as text.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// Whether the lesson may carry the 1.1 additions: `[[outcomes]]`, step titles and
    /// outcome texts (schema 1.1 and later).
    #[must_use]
    pub fn has_step_text(&self) -> bool {
        self.0 != "1.0"
    }

    /// Whether the lesson may carry the 1.2 additions: the step companions `stage`, `predict`,
    /// `app` and `lens`, and the predict and lens texts (schema 1.2 and later).
    #[must_use]
    pub fn has_companions(&self) -> bool {
        !matches!(self.0.as_str(), "1.0" | "1.1")
    }

    /// Whether a step of the lesson may carry `inspect = true` (schema 1.3 and later).
    #[must_use]
    pub fn has_inspect(&self) -> bool {
        self.has_companions() && self.0 != "1.2"
    }

    /// Whether the steps files may carry field notes (schema 1.4 and later).
    #[must_use]
    pub fn has_field_notes(&self) -> bool {
        self.has_inspect() && self.0 != "1.3"
    }
}

fn check_version(s: &str) -> Result<(), String> {
    if crate::LESSON_SCHEMA_VERSIONS.contains(&s) {
        Ok(())
    } else {
        Err(format!(
            "`{s}` is not a supported schema version; this reader supports \"{}\"",
            crate::LESSON_SCHEMA_VERSIONS.join("\", \"")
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
        assert!(check_version("1.0").is_ok());
        assert!(check_version("1.1").is_ok());
        assert!(check_version("1.2").is_ok());
        assert!(check_version("1.3").is_ok());
        assert!(check_version("1.4").is_ok());
        for bad in [
            "1", "1.", "1.01", "1.10", "1.5", "1.7", "2.0", "1.0.0", "1.10000", "v1.0",
        ] {
            assert!(check_version(bad).is_err(), "{bad}");
        }
    }
}
