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
//! | `late-return` | reserved | the edge a transfer is submitted on | P0-60 |
//! | `file-replay` | reserved | the edge a batch file is submitted on | P0-60 |
//!
//! The reserved ids are not registered yet: [`Preset::from_name`] returns `None` for them
//! until P0-60 adds their faults. Ids are never reused or renamed once registered, because
//! URL fragments and catalogue entries store them.

use core::fmt;

use super::FaultKind;
use super::plan::FaultPlan;
use crate::error::Error;
use crate::ids::Slug;
use crate::trace::FaultEcho;

/// A named fault preset.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[non_exhaustive]
pub enum Preset {
    /// `concurrent-pair`: two requests run concurrently on one actor under the schedule the
    /// seed picks. Change the seed for another interleaving.
    ConcurrentPair,
}

impl Preset {
    /// Every registered preset, in registration order.
    pub const ALL: [Self; 1] = [Self::ConcurrentPair];

    /// The stable identifier.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::ConcurrentPair => "concurrent-pair",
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
        }
    }

    /// The fault the preset stands for, aimed at `target` (an actor or edge id).
    ///
    /// # Errors
    /// [`Error::InvalidSlug`] only if an identifier were malformed, which a registered
    /// preset never is.
    pub fn fault(self, target: Slug) -> Result<FaultEcho, Error> {
        Ok(FaultEcho {
            id: Slug::new(self.as_str())?,
            kind: Slug::new(self.kind().as_str())?,
            target,
            params: None,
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
