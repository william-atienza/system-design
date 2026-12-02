//! Named fault presets: stable identifiers that expand to a fault plan.
//!
//! The failure catalogue binds an entry to a lesson, a scenario, a preset and a seed. A
//! preset is the name a catalogue entry, a lesson or the fault deck uses for a failure
//! shape that the standard faults alone do not name. Each expands, for a target the lesson
//! chooses, to a one-fault [`FaultPlan`] whose fault id is the preset's id.
//!
//! The catalogue needs three presets ("Scenarios and fault injection"; catalogue rules):
//!
//! | Id | Fault | Target | Task |
//! | --- | --- | --- | --- |
//! | `concurrent-pair` | `concurrent-pair`, the seed picks the schedule | the actor both requests run on | P0-57 |
//! | `late-return` | `late-return` of the first item, whole, `after` 5000 ms | the edge rail items are submitted on | P0-60 |
//! | `file-replay` | `file-replay` of the first file, `after` 1000 ms | the edge batch files are submitted on | P0-60 |
//!
//! Ids are never reused or renamed once registered, because URL fragments and catalogue
//! entries store them. A lesson that needs other parameters writes the fault itself.

use core::fmt;

use super::FaultKind;
use super::plan::{FaultPlan, Param};
use crate::error::Error;
use crate::ids::Slug;
use crate::trace::{FaultEcho, Fields, Quantity, Value};

/// A named fault preset.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[non_exhaustive]
pub enum Preset {
    /// `concurrent-pair`: two requests run concurrently on one actor under the schedule the
    /// seed picks. Change the seed for another interleaving.
    ConcurrentPair,
    /// `late-return`: the rail returns the first submitted item, whole, 5 s after it
    /// arrived: after a lesson's books usually look final (MF-37).
    LateReturn,
    /// `file-replay`: the first submitted file is delivered again, whole, 1 s after it
    /// arrived (MF-06).
    FileReplay,
}

/// The `after` gap of the `late-return` preset, in milliseconds.
pub const LATE_RETURN_AFTER_MILLIS: i128 = 5000;
/// The `after` gap of the `file-replay` preset, in milliseconds.
pub const FILE_REPLAY_AFTER_MILLIS: i128 = 1000;

impl Preset {
    /// Every registered preset, in registration order.
    pub const ALL: [Self; 3] = [Self::ConcurrentPair, Self::LateReturn, Self::FileReplay];

    /// The stable identifier.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::ConcurrentPair => "concurrent-pair",
            Self::LateReturn => "late-return",
            Self::FileReplay => "file-replay",
        }
    }

    /// The preset with this identifier, if it is registered.
    #[must_use]
    pub fn from_name(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|p| p.as_str() == name)
    }

    /// The fault kind the preset arms.
    #[must_use]
    pub const fn kind(self) -> FaultKind {
        match self {
            Self::ConcurrentPair => FaultKind::ConcurrentPair,
            Self::LateReturn => FaultKind::LateReturn,
            Self::FileReplay => FaultKind::FileReplay,
        }
    }

    /// The fault the preset stands for, aimed at `target` (an actor or edge id).
    ///
    /// # Errors
    /// [`Error::InvalidSlug`] or [`Error::TooMany`] only if an identifier or parameter were
    /// malformed, which a registered preset's never are.
    pub fn fault(self, target: Slug) -> Result<FaultEcho, Error> {
        let after = match self {
            Self::ConcurrentPair => None,
            Self::LateReturn => Some(LATE_RETURN_AFTER_MILLIS),
            Self::FileReplay => Some(FILE_REPLAY_AFTER_MILLIS),
        };
        let params = match after {
            Some(ms) => {
                let mut f = Fields::new();
                f.insert(
                    Slug::new(Param::After.as_str())?,
                    Value::Quantity(Quantity {
                        qty: ms,
                        unit: Slug::new("milliseconds")?,
                    }),
                )?;
                Some(f)
            }
            None => None,
        };
        Ok(FaultEcho {
            id: Slug::new(self.as_str())?,
            kind: Slug::new(self.kind().as_str())?,
            target,
            params,
        })
    }

    /// A plan holding only this preset's fault, aimed at `target`.
    ///
    /// # Errors
    /// As [`Preset::fault`].
    pub fn expand(self, target: Slug) -> Result<FaultPlan, Error> {
        let mut plan = FaultPlan::new();
        plan.push(self.fault(target)?)?;
        Ok(plan)
    }
}

impl fmt::Display for Preset {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}
