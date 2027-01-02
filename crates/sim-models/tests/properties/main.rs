//! Property tests for the merged models (P1-10, slice 1). Each suite runs seeds 0 to 999.
//!
//! - Fix direction: the fixed design keeps its invariants under every fault kind that the model
//!   declares.
//! - Naive direction: the naive design breaks its invariant in its break scenario.
//! - Determinism: the same request gives a byte-identical trace.
//!
//! A failure prints the seed. The same seed gives the same parameters and faults again.
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]

mod common;

#[cfg(feature = "module-e")]
mod backpressure;

#[cfg(feature = "module-e")]
mod breaker;
#[cfg(feature = "module-c")]
mod caching;
#[cfg(feature = "module-c")]
mod consistency;
#[cfg(feature = "module-b")]
mod decimals;
#[cfg(feature = "module-g")]
mod dr_active_active;
#[cfg(feature = "module-g")]
mod dr_active_passive;
#[cfg(feature = "module-b5")]
mod holds;
#[cfg(feature = "module-b")]
mod idempotency;
#[cfg(feature = "module-d4")]
mod inbox;
#[cfg(feature = "module-b3")]
mod isolation;
#[cfg(feature = "module-b")]
mod ledger;
#[cfg(feature = "module-e")]
mod limiter;
#[cfg(feature = "module-d")]
mod outbox;
#[cfg(feature = "module-a")]
mod payment_path;
#[cfg(feature = "module-d")]
mod queue_log;
#[cfg(feature = "module-g")]
mod reconciliation;
#[cfg(feature = "module-c")]
mod replication;
#[cfg(feature = "module-d")]
mod saga;
#[cfg(feature = "module-g5")]
mod schema_migration;
#[cfg(feature = "module-e")]
mod stand_in;
