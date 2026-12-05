//! Steps: one card type, one anatomy part, one trace marker ("Step card typology"); and the
//! "you will be able to" outcomes the learning checklist ticks as steps complete (schema 1.1).
//! A step's card title and body, and an outcome's text, are prose in `steps.<lang>.md`.

use core::fmt;

use serde::{Deserialize, Serialize};

use crate::ident::Slug;

/// One narration step.
///
/// The step id is also its prose reference: `steps.<lang>.md` has one section per step id
/// (ADR-003 rule 1), and `sdc check` matches the two in both directions.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Step {
    /// Stable id, unique in the lesson; the heading id in `steps.<lang>.md`.
    pub id: Slug,
    /// The anatomy part the step belongs to. The lesson must have that part.
    pub part: PartName,
    /// The card type, exactly one of six.
    pub card: CardType,
    /// The trace marker the step binds to; `sdc build` checks it exists in the trace of the
    /// scenario the step's part plays (the part's own, else the fix scenario). The build writes
    /// that scenario into `lesson.json` as `steps[].scenario`.
    pub marker: Slug,
}

/// One "you will be able to" item of the learning checklist (schema 1.1). The checklist ticks
/// it when the step that teaches it completes. Its text is localised prose: the `## Outcomes`
/// section of each `steps.<lang>.md`, keyed by this id (ruling on #103). The id is stable:
/// the player, stored progress and `sd-outcome` events key on it, so renaming one is a
/// breaking change for stored progress.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Outcome {
    /// Stable id, unique among the outcomes.
    pub id: Slug,
    /// The id of the step that teaches it.
    pub step: Slug,
}

/// The six step card types. The type sets the card's label and accent.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum CardType {
    /// What the system is doing now, and what we expect.
    Situation,
    /// What just went wrong, as a money or compliance outcome.
    Failure,
    /// How the design under study works at this step.
    Mechanism,
    /// What this costs: latency, storage, complexity, operations.
    TradeOff,
    /// A choice point with options and when each applies.
    Decision,
    /// What an auditor or regulator could verify from this state.
    Evidence,
}

/// The nine anatomy parts ("Lesson anatomy"), in order. The identifiers are the keys of the
/// `[parts]` table.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PartName {
    /// 1. Stakes: the money failure in one sentence, with an amount.
    Stakes,
    /// 2. Naive design, on the happy path.
    Naive,
    /// 3. Break it: a fault makes the naive design lose or create money.
    Break,
    /// 4. The fix, under the same fault.
    Fix,
    /// 5. Alternatives, compared with the fix one pair at a time.
    Alternatives,
    /// 6. Trade-off table.
    TradeOffs,
    /// 7. When not to use.
    WhenNot,
    /// 8. Compliance notes.
    Compliance,
    /// 9. Decide: three to five questions.
    Decide,
}

impl PartName {
    /// Every part, in anatomy order.
    pub const ALL: [Self; 9] = [
        Self::Stakes,
        Self::Naive,
        Self::Break,
        Self::Fix,
        Self::Alternatives,
        Self::TradeOffs,
        Self::WhenNot,
        Self::Compliance,
        Self::Decide,
    ];

    /// The part's number in the anatomy, 1 to 9.
    #[must_use]
    pub fn number(self) -> u8 {
        match self {
            Self::Stakes => 1,
            Self::Naive => 2,
            Self::Break => 3,
            Self::Fix => 4,
            Self::Alternatives => 5,
            Self::TradeOffs => 6,
            Self::WhenNot => 7,
            Self::Compliance => 8,
            Self::Decide => 9,
        }
    }

    /// The key in the `[parts]` table.
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Stakes => "stakes",
            Self::Naive => "naive",
            Self::Break => "break",
            Self::Fix => "fix",
            Self::Alternatives => "alternatives",
            Self::TradeOffs => "trade-offs",
            Self::WhenNot => "when-not",
            Self::Compliance => "compliance",
            Self::Decide => "decide",
        }
    }
}

impl fmt::Display for PartName {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}
