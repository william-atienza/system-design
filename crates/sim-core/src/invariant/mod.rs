//! Invariants: the rules a model promises to keep, checked after every simulation event and
//! recorded in the trace whenever their status changes.
//!
//! An [`Invariant`] has a stable id and a pure check over the model's state. The check
//! returns an [`Outcome`]: what the system shows (`measured`), what it should show
//! (`expected`), and the `discrepancy` between them, all as [`Money`]. It holds exactly when
//! the discrepancy is zero, which is the contract's rule for the `invariant` event.
//!
//! An [`Evaluator`] holds a model's one to four invariants. The run loop
//! ([`crate::model::run`]) calls [`Evaluator::evaluate_into`] once after setup and again
//! after every event the model handles. It records an `invariant` event for each invariant on the first
//! evaluation and whenever its outcome changes: its status, `measured`, `expected` or
//! `discrepancy`. That is at most one event per invariant per evaluation, and only on real
//! money movement, so the latest event for an id always carries its current amounts: the
//! reconciliation pair (measured against expected), not just the gap between them.
//!
//! The trace carries structured values only. No discrepancy text is made here: the player
//! and the transcript format the amounts.
//!
//! Evaluation is pure. A check sees the state through a shared reference, so it cannot
//! change it, and it gets no engine, so it cannot draw randomness or move the clock. The
//! evaluator only appends `invariant` events. Each check is linear in the state it reads,
//! and a lesson model's state is small, so evaluation stays well inside the 50 ms run budget.
//!
//! Two built-in invariants cover the most common money rules ([`builtin`]):
//! [`DebitsEqualCredits`] and [`ChargedExactlyOnce`].

pub mod builtin;
mod eval;

pub use builtin::{ChargedExactlyOnce, DebitsEqualCredits, Ledger, Payment, Payments, Posting};
pub use eval::{Evaluator, MAX_INVARIANTS};

use crate::error::Error;
use crate::ids::Slug;
use crate::money::Money;
use crate::trace::{InvariantPayload, InvariantStatus};

/// A rule over a model's state `S`, with a stable id.
///
/// The check must be pure: the same state always gives the same outcome. It reads the state
/// and returns amounts; it never formats text.
pub trait Invariant<S: ?Sized> {
    /// The invariant's id, a stable slug the trace and lesson steps use.
    fn id(&self) -> &Slug;

    /// Measures the state.
    ///
    /// # Errors
    /// Any money error the measurement meets, such as [`Error::CurrencyMismatch`] or
    /// [`Error::AmountOverflow`]. An error ends the run; it is a model defect, not a
    /// violation.
    fn check(&self, state: &S) -> Result<Outcome, Error>;
}

/// The result of one check: measured and expected amounts and the discrepancy between
/// them. The status is derived, so it can never disagree with the amounts.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Outcome {
    measured: Money,
    expected: Money,
    discrepancy: Money,
}

impl Outcome {
    /// An outcome from what the system shows and what it should show. The discrepancy is
    /// `measured - expected`.
    ///
    /// # Errors
    /// [`Error::CurrencyMismatch`] if the amounts are in different currencies, or
    /// [`Error::AmountOverflow`] if the subtraction overflows.
    pub fn new(measured: Money, expected: Money) -> Result<Self, Error> {
        Ok(Self {
            measured,
            expected,
            discrepancy: measured.checked_sub(expected)?,
        })
    }

    /// What the system shows.
    #[must_use]
    pub const fn measured(&self) -> Money {
        self.measured
    }

    /// What it should show.
    #[must_use]
    pub const fn expected(&self) -> Money {
        self.expected
    }

    /// `measured - expected`.
    #[must_use]
    pub const fn discrepancy(&self) -> Money {
        self.discrepancy
    }

    /// [`InvariantStatus::Holds`] exactly when the discrepancy is zero.
    #[must_use]
    pub const fn status(&self) -> InvariantStatus {
        if self.discrepancy.is_zero() {
            InvariantStatus::Holds
        } else {
            InvariantStatus::Violated
        }
    }

    /// `true` when the discrepancy is zero.
    #[must_use]
    pub const fn holds(&self) -> bool {
        self.discrepancy.is_zero()
    }

    /// The `invariant` event payload for invariant `id`.
    #[must_use]
    pub const fn to_payload(&self, id: Slug) -> InvariantPayload {
        InvariantPayload {
            id,
            status: self.status(),
            measured: self.measured.to_wire(),
            expected: self.expected.to_wire(),
            discrepancy: self.discrepancy.to_wire(),
        }
    }
}
