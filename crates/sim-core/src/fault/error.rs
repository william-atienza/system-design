//! Typed fault-plan errors. Each names the fault by its position in the plan and the broken
//! rule, so a caller can point at the exact entry without parsing text.

use core::fmt;

use super::FaultKind;
use super::plan::Param;

/// One fault in a plan is invalid.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct FaultError {
    /// The fault's position in the plan, from 0.
    pub index: u8,
    /// What is wrong with it.
    pub problem: FaultProblem,
}

/// What is wrong with a fault.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[non_exhaustive]
pub enum FaultProblem {
    /// The kind is not one of the standard faults.
    UnknownKind,
    /// The model does not support this kind. An unsupported fault is never a silent no-op.
    Unsupported(FaultKind),
    /// The target is neither a declared actor nor a declared edge.
    UnknownTarget,
    /// The target is an actor where the kind needs an edge, or the other way round.
    WrongTarget(FaultKind),
    /// A parameter this kind does not take.
    UnknownParam,
    /// A parameter has the wrong value type (for example text where a quantity belongs).
    WrongType(Param),
    /// A quantity parameter has the wrong unit.
    WrongUnit(Param),
    /// A required parameter is missing.
    Missing(Param),
    /// A parameter is outside its allowed range.
    OutOfRange(Param),
    /// The fault can never take effect together with the fault at this index (for example
    /// a `drop` and a `delay` on the same message, or two overlapping partitions of one edge).
    Conflict {
        /// The other fault's position in the plan.
        with: u8,
    },
    /// Two faults share an id.
    DuplicateId,
    /// The plan has more than 32 faults, or a fault more than 16 parameters.
    TooMany,
    /// A `concurrent-pair` fault, but the model declares no pair of requests.
    NoPair,
}

impl FaultProblem {
    /// A short, stable description, safe to show a learner.
    #[must_use]
    pub const fn message(self) -> &'static str {
        match self {
            Self::UnknownKind => "unknown fault kind",
            Self::Unsupported(_) => "this model does not support the fault",
            Self::UnknownTarget => "fault target is not a declared actor or edge",
            Self::WrongTarget(_) => "fault target is the wrong kind of thing",
            Self::UnknownParam => "fault has a parameter its kind does not take",
            Self::WrongType(_) => "fault parameter has the wrong type",
            Self::WrongUnit(_) => "fault parameter has the wrong unit",
            Self::Missing(_) => "fault is missing a required parameter",
            Self::OutOfRange(_) => "fault parameter is out of range",
            Self::Conflict { .. } => "fault can never take effect together with another",
            Self::DuplicateId => "fault id used twice",
            Self::TooMany => "too many faults or fault parameters",
            Self::NoPair => "the model declares no concurrent pair of requests",
        }
    }
}

impl fmt::Display for FaultError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "fault {}: {}", self.index, self.problem.message())?;
        match self.problem {
            FaultProblem::Unsupported(k) | FaultProblem::WrongTarget(k) => {
                write!(f, " ({})", k.as_str())
            }
            FaultProblem::WrongType(p)
            | FaultProblem::WrongUnit(p)
            | FaultProblem::Missing(p)
            | FaultProblem::OutOfRange(p) => write!(f, " ({})", p.as_str()),
            FaultProblem::Conflict { with } => write!(f, " (fault {with})"),
            _ => Ok(()),
        }
    }
}
