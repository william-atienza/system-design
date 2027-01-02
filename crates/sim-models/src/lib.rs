//! `sim-models`: the simulated designs, one module per design, each implementing
//! [`sim_core::Model`].
//!
//! Cargo features group the models by curriculum module, so a lesson's WASM bundle carries
//! only its own module. [`find`] looks a model up by id among those built in; [`models`]
//! lists them.
//!
//! To add a model, follow the guide in [`sim_core::model`] and copy the toy reference model,
//! [`toy::request_response`] (feature `toy`). Register it in [`models`] under its module's
//! feature.
#![no_std]
#![forbid(unsafe_code)]

extern crate alloc;

use sim_core::AnyModel;

#[cfg(feature = "module-e")]
pub mod backpressure;
#[cfg(feature = "module-e")]
pub mod breaker;
#[cfg(feature = "module-c")]
pub mod caching;
#[cfg(feature = "module-c")]
pub mod consistency;
#[cfg(feature = "module-b")]
pub mod decimals;
#[cfg(feature = "module-b")]
pub mod decimals_naive_f64;
#[cfg(feature = "module-g")]
pub mod dr_active_active;
#[cfg(feature = "module-g")]
pub mod dr_active_passive;
#[cfg(feature = "module-d")]
pub mod formats;
#[cfg(feature = "module-b5")]
pub mod holds;
#[cfg(feature = "module-b")]
pub mod idempotency;
#[cfg(feature = "module-d4")]
pub mod inbox;
// The outbox (module D), backpressure (module E) and reconciliation (module G) models post to the
// ledger component; only
// module B registers the ledger as a model of its own.
#[cfg(any(
    feature = "module-b",
    feature = "module-b3",
    feature = "module-b5",
    feature = "module-c",
    feature = "module-d",
    feature = "module-d4",
    feature = "module-e",
    feature = "module-g",
    feature = "module-g5"
))]
pub mod ledger;
// The isolation model has a bundle of its own (lesson B3). It posts to the ledger component, so
// that bundle builds the ledger too.
#[cfg(feature = "module-b3")]
pub mod isolation;
#[cfg(feature = "module-e")]
pub mod limiter;
#[cfg(feature = "module-d")]
pub mod outbox;
// Module B's idempotency model composes the payment path, so module B builds it too; only
// module A registers it as a model of its own.
#[cfg(any(feature = "module-a", feature = "module-b"))]
pub mod payment_path;
#[cfg(feature = "module-d")]
pub mod queue_log;
#[cfg(feature = "module-g")]
pub mod reconciliation;
#[cfg(feature = "module-c")]
pub mod replication;
#[cfg(feature = "module-d")]
pub mod saga;
#[cfg(feature = "module-g5")]
pub mod schema_migration;
#[cfg(feature = "module-e")]
pub mod stand_in;
#[cfg(feature = "toy")]
pub mod toy;

/// Every model built in with the enabled features, in a fixed order.
static MODELS: &[&(dyn AnyModel + Sync)] = &[
    #[cfg(feature = "toy")]
    &toy::request_response::RequestResponse,
    #[cfg(feature = "module-a")]
    &payment_path::PaymentPath,
    #[cfg(feature = "module-b")]
    &idempotency::Idempotency,
    #[cfg(feature = "module-b")]
    &ledger::LedgerModel,
    #[cfg(feature = "module-b")]
    &decimals::Decimals,
    #[cfg(feature = "module-b3")]
    &isolation::BalanceIsolation,
    #[cfg(feature = "module-b5")]
    &holds::AccountHolds,
    #[cfg(feature = "module-c")]
    &replication::LedgerReplication,
    #[cfg(feature = "module-c")]
    &consistency::BalanceConsistency,
    #[cfg(feature = "module-c")]
    &caching::BalanceCaching,
    #[cfg(feature = "module-d")]
    &outbox::TransactionalOutbox,
    #[cfg(feature = "module-d")]
    &saga::TransferSaga,
    #[cfg(feature = "module-d")]
    &formats::EventFormats,
    #[cfg(feature = "module-d")]
    &queue_log::QueueLog,
    #[cfg(feature = "module-d4")]
    &inbox::Inbox,
    #[cfg(feature = "module-e")]
    &limiter::RateLimiter,
    #[cfg(feature = "module-e")]
    &breaker::CircuitBreaker,
    #[cfg(feature = "module-e")]
    &backpressure::Backpressure,
    #[cfg(feature = "module-e")]
    &stand_in::StandIn,
    #[cfg(feature = "module-g")]
    &reconciliation::Reconciliation,
    #[cfg(feature = "module-g")]
    &dr_active_passive::DrActivePassive,
    #[cfg(feature = "module-g")]
    &dr_active_active::DrActiveActive,
    #[cfg(feature = "module-g5")]
    &schema_migration::SchemaMigration,
];

/// Every model built in with the enabled features, in a fixed order.
pub fn models() -> impl Iterator<Item = &'static (dyn AnyModel + Sync)> {
    MODELS.iter().copied()
}

/// The model with id `id`, if it is built in.
#[must_use]
pub fn find(id: &str) -> Option<&'static (dyn AnyModel + Sync)> {
    models().find(|m| m.info().id == id)
}

#[cfg(test)]
extern crate std;

#[cfg(test)]
mod tests {
    #[test]
    fn ids_are_unique() {
        let all: std::vec::Vec<_> = super::models().collect();
        for (n, m) in all.iter().enumerate() {
            assert!(
                all.iter().skip(n + 1).all(|o| o.info().id != m.info().id),
                "{} twice",
                m.info().id
            );
        }
    }
}
