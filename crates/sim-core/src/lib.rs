//! `sim-core`: the deterministic discrete-event simulation engine.
//!
//! A run has a simulated clock ([`clock`]), an event queue ordered by time and then by
//! insertion ([`queue`]), one seeded generator ([`rng`]) and a recorder that builds a trace
//! matching contract v1.0 ([`trace`], `docs/trace-contract.md`). [`engine::Engine`] ties
//! them together. [`money`] holds the exact money, currency and rate types. [`fault`] holds
//! the declarative fault plan the engine applies, and [`invariant`] the rules a model keeps,
//! checked after every event. [`model`] holds the [`Model`] trait every simulated design
//! implements, its helpers, and the run loop that ties the engine, the fault plan and the
//! invariants together; its documentation is the guide to writing a model. JSON writing
//! (P0-16) builds on this crate.
//!
//! The crate is `no_std` with `alloc`, has no floats, wall clock, threads, I/O, global
//! state or unordered maps, and never panics: every failure is an [`Error`].
#![no_std]
#![forbid(unsafe_code)]

extern crate alloc;

pub mod clock;
pub mod content;
pub mod engine;
pub mod error;
pub mod fault;
pub mod ids;
pub mod invariant;
pub mod model;
pub mod money;
pub mod queue;
pub mod rng;
pub mod trace;

pub use clock::{Duration, Time};
pub use content::Content;
pub use engine::{Config, Delivery, Engine, Forged, Next, Outgoing, TimerId, Wake};
pub use error::Error;
pub use fault::{
    CrashPoint, FaultKind, FaultPlan, FaultReport, Lane, PairShape, Preset, RailEvent, RailHooks,
    RailItem, RailReturn, RailStatus, Schedule, Step,
};
pub use ids::{ActorId, EdgeId, MsgId, Slug, Text};
pub use invariant::{Evaluator, Invariant, Outcome};
pub use model::{AnyModel, Ctx, Model, Params, Request, Run};
pub use money::{Currency, Money, Rate, RoundingMode};
pub use rng::Rng;
pub use trace::Trace;
