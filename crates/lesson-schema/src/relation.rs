//! The closed relation vocabulary of the knowledge graph (P0-34, ADR-004).
//!
//! A relation is a frontmatter property holding a list of `[[wikilinks]]`. Each one has a
//! direction, the note types it may start from, the note types it may point at, and a symmetry
//! rule. Nothing else creates a typed edge: body links never do, and an unknown relation name
//! is an unknown property, which the note reader refuses.
//!
//! The vocabulary is built to state design trade-offs: what else could be used
//! (`alternatives`), what a design needs (`requires`), what it combines with
//! (`composes_with`), which money failures it removes (`mitigates`) and which it brings with it
//! (`exposes_to`). How well a design fits a technology or language is a fit note
//! ([`crate::Fit`]), because that edge carries attributes.

use crate::note::NoteKind;

words! {
    /// A simple typed relation: a frontmatter list of wikilinks.
    Relation {
        /// Other notes that solve the same problem. Symmetric: both notes list each other.
        Alternatives => "alternatives",
        /// Notes this one cannot work without. Directed.
        Requires => "requires",
        /// Notes this one is commonly combined with. Symmetric.
        ComposesWith => "composes_with",
        /// Failure modes this note prevents, contains or detects. Directed, to `failure-mode`.
        Mitigates => "mitigates",
        /// Failure modes this note brings with it, which its user must then handle. Directed,
        /// to `failure-mode`. The cost side of `mitigates`.
        ExposesTo => "exposes_to",
    }
}

impl Relation {
    /// Whether the relation is symmetric: when A lists B, B must list A. `sdc graph` (P0-36)
    /// reports a one-way entry.
    #[must_use]
    pub const fn is_symmetric(self) -> bool {
        matches!(self, Self::Alternatives | Self::ComposesWith)
    }

    /// The note types this relation may be written on.
    #[must_use]
    pub const fn sources(self) -> &'static [NoteKind] {
        use NoteKind::{Control, Design, Language, Pattern, Technology};
        match self {
            Self::Alternatives => &[Design, Pattern, Technology, Language, Control],
            Self::Requires | Self::ExposesTo => &[Design, Pattern, Technology],
            Self::ComposesWith => &[Design, Pattern],
            Self::Mitigates => &[Design, Pattern, Control],
        }
    }

    /// The note types this relation may point at from a note of type `source`. Empty when the
    /// relation may not be written on `source` at all.
    #[must_use]
    pub const fn targets(self, source: NoteKind) -> &'static [NoteKind] {
        use NoteKind::{Control, Design, FailureMode, Language, Pattern, Technology};
        match (self, source) {
            (Self::Alternatives | Self::ComposesWith, Design | Pattern) => &[Design, Pattern],
            (Self::Alternatives | Self::Requires, Technology) => &[Technology],
            (Self::Alternatives, Language) => &[Language],
            (Self::Alternatives, Control) => &[Control],
            (Self::Requires, Design | Pattern) => &[Design, Pattern, Control],
            (Self::Mitigates, Design | Pattern | Control)
            | (Self::ExposesTo, Design | Pattern | Technology) => &[FailureMode],
            _ => &[],
        }
    }

    /// Whether a note of type `source` may point at a note of type `target` with this relation.
    #[must_use]
    pub fn allows(self, source: NoteKind, target: NoteKind) -> bool {
        self.targets(source).contains(&target)
    }

    /// Whether every target of this relation is a failure mode.
    #[must_use]
    pub const fn targets_failure_modes(self) -> bool {
        matches!(self, Self::Mitigates | Self::ExposesTo)
    }

    /// One sentence on what the relation means, read from source to target.
    #[must_use]
    pub const fn meaning(self) -> &'static str {
        match self {
            Self::Alternatives => {
                "Solves the same problem as the target; a team picks one of them for a given need."
            }
            Self::Requires => "Cannot work, or cannot be operated safely, without the target.",
            Self::ComposesWith => "Is commonly combined with the target; neither needs the other.",
            Self::Mitigates => "Prevents, contains or detects the target failure mode.",
            Self::ExposesTo => {
                "Brings the target failure mode with it; whoever adopts the source must handle it."
            }
        }
    }
}

/// Pairs of relations that may not both name the same target on one note: a note cannot be an
/// alternative to something it requires or composes with, and cannot both mitigate and bring
/// the same failure mode.
pub const EXCLUSIVE: &[(Relation, Relation)] = &[
    (Relation::Alternatives, Relation::Requires),
    (Relation::Alternatives, Relation::ComposesWith),
    (Relation::Mitigates, Relation::ExposesTo),
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn symmetric_relations_allow_both_directions() {
        for &r in Relation::ALL.iter().filter(|r| r.is_symmetric()) {
            for &a in NoteKind::ALL {
                for &b in NoteKind::ALL {
                    assert_eq!(r.allows(a, b), r.allows(b, a), "{r:?} {a:?} {b:?}");
                }
            }
        }
    }

    #[test]
    fn sources_and_targets_agree() {
        for &r in Relation::ALL {
            for &k in NoteKind::ALL {
                assert_eq!(
                    r.sources().contains(&k),
                    !r.targets(k).is_empty(),
                    "{r:?} {k:?}"
                );
                if r.targets_failure_modes() {
                    assert!(r.targets(k).iter().all(|t| *t == NoteKind::FailureMode));
                } else {
                    assert!(!r.targets(k).contains(&NoteKind::FailureMode));
                }
                // No simple relation points at a fit note, and none starts from one.
                assert!(!r.targets(k).contains(&NoteKind::Fit));
            }
            assert!(!r.sources().contains(&NoteKind::Fit));
            assert!(!r.sources().contains(&NoteKind::FailureMode));
        }
    }
}
