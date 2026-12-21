//! Run values (P0-82, #173): a name for a value the cards quote and the run decides, such as the
//! random key of an idempotency lesson. The cards cite it as a literal, the one the default run
//! carries; on a re-run at another seed the player swaps the literal for the run's value.
//!
//! A run value is structure, not prose: the table names the literal, and where the trace carries
//! the value (the `field` of the payload of the event at `marker`, in `scenario`). The cards stay
//! plain Markdown with the literal in them: no template syntax in prose.
//!
//! A run value may name a money field of the trace instead (#267): it then has `money`, the amount
//! of the default run, in place of `literal`. A step's app view shows such an amount, formatted by
//! the site; the cards never cite it, so it takes no part in the word rule of the literals.

use core::fmt;

use serde::{Deserialize, Deserializer, Serialize};

use crate::ident::{Slug, checked_str};
use crate::limits::{MAX_RUN_LITERAL_LEN, MIN_RUN_LITERAL_LEN};
use crate::money::Money;

/// One declared run value.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(try_from = "RunValueFields", into = "RunValueFields")]
pub struct RunValue {
    /// Stable name, unique in the lesson (`idempotency-key`).
    pub name: Slug,
    /// What the default golden carries: written as `literal` or as `money`, exactly one.
    pub content: RunContent,
    /// The scenario whose trace carries the value.
    pub scenario: Slug,
    /// The marker of the event that carries it: the first event of the trace with this marker.
    pub marker: Slug,
    /// The payload field of that event that holds the value: a text field (`key`) for a literal,
    /// a money field (`amount`) for money.
    pub field: Slug,
}

impl RunValue {
    /// The text the cards use at the default seed, unless the value is money.
    #[must_use]
    pub fn literal(&self) -> Option<&RunLiteral> {
        match &self.content {
            RunContent::Literal(l) => Some(l),
            RunContent::Money(_) => None,
        }
    }
}

/// What a run value holds at the default seed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RunContent {
    /// `literal = "k-1578"`: a word the cards cite, from a text field of the trace.
    Literal(RunLiteral),
    /// `money = { minor = "12000", currency = "EUR" }` (schema 1.2, #267): an amount an app view
    /// shows, from a money field of the trace.
    Money(Money),
}

/// The keys of a `[[run_values]]` entry as written.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename = "RunValue", deny_unknown_fields)]
struct RunValueFields {
    name: Slug,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    literal: Option<RunLiteral>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    money: Option<Money>,
    scenario: Slug,
    marker: Slug,
    field: Slug,
}

impl TryFrom<RunValueFields> for RunValue {
    type Error = String;

    fn try_from(f: RunValueFields) -> Result<Self, String> {
        let content = match (f.literal, f.money) {
            (Some(l), None) => RunContent::Literal(l),
            (None, Some(m)) => RunContent::Money(m),
            (literal, _) => {
                return Err(format!(
                    "run value `{}` has {}: write exactly one, literal for a word of the cards or money for an amount on an app screen",
                    f.name,
                    if literal.is_some() {
                        "both literal and money"
                    } else {
                        "neither literal nor money"
                    }
                ));
            }
        };
        Ok(Self {
            name: f.name,
            content,
            scenario: f.scenario,
            marker: f.marker,
            field: f.field,
        })
    }
}

impl From<RunValue> for RunValueFields {
    fn from(v: RunValue) -> Self {
        let (literal, money) = match v.content {
            RunContent::Literal(l) => (Some(l), None),
            RunContent::Money(m) => (None, Some(m)),
        };
        Self {
            name: v.name,
            literal,
            money,
            scenario: v.scenario,
            marker: v.marker,
            field: v.field,
        }
    }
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
