//! Built-in invariants for the two most common money rules. Both measure [`Money`] only.
//!
//! A model exposes the facts they need through two small traits on its state: [`Ledger`]
//! for posted journal lines and [`Payments`] for requested and charged amounts. Each
//! invariant counts one currency; a model that moves several currencies declares one per
//! currency (at most four in all).

use alloc::collections::BTreeMap;

use super::{Invariant, Outcome};
use crate::error::Error;
use crate::ids::{Slug, Text};
use crate::money::{Currency, Money};
use crate::trace::Side;

/// One posted journal line: a debit or a credit of an amount.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Posting {
    /// Debit or credit.
    pub side: Side,
    /// The amount posted.
    pub amount: Money,
}

/// A state with a ledger: every journal line posted so far.
pub trait Ledger {
    /// Every posted line, in any order.
    fn postings(&self) -> &[Posting];
}

/// One amount for one transfer: a payment a customer asked for, or a charge the system made.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Payment {
    /// The transfer's business reference.
    pub transfer: Text,
    /// The amount.
    pub amount: Money,
}

/// A state that takes payments: what customers asked to pay, and what was charged.
pub trait Payments {
    /// One entry per payment a customer asked for. A retry of the same payment is not a new
    /// request.
    fn requested(&self) -> &[Payment];
    /// One entry per charge the system made, retries and duplicates included. A refund or
    /// reversal is a negative entry on the same transfer, not a separate transfer.
    fn charged(&self) -> &[Payment];
}

/// "Sum of debits equals sum of credits": double-entry balance, in one currency.
///
/// `measured` is the sum of debits and `expected` the sum of credits, so a positive
/// discrepancy means more was debited than credited. A ledger with no postings holds at zero.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct DebitsEqualCredits {
    id: Slug,
    currency: Currency,
}

impl DebitsEqualCredits {
    /// The default id.
    pub const ID: &'static str = "debits-equal-credits";

    /// The invariant for `currency`, with id `debits-equal-credits`.
    ///
    /// # Errors
    /// None in practice; the id is a valid slug.
    pub fn new(currency: Currency) -> Result<Self, Error> {
        Ok(Self::with_id(Slug::new(Self::ID)?, currency))
    }

    /// The invariant for `currency` under another id, for a model that checks several
    /// currencies.
    #[must_use]
    pub const fn with_id(id: Slug, currency: Currency) -> Self {
        Self { id, currency }
    }
}

impl<S: Ledger + ?Sized> Invariant<S> for DebitsEqualCredits {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &S) -> Result<Outcome, Error> {
        let side = |want: Side| {
            Money::checked_sum(
                self.currency,
                state
                    .postings()
                    .iter()
                    .filter(|p| p.side == want && p.amount.currency() == self.currency)
                    .map(|p| p.amount),
            )
        };
        Outcome::new(side(Side::Dr)?, side(Side::Cr)?)
    }
}

/// "Charged exactly once": no transfer is charged more than the customer asked for, in one
/// currency.
///
/// `measured` is the total charged. `expected` is what should have been charged so far:
/// for each transfer, its charges capped at its requested amount. The discrepancy is then
/// the total overcharge, summed over transfers that were overcharged, so an overcharge on one
/// transfer can never be hidden by a missing charge on another. A charge for a transfer
/// nobody requested is all overcharge. A payment not yet charged holds (it is pending, not
/// charged twice); a lost payment is another invariant's concern.
///
/// A double charge of 120.00 EUR shows `measured` 24000, `expected` 12000 and a
/// discrepancy of 12000 minor units.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct ChargedExactlyOnce {
    id: Slug,
    currency: Currency,
}

impl ChargedExactlyOnce {
    /// The default id, as the contract examples use it.
    pub const ID: &'static str = "charged-once";

    /// The invariant for `currency`, with id `charged-once`.
    ///
    /// # Errors
    /// None in practice; the id is a valid slug.
    pub fn new(currency: Currency) -> Result<Self, Error> {
        Ok(Self::with_id(Slug::new(Self::ID)?, currency))
    }

    /// The invariant for `currency` under another id.
    #[must_use]
    pub const fn with_id(id: Slug, currency: Currency) -> Self {
        Self { id, currency }
    }
}

impl<S: Payments + ?Sized> Invariant<S> for ChargedExactlyOnce {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &S) -> Result<Outcome, Error> {
        let zero = Money::zero(self.currency);
        // Per transfer: (requested, charged). Ordered map, so the sums never depend on
        // insertion or hash order.
        let mut per: BTreeMap<&str, (Money, Money)> = BTreeMap::new();
        for p in state
            .requested()
            .iter()
            .filter(|p| p.amount.currency() == self.currency)
        {
            let entry = per.entry(p.transfer.as_str()).or_insert((zero, zero));
            entry.0 = entry.0.checked_add(p.amount)?;
        }
        for p in state
            .charged()
            .iter()
            .filter(|p| p.amount.currency() == self.currency)
        {
            let entry = per.entry(p.transfer.as_str()).or_insert((zero, zero));
            entry.1 = entry.1.checked_add(p.amount)?;
        }
        let mut measured = zero;
        let mut expected = zero;
        for (requested, charged) in per.into_values() {
            measured = measured.checked_add(charged)?;
            let due = if charged.checked_cmp(requested)?.is_gt() {
                requested
            } else {
                charged
            };
            expected = expected.checked_add(due)?;
        }
        Outcome::new(measured, expected)
    }
}
