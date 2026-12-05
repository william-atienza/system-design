//! Run values (P0-82, #173): a name for a value the cards quote and the run decides, such as the
//! random key of an idempotency lesson. The cards cite it as a literal, the one the default run
//! carries; on a re-run at another seed the player swaps the literal for the run's value.
//!
//! A run value is structure, not prose: the table names the literal, and where the trace carries
//! the value (the `field` of the payload of the event at `marker`, in `scenario`). The cards stay
//! plain Markdown with the literal in them: no template syntax in prose.

use core::fmt;

use serde::{Deserialize, Deserializer, Serialize};

use crate::ident::{Slug, checked_str};
use crate::limits::{MAX_RUN_LITERAL_LEN, MIN_RUN_LITERAL_LEN};

/// One declared run value.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RunValue {
    /// Stable name, unique in the lesson (`idempotency-key`).
    pub name: Slug,
    /// The text the cards use at the default seed: the value the default golden carries.
    pub literal: RunLiteral,
    /// The scenario whose trace carries the value.
    pub scenario: Slug,
    /// The marker of the event that carries it: the first event of the trace with this marker.
    pub marker: Slug,
    /// The payload field of that event that holds the value (`key`): a text field.
    pub field: Slug,
}

/// The literal of a run value: letters, digits, hyphens and underscores only, 4 to 40
/// characters, so that a card word either is the literal or is not (the same word characters
/// `sdc check` and the player split prose on).
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize)]
#[serde(transparent)]
pub struct RunLiteral(String);

impl RunLiteral {
    /// The literal as text.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl fmt::Display for RunLiteral {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

/// Whether `c` belongs to a word of a card, for run values: ASCII letters and digits, `-` and `_`.
#[must_use]
pub fn is_word_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '-' || c == '_'
}

fn check_literal(s: &str) -> Result<(), String> {
    let n = s.chars().count();
    if !(MIN_RUN_LITERAL_LEN..=MAX_RUN_LITERAL_LEN).contains(&n) {
        return Err(format!(
            "`{s}` has {n} characters; a run value literal has {MIN_RUN_LITERAL_LEN} to {MAX_RUN_LITERAL_LEN}"
        ));
    }
    if !s.chars().all(is_word_char) {
        return Err(format!(
            "`{s}` is not a run value literal: use letters, digits, hyphens and underscores only"
        ));
    }
    Ok(())
}

impl<'de> Deserialize<'de> for RunLiteral {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        checked_str(d, "a literal string, such as \"k-1578\"", check_literal).map(Self)
    }
}

/// The spelling of `s` that two spellings of one value share: lower case, with hyphens and
/// underscores dropped. `K-1578`, `k1578` and `k_1578` all give `k1578`.
#[must_use]
pub fn normalized(s: &str) -> String {
    s.chars()
        .filter(|c| *c != '-' && *c != '_')
        .map(|c| c.to_ascii_lowercase())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn literals() {
        for ok in ["k-1578", "tr_9", "ABCD", "k-0001-x"] {
            assert!(check_literal(ok).is_ok(), "{ok}");
        }
        for bad in [
            "",
            "abc",
            "k 1578",
            "k.1578",
            "k:1578",
            "é-1578",
            &"a".repeat(41),
        ] {
            assert!(check_literal(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn spellings_meet() {
        assert_eq!(normalized("K-1578"), "k1578");
        assert_eq!(normalized("k_1578"), normalized("k-1578"));
        assert_ne!(normalized("k-15789"), normalized("k-1578"));
    }
}
