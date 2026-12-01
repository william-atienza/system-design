//! `napkin`: the napkin math and cost formulas, in integer arithmetic (P1-80).
//!
//! Six formula sets, one module each:
//!
//! | Sheet | Module | Function |
//! |---|---|---|
//! | Peak TPS, with payday and cut-off peaks | [`tps`] | [`tps::peak_tps`] |
//! | Storage growth | [`storage`] | [`storage::storage_growth`] |
//! | Latency budget | [`latency`] | [`latency::latency_budget`] |
//! | Availability, serial and redundant | [`availability`] | [`availability::availability`] |
//! | Cost per transaction, from caller-supplied fees | [`cost`] | [`cost::cost_per_transaction`] |
//! | Runtime efficiency, ranges in and out | [`runtime`] | [`runtime::runtime_efficiency`] |
//!
//! Every function returns a [`Working`]: ordered lines of label, value and unit, so the
//! calculator and `sdc` show and check the same arithmetic.
//!
//! The rules (`docs/standards.md` "Money"):
//!
//! - **No floats.** Ratios, factors and availabilities are [`sim_core::Rate`] (18 decimals);
//!   money is [`sim_core::Money`]; counts are integers.
//! - **Named rounding, once per line.** A line that rounds names its mode. Sizing figures
//!   (TPS, bytes, cores, costs) round up ([`UP`], away from zero on non-negative
//!   values); availability rounds down ([`DOWN`]). Estimates are never flattering.
//! - **Checked arithmetic.** Overflow is [`Error::Overflow`]; no formula panics.
//! - **No vendor figures.** Fees and runtime figures come from the caller.
//!
//! With the `wasm` feature, [`wasm::run`] reads a JSON request and writes the working as JSON,
//! for the calculator's WebAssembly module.
#![no_std]
#![forbid(unsafe_code)]

extern crate alloc;

pub mod availability;
pub mod cost;
pub mod error;
mod fixed;
pub mod latency;
pub mod runtime;
pub mod storage;
pub mod tps;
#[cfg(feature = "wasm")]
pub mod wasm;
pub mod working;

pub use error::Error;
pub use fixed::{DOWN, UP};
pub use working::{Kind, Line, Range, Sheet, Unit, Value, Working};
