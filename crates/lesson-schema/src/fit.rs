//! Fit notes: how well one design fits one technology or language (P0-34, ADR-004 rule 2).
//!
//! A fit is its own note, `kb/fits/<design>--<target>.md`, because the edge carries attributes
//! that a wikilink list cannot: a level, the reason, the caveats, the evidence and the
//! operating cost. Phases 2 and 3 read the same fit notes in both directions.

use serde::{Serialize, Serializer};

use crate::note::{NoteId, NoteKind};

/// The note type a fit starts from.
pub const FIT_SOURCE: NoteKind = NoteKind::Design;
/// The note types a fit may point at.
pub const FIT_TARGETS: &[NoteKind] = &[NoteKind::Technology, NoteKind::Language];
/// What separates the two ids in a fit note's filename.
pub const FIT_SEPARATOR: &str = "--";

/// The five fit levels, written as the numbers 0 to 4 in `level`.
///
/// The plan names the levels and fixes the range but not the mapping; this is the recorded
/// mapping (P0-34 open question, for P2-01 to confirm).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum FitLevel {
    /// 0: the target works against the design; do not build it there.
    Avoid,
    /// 1: possible, but the target's model works against the design at every step.
    FightsYou,
    /// 2: can be built with notable extra work or caveats.
    Workable,
    /// 3: fits well; the team adds a small, known amount.
    Good,
    /// 4: the target provides the design, or its core mechanism, as a built-in feature.
    Native,
}

impl FitLevel {
    /// Every level, from 0 to 4.
    pub const ALL: &'static [Self] = &[
        Self::Avoid,
        Self::FightsYou,
        Self::Workable,
        Self::Good,
        Self::Native,
    ];

    /// The number written in `level`.
    #[must_use]
    pub const fn number(self) -> u8 {
        match self {
            Self::Avoid => 0,
            Self::FightsYou => 1,
            Self::Workable => 2,
            Self::Good => 3,
            Self::Native => 4,
        }
    }

    /// The level's name in the fit rubric.
    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::Avoid => "avoid",
            Self::FightsYou => "fights you",
            Self::Workable => "workable",
            Self::Good => "good",
            Self::Native => "native",
        }
    }

    /// The level for a number from 0 to 4.
    #[must_use]
    pub fn from_number(n: u64) -> Option<Self> {
        Self::ALL
            .iter()
            .copied()
            .find(|l| u64::from(l.number()) == n)
    }
}

impl Serialize for FitLevel {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_u8(self.number())
    }
}

words! {
    /// The cost of operating the design on the target, beyond building it: what the team must
    /// run, monitor and repair. A coarse scale, so that two fits can be compared.
    OpsCost {
        /// Little beyond what the target already needs.
        Low => "low",
        /// A component or routine the team must own (a relay, a sweeper, a cleanup job).
        Medium => "medium",
        /// Dedicated operational work: capacity planning, manual repair or specialist skills.
        High => "high",
    }
}

/// The properties only a fit note has.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Fit {
    /// The design that is rated.
    pub design: NoteId,
    /// The technology or language it is rated against.
    pub target: NoteId,
    /// How well it fits.
    pub level: FitLevel,
    /// Why the level is what it is. Plain text.
    pub why: String,
    /// What the team must watch for. At least one. Plain text.
    pub caveats: Vec<String>,
    /// Where the claim can be checked: documentation, a lab, a lesson. At least one. Plain
    /// text; an address in it is shown as text, never as a link.
    pub evidence: Vec<String>,
    /// The cost of operating it.
    pub ops_cost: OpsCost,
}
