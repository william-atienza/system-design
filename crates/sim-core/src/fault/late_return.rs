//! The `late-return` fault: a rail returns an item it already completed.
//!
//! Target: the edge rail items are submitted on. Parameters: the message match (`op`,
//! `nth`, `count`, `chance`), `after` (required, milliseconds from 1 to a day) and `amount`
//! (optional money, above zero: a partial return).
//!
//! `after` milliseconds after a matched item is due at the rail, if it arrived and the rail
//! actor is up, the engine records a `state` on the rail actor for the item's `ref`,
//! `settled` to `returned`, with `cause: "fault"`, and hands the rail actor a
//! [`super::RailEvent::Return`]. The adapter's [`super::RailHooks::on_return`] sends the
//! return. With a long `after`, the return lands after the sender's books look final: the
//! failure MF-37 describes. An item that was lost, or a rail that is crashed when the return
//! is due, gives no return, and the fault is reported as matching nothing.
//!
//! The matched send must carry a reference and an amount ([`super::rail_hooks::submit`]
//! makes sure); otherwise the run ends with [`Error::NotRailItem`]. A partial `amount` must
//! be in the item's currency and no larger than it; otherwise the run ends with
//! `out-of-range` for `amount`. Comparisons are exact, on integer minor units.
//!
//! Return reason codes and return windows differ by rail, so they stay with the adapter
//! (verify with SME).

use core::cmp::Ordering;

use crate::error::Error;
use crate::ids::{ActorId, EdgeId, MsgId, Text};
use crate::money::Money;
use crate::trace::SendPayload;

use super::error::{FaultError, FaultProblem};
use super::plan::Param;

/// A return waiting for its time.
#[derive(Clone, Debug)]
pub(crate) struct PendingReturn<P> {
    pub fault: usize,
    pub to: ActorId,
    pub edge: EdgeId,
    pub payload: SendPayload,
    pub data: P,
}

impl<P> PendingReturn<P> {
    pub fn original(&self) -> &MsgId {
        &self.payload.msg
    }
}

/// The item's reference and amount, from a matched send.
///
/// # Errors
/// [`Error::NotRailItem`] if either is missing; a money error for a bad amount.
pub(crate) fn item_of(payload: &SendPayload) -> Result<(Text, Money), Error> {
    let reference = payload.reference.clone().ok_or(Error::NotRailItem)?;
    let amount = Money::from_wire(payload.amount.ok_or(Error::NotRailItem)?)?;
    Ok((reference, amount))
}

/// How much comes back: the whole item, or a partial `amount` in its currency, above zero
/// and no larger than the item.
///
/// # Errors
/// `out-of-range` for `amount` on fault `index` if the partial amount does not fit.
pub(crate) fn returned_amount(
    index: usize,
    item: Money,
    partial: Option<Money>,
) -> Result<Money, Error> {
    let Some(part) = partial else {
        return Ok(item);
    };
    let fits = part.currency() == item.currency()
        && part.minor() > 0
        && part.checked_cmp(item)? != Ordering::Greater;
    if fits {
        Ok(part)
    } else {
        Err(Error::Fault(FaultError {
            index: u8::try_from(index).unwrap_or(u8::MAX),
            problem: FaultProblem::OutOfRange(Param::Amount),
        }))
    }
}
