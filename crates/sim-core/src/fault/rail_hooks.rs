//! Rail hooks: the points where rail faults reach a rail adapter model.
//!
//! `sim-core` stays generic about rails: it knows a rail item only as a message with a
//! reference (a transfer reference or a batch file identifier) and an amount (the transfer
//! amount or the file's control total). It has no rule of any named rail. A rail adapter
//! model (P1-62) implements [`RailHooks`], and so takes part in the rail faults:
//!
//! - **Submit** ([`RailHooks::submit`], sent with [`submit`]): the adapter hands an item to
//!   the rail. [`submit`] puts the reference and amount on the wire, so `late-return` and
//!   `file-replay` can match the send by edge, `op` and position, and replay it whole.
//! - **Return** ([`RailHooks::on_return`]): the rail returns a completed item
//!   (`late-return`), possibly after the books look final. The adapter sends the return
//!   message; an `op` starting with `return` takes the compensating cues.
//! - **Replay** ([`RailHooks::on_replay`]): a file the rail already delivered arrives again
//!   (`file-replay`). On the wire it is the same file, so a sound adapter treats it exactly
//!   like a first arrival and relies on its own file-identifier and control-total check.
//! - **Status inquiry** ([`RailHooks::status`]): what the adapter answers when asked what
//!   became of an item, so a lesson can show the answer change after a late return.
//!
//! The engine hands rail events to the model as [`crate::Next::Rail`]; the model's handler
//! passes them to [`dispatch`].

use crate::engine::{Delivery, Next};
use crate::error::Error;
use crate::ids::{ActorId, EdgeId, MsgId, Slug, Text};
use crate::model::{Ctx, Message};
use crate::money::Money;

/// One item handed to a rail: a single transfer or a whole batch file.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct RailItem {
    /// The transfer reference, or the file identifier.
    pub reference: Text,
    /// The transfer amount, or the file's control total.
    pub amount: Money,
}

/// A late return of a completed item, handed to the rail actor's [`RailHooks::on_return`].
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RailReturn<P> {
    /// The `late-return` fault's id.
    pub fault: Slug,
    /// The rail actor (the submit edge's `to`), which sends the return.
    pub actor: ActorId,
    /// The edge the item was submitted on.
    pub edge: EdgeId,
    /// The submitted message.
    pub original: MsgId,
    /// The item's reference.
    pub reference: Text,
    /// How much comes back: the whole item, or the fault's `amount`.
    pub amount: Money,
    /// The submitted message's model data.
    pub data: P,
}

/// What the engine hands a rail adapter.
#[derive(Clone, Debug, PartialEq, Eq)]
#[non_exhaustive]
pub enum RailEvent<P> {
    /// A completed item comes back (`late-return`).
    Return(RailReturn<P>),
    /// A file arrives again (`file-replay`). Its `receive` is already recorded.
    Replay(Delivery<P>),
}

/// What an adapter says about an item when asked.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[non_exhaustive]
pub enum RailStatus {
    /// The adapter never saw the item.
    Unknown,
    /// Submitted, not yet final.
    Pending,
    /// Final as far as the adapter knows.
    Settled,
    /// Returned after it settled.
    Returned,
}

/// The hook points of a rail adapter model. `sim-core` defines them; models implement them.
pub trait RailHooks {
    /// The model's state.
    type State;
    /// The model's message data.
    type Msg: Clone;

    /// Submit point: the message that carries `item` to the rail. [`submit`] adds the
    /// item's reference and amount and sends it.
    ///
    /// # Errors
    /// Any error ends the run.
    fn submit(&self, state: &mut Self::State, item: &RailItem)
    -> Result<Message<Self::Msg>, Error>;

    /// Return point: the rail returns a completed item.
    ///
    /// # Errors
    /// Any error ends the run.
    fn on_return(
        &self,
        state: &mut Self::State,
        ret: RailReturn<Self::Msg>,
        ctx: &mut Ctx<Self::Msg>,
    ) -> Result<(), Error>;

    /// Replay point: a file arrives again.
    ///
    /// # Errors
    /// Any error ends the run.
    fn on_replay(
        &self,
        state: &mut Self::State,
        copy: Delivery<Self::Msg>,
        ctx: &mut Ctx<Self::Msg>,
    ) -> Result<(), Error>;

    /// Status-inquiry point: what the adapter knows of the item `reference`.
    fn status(&self, state: &Self::State, reference: &Text) -> RailStatus;
}

/// Sends `item` through the adapter's submit point, with its reference and amount on the
/// wire.
///
/// # Errors
/// Any error from the hook or from [`Ctx::send`].
pub fn submit<H: RailHooks + ?Sized>(
    hooks: &H,
    state: &mut H::State,
    item: &RailItem,
    ctx: &mut Ctx<H::Msg>,
) -> Result<MsgId, Error> {
    let message = hooks
        .submit(state, item)?
        .reference(item.reference.clone())
        .amount(item.amount);
    ctx.send(message)
}

/// Routes a rail event to its hook. Returns any other event unchanged, for the model's own
/// handler.
///
/// # Errors
/// Any error from the hook.
pub fn dispatch<H: RailHooks + ?Sized>(
    hooks: &H,
    state: &mut H::State,
    next: Next<H::Msg>,
    ctx: &mut Ctx<H::Msg>,
) -> Result<Option<Next<H::Msg>>, Error> {
    match next {
        Next::Rail(RailEvent::Return(ret)) => hooks.on_return(state, ret, ctx).map(|()| None),
        Next::Rail(RailEvent::Replay(copy)) => hooks.on_replay(state, copy, ctx).map(|()| None),
        other => Ok(Some(other)),
    }
}
