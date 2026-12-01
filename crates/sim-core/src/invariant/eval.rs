//! The evaluator: runs a model's invariants and records the changes.

use alloc::boxed::Box;
use alloc::vec::Vec;
use core::fmt;

use super::{Invariant, Outcome};
use crate::engine::Engine;
use crate::error::Error;
use crate::ids::Slug;
use crate::trace::{Annotations, InvariantPayload, Payload};

/// Most invariants one model may declare. A lesson's invariant bar shows at most four.
pub const MAX_INVARIANTS: usize = 4;

/// Runs a model's invariants over its state `S` and decides which results the trace shows.
pub struct Evaluator<S: ?Sized> {
    invariants: Vec<Box<dyn Invariant<S>>>,
    last: Vec<Option<Outcome>>,
}

impl<S: ?Sized> fmt::Debug for Evaluator<S> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Evaluator")
            .field(
                "invariants",
                &self.invariants.iter().map(|i| i.id()).collect::<Vec<_>>(),
            )
            .field("last", &self.last)
            .finish()
    }
}

impl<S: ?Sized> Evaluator<S> {
    /// An evaluator for a model's invariants, in the order the model declares them.
    ///
    /// # Errors
    /// [`Error::InvariantCount`] for none or more than [`MAX_INVARIANTS`], or
    /// [`Error::DuplicateId`] if two share an id.
    pub fn new(invariants: Vec<Box<dyn Invariant<S>>>) -> Result<Self, Error> {
        if invariants.is_empty() || invariants.len() > MAX_INVARIANTS {
            return Err(Error::InvariantCount);
        }
        for (n, inv) in invariants.iter().enumerate() {
            if invariants
                .iter()
                .take(n)
                .any(|earlier| earlier.id() == inv.id())
            {
                return Err(Error::DuplicateId);
            }
        }
        let last = invariants.iter().map(|_| None).collect();
        Ok(Self { invariants, last })
    }

    /// The invariants' ids, in declaration order.
    pub fn ids(&self) -> impl Iterator<Item = &Slug> {
        self.invariants.iter().map(|i| i.id())
    }

    /// The latest outcome of each invariant, in declaration order; `None` before the first
    /// evaluation.
    pub fn latest(&self) -> impl Iterator<Item = (&Slug, Option<&Outcome>)> {
        self.invariants
            .iter()
            .zip(&self.last)
            .map(|(i, o)| (i.id(), o.as_ref()))
    }

    /// Checks every invariant against `state` and returns the `invariant` payloads the
    /// trace should show now, in declaration order: each invariant on its first evaluation,
    /// then only when its status changes or, while violated, its discrepancy changes.
    ///
    /// # Errors
    /// The first error a check returns. On error nothing changes: the next evaluation
    /// compares against the same earlier outcomes.
    pub fn evaluate(&mut self, state: &S) -> Result<Vec<InvariantPayload>, Error> {
        let outcomes = self
            .invariants
            .iter()
            .map(|i| i.check(state))
            .collect::<Result<Vec<_>, _>>()?;
        let mut changes = Vec::new();
        for ((inv, last), now) in self.invariants.iter().zip(&mut self.last).zip(outcomes) {
            let show = match last {
                None => true,
                Some(prev) => {
                    prev.status() != now.status()
                        || (!now.holds() && prev.discrepancy() != now.discrepancy())
                }
            };
            if show {
                changes.push(now.to_payload(inv.id().clone()));
            }
            *last = Some(now);
        }
        Ok(changes)
    }

    /// [`Evaluator::evaluate`], then records each payload in `engine`'s trace at the current
    /// time. Returns how many `invariant` events it recorded. It never draws from the
    /// engine's generator or moves its clock.
    ///
    /// # Errors
    /// A check's error, or a recording error such as [`Error::EventLimit`].
    pub fn evaluate_into<P: Clone>(
        &mut self,
        state: &S,
        engine: &mut Engine<P>,
    ) -> Result<usize, Error> {
        let changes = self.evaluate(state)?;
        let count = changes.len();
        for payload in changes {
            engine.record(None, Annotations::NONE, Payload::Invariant(payload))?;
        }
        Ok(count)
    }
}
