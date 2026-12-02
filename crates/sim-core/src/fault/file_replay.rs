//! The `file-replay` fault: a batch file the rail already delivered is delivered again,
//! whole.
//!
//! Target: the edge files are submitted on. Parameters: the message match (`op`, `nth`,
//! `count`, `chance`) and `after` (milliseconds, default 0).
//!
//! `after` milliseconds after a matched file is due, the engine sends a copy on the same
//! edge: its own id, `injected: true`, `duplicate_of` the original, and the same `op`, `ref`
//! (the file identifier) and `amount` (the control total). The copy's `receive` has
//! `duplicate: true`, and the receiver gets it as [`super::RailEvent::Replay`] at its
//! [`super::RailHooks::on_replay`] point. This is MF-06, "file sent twice": unlike
//! `duplicate`, which redelivers one message id, the replay is a second submission an
//! idempotent file intake must recognise by file identifier and control total.
//!
//! The matched send must carry a reference and an amount ([`super::rail_hooks::submit`]
//! makes sure); otherwise the run ends with [`crate::Error::NotRailItem`]. How a real rail
//! detects a resent file (identifier, date, sequence number) differs by rail and stays with
//! the adapter (verify with SME).

use crate::error::Error;
use crate::trace::SendPayload;

/// Checks that a matched send is a whole file: it carries an identifier and a control
/// total.
///
/// # Errors
/// [`Error::NotRailItem`] otherwise.
pub(crate) fn check_file(payload: &SendPayload) -> Result<(), Error> {
    if payload.reference.is_some() && payload.amount.is_some() {
        Ok(())
    } else {
        Err(Error::NotRailItem)
    }
}
