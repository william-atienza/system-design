//! The [`Model`] trait, the run loop that drives one, and the helpers a model is built
//! from.
//!
//! A model is one design (a payment path, an idempotency store, a saga) written as plain
//! Rust over the engine. It declares what it is made of and reacts to what arrives; the run
//! loop ([`run`]) does everything else: it checks the request's parameters, builds the
//! engine, declares the actors and edges, installs the fault plan, evaluates the invariants
//! after setup and after every event the model handles, and returns the trace. A model has
//! no rendering concepts: no pixels, colours, positions or durations of animation. The
//! player derives all of that from the trace.
//!
//! # Writing a model
//!
//! Copy the toy reference model, `sim_models::toy::request_response`, and change it. The
//! steps:
//!
//! 1. **Pick a stable id**, a slug such as `idempotency-store`. Lessons name the model by it
//!    in `lesson.toml`, and the trace header carries it.
//! 2. **Declare parameters** ([`Model::params`]) as a static list of [`ParamSpec`]s, each
//!    with a default and bounds. Offer the naive and the fixed design as one
//!    [`ParamKind::Choice`] named `variant`, so "break it" and "the fix" are two scenarios
//!    of one model. Use quantities with units for times and counts, and money for amounts;
//!    never a bare number.
//! 3. **Declare actors and edges** ([`Model::actors`], [`Model::edges`]) with [`actor`] and
//!    [`edge`]. A request and its reply travel on two edges, one each way. Stay within the
//!    lesson's node and edge budget.
//! 4. **Declare supported faults** ([`Model::supported_faults`]). A fault plan with any
//!    other kind is refused before the run starts, never silently ignored. A model that
//!    supports `concurrent-pair` also declares its two requests and their atomic steps
//!    ([`Model::concurrent_pair`]) and handles [`Next::Step`].
//! 5. **Declare one to four invariants** ([`Model::invariants`]), from
//!    [`crate::invariant::builtin`] where they fit. Expose the facts they read through
//!    [`crate::invariant::Ledger`] and [`crate::invariant::Payments`] on the state.
//! 6. **Declare markers** ([`Model::markers`]): every narration point a lesson step may bind
//!    to, as stable slugs. Recording a marker the model does not declare is an error. A
//!    marker names the first time something happens; [`Ctx::marker`] hands it out once and
//!    returns no annotations after that.
//! 7. **Write `init`** ([`Model::init`]): build the state from the parameters and start the
//!    run, usually by sending the first message.
//! 8. **Write `handle`** ([`Model::handle`]): react to one [`Next`] (a delivered message, a
//!    fired timer or a forged message) by changing the state and calling [`Ctx`]: send,
//!    set or cancel timers, record `state` changes ([`Status`]), store rows ([`Table`]) and
//!    journal lines ([`Journal`]). Mark commit points with [`Ctx::crash_point`] if the model
//!    supports crash faults.
//! 9. **Register it** in `sim-models` behind the Cargo feature of its curriculum module, and
//!    add tests that run the naive variant into a violation and the fixed variant through
//!    the same fault and seed with every invariant holding.
//!
//! Rules a model keeps, which the types and lints mostly enforce:
//!
//! - Deterministic: the only randomness is [`Ctx::rng`]; time is [`Ctx::now`]; maps are
//!   ordered. The same request gives the same trace on every platform.
//! - Money is [`crate::Money`]; arithmetic is checked; no floats, no `unwrap`, no indexing.
//! - A whole journal entry is posted in one handler call ([`Journal::post`]), so invariants
//!   only ever see complete entries.
//! - State words come from the design language's state vocabulary
//!   (`docs/design-language/kind-to-visual.md`), so the player colours them.
//! - Any error from a handler ends the run; it is a model defect or a limit, not a result.
//!   A broken invariant is a result: it is recorded and the run goes on.
//!
//! # Dynamic dispatch
//!
//! [`Model`] has associated types for the state and the message data, so it is not object
//! safe. [`AnyModel`] is: it hides those types behind [`AnyModel::run_request`], and every
//! [`Model`] implements it. A registry holds `&dyn AnyModel` and finds a model by id.

mod actor;
mod ctx;
mod params;
mod store;

pub use actor::{Status, actor, edge};
pub use ctx::{Ctx, Message};
pub use params::{ParamError, ParamKind, ParamProblem, ParamSpec, Params};
pub use store::{Journal, Leg, MAX_VISIBLE_ROWS, Table};

use alloc::boxed::Box;
use alloc::vec::Vec;

use crate::engine::{Config, Engine, MAX_STEPS, Next};
use crate::error::Error;
use crate::fault::{FaultKind, FaultPlan, FaultReport, PairShape};
use crate::ids::Slug;
use crate::invariant::{Evaluator, Invariant};
use crate::trace::{Actor, Edge, Fields, MAX_EVENTS, Trace};

/// One design as a simulation: what it is made of, and how it reacts to what arrives.
///
/// See the [module documentation](self) for how to write one.
pub trait Model {
    /// The model's state: everything its actors know, and the facts its invariants read.
    type State;
    /// The model's own data on messages and timers. `Clone`, because a `duplicate` fault
    /// delivers the same message twice.
    type Msg: Clone;

    /// The model's id, a stable slug (`request-response`).
    fn id(&self) -> &str;

    /// The parameters a scenario may set, with defaults and bounds.
    fn params(&self) -> &[ParamSpec];

    /// Every marker the model may record, as stable slugs. Lesson steps bind to these.
    fn markers(&self) -> &[&str];

    /// The fault kinds the model handles. Any other kind in a plan is an error.
    fn supported_faults(&self) -> &[FaultKind];

    /// The two requests a `concurrent-pair` fault launches, each with its reference and its
    /// number of atomic steps. The default declares none, and a plan with the fault is then
    /// refused. A model that returns a pair handles each [`Next::Step`] as one atomic unit.
    ///
    /// # Errors
    /// Any error building the pair, such as [`Error::InvalidPair`].
    fn concurrent_pair(&self, params: &Params) -> Result<Option<PairShape>, Error> {
        let _ = params;
        Ok(None)
    }

    /// The actors, in the order the trace lists them.
    ///
    /// # Errors
    /// Any error building them, such as [`Error::InvalidSlug`].
    fn actors(&self, params: &Params) -> Result<Vec<Actor>, Error>;

    /// The directed edges between declared actors.
    ///
    /// # Errors
    /// Any error building them, such as [`Error::InvalidSlug`].
    fn edges(&self, params: &Params) -> Result<Vec<Edge>, Error>;

    /// One to four invariants over the state, checked after setup and after every event.
    ///
    /// # Errors
    /// Any error building them, such as [`Error::UndeclaredParam`].
    fn invariants(&self, params: &Params) -> Result<Vec<Box<dyn Invariant<Self::State>>>, Error>;

    /// Builds the state and starts the run: actors and edges are declared and the fault plan
    /// installed, so the model may send, set timers and record events.
    ///
    /// # Errors
    /// Any error ends the run.
    fn init(&self, params: &Params, ctx: &mut Ctx<Self::Msg>) -> Result<Self::State, Error>;

    /// Reacts to one event: a delivered message (its `receive` is already recorded), a
    /// fired timer, or a forged message.
    ///
    /// # Errors
    /// Any error ends the run.
    fn handle(
        &self,
        state: &mut Self::State,
        next: Next<Self::Msg>,
        ctx: &mut Ctx<Self::Msg>,
    ) -> Result<(), Error>;
}

/// What to run: the scenario name, the seed, the parameters and the fault plan, as a run
/// request carries them, plus the run's limits.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Request {
    /// The scenario slug, written to the trace header.
    pub scenario: Slug,
    /// The seed for the run's generator.
    pub seed: u64,
    /// Parameter values; any parameter not named takes its default.
    pub params: Fields,
    /// The fault plan.
    pub faults: FaultPlan,
    /// Most events the trace may hold (at most 100,000).
    pub max_events: u32,
    /// Most queue items the run may process (at most 1,000,000).
    pub max_steps: u64,
}

impl Request {
    /// A request for `scenario` with `seed`, default parameters, no faults and the
    /// contract's limits.
    #[must_use]
    pub const fn new(scenario: Slug, seed: u64) -> Self {
        Self {
            scenario,
            seed,
            params: Fields::new(),
            faults: FaultPlan::new(),
            max_events: MAX_EVENTS,
            max_steps: MAX_STEPS,
        }
    }
}

/// The result of a run: the trace, and what each fault of the plan did. A fault with no
/// effect matched nothing; the caller reports it, never hides it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Run {
    /// The trace.
    pub trace: Trace,
    /// How often each fault took effect.
    pub faults: FaultReport,
}

/// A run with the model's final state, for tests and tools that inspect it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Finished<S> {
    /// The trace and fault report.
    pub run: Run,
    /// The model's state when the run ended.
    pub state: S,
}

/// Runs `model` on `request`.
///
/// In order: resolve the parameters; create the engine; declare the actors and edges;
/// validate and install the fault plan against the model's supported faults; build the
/// invariant evaluator; call [`Model::init`]; evaluate the invariants; then, until nothing
/// is left to happen, take the next event, hand it to [`Model::handle`] and evaluate the
/// invariants again. Each evaluation records an `invariant` event for each invariant whose
/// outcome changed (and for each on the first evaluation), so a violation appears in the
/// trace right after the event that caused it.
///
/// # Errors
/// [`Error::Param`] for a bad parameter, [`Error::Fault`] for a bad or unsupported fault,
/// [`Error::InvariantCount`] for a model with no invariant or more than four, a limit such as
/// [`Error::EventLimit`] or [`Error::StepLimit`], or any error the model returns.
pub fn run<M: Model + ?Sized>(model: &M, request: &Request) -> Result<Finished<M::State>, Error> {
    let params = Params::resolve(model.params(), &request.params)?;
    let config = Config {
        model: Slug::new(model.id())?,
        scenario: request.scenario.clone(),
        seed: request.seed,
        max_events: request.max_events,
        max_steps: request.max_steps,
    };
    let mut engine: Engine<M::Msg> = Engine::new(config)?;
    for a in model.actors(&params)? {
        engine.declare_actor(a.id, a.kind)?;
    }
    for e in model.edges(&params)? {
        engine.declare_edge(e.id, e.from, e.to)?;
    }
    if let Some(shape) = model.concurrent_pair(&params)? {
        engine.declare_pair(shape)?;
    }
    engine.install_faults(&request.faults, model.supported_faults())?;
    let mut evaluator = Evaluator::new(model.invariants(&params)?)?;
    let mut ctx = Ctx::new(engine, model.markers())?;
    let mut state = model.init(&params, &mut ctx)?;
    evaluator.evaluate_into(&state, &mut ctx.engine)?;
    while let Some(next) = ctx.engine.step()? {
        model.handle(&mut state, next, &mut ctx)?;
        evaluator.evaluate_into(&state, &mut ctx.engine)?;
    }
    let faults = ctx.engine.fault_report();
    let trace = ctx.engine.finish()?;
    Ok(Finished {
        run: Run { trace, faults },
        state,
    })
}

/// What a registry shows about a model without running it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ModelInfo<'a> {
    /// The model's id.
    pub id: &'a str,
    /// Its parameters.
    pub params: &'a [ParamSpec],
    /// Its markers.
    pub markers: &'a [&'a str],
    /// The fault kinds it supports.
    pub supported_faults: &'a [FaultKind],
}

/// A model behind dynamic dispatch, for a registry that finds models by id. Every [`Model`]
/// implements it.
pub trait AnyModel {
    /// The model's id, parameters, markers and supported faults.
    fn info(&self) -> ModelInfo<'_>;

    /// Runs the model on `request` (see [`run`]).
    ///
    /// # Errors
    /// As [`run`].
    fn run_request(&self, request: &Request) -> Result<Run, Error>;
}

impl<M: Model> AnyModel for M {
    fn info(&self) -> ModelInfo<'_> {
        ModelInfo {
            id: self.id(),
            params: self.params(),
            markers: self.markers(),
            supported_faults: self.supported_faults(),
        }
    }

    fn run_request(&self, request: &Request) -> Result<Run, Error> {
        run(self, request).map(|f| f.run)
    }
}
