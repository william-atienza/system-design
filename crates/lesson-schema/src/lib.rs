//! `lesson-schema`: the typed shape of `lesson.toml` (P0-18, ADR-003).
//!
//! [`Lesson`] and the types it holds describe one lesson: metadata, the scene, scenarios with
//! their fault plans, invariants, the nine anatomy parts and the steps. Reading a lesson has two
//! layers, in this order:
//!
//! 1. **Shape.** `toml` and `serde` read the file into the types. Unknown fields, wrong types,
//!    money written as a number, out-of-range values and list lengths fail here, with the span of
//!    the offending value.
//! 2. **Rules.** [`Lesson::validate`] checks the parts each kind requires (also stated in the
//!    JSON Schema) and what neither a type nor a schema can state: unique ids, references
//!    between tables and supported faults. Each failure is a [`Violation`] with a stable
//!    [`Rule`] code and a path.
//!
//! [`schema::json_schema`] emits the shape and the kind rules as JSON Schema (draft 2020-12);
//! the `emit-schema` binary writes it, and the TypeScript types are generated from that file.
//! Content rules that need the prose (word counts, sentence length, raw HTML) are not types:
//! [`limits`] carries their constants and `sdc check` (P0-19) enforces them.
#![forbid(unsafe_code)]
// The schema in `schema.rs` is one `json!` literal, deeper than the default macro limit.
#![recursion_limit = "512"]

mod ident;
mod invariant;
mod lesson;
mod money;
mod rules;
mod scenario;
mod scene;
pub mod schema;
mod status;
mod step;

pub use ident::{Date, LessonId, List, Slug, Text};
pub use invariant::Invariant;
pub use lesson::{
    Alternative, Alternatives, Compliance, Decide, Difficulty, Lesson, LessonKind, Minutes, Naive,
    PartMarker, Parts, Question, ScenarioPart, Stakes,
};
pub use money::{Currency, MinorUnits, Money};
pub use rules::{Rule, Violation};
pub use scenario::{Fault, FaultKind, Params, Quantity, Rate, Scenario, Seed, Value};
pub use scene::{Actor, Coord, Edge, EdgeStyle, GridX, GridY, Icon, Scene, Zone};
pub use status::{ReviewState, SchemaVersion};
pub use step::{CardType, PartName, Step};

/// The version of this schema, written as `schema_version` in every `lesson.toml`.
///
/// It is separate from the trace contract version (`docs/trace-contract.md`). Additive changes
/// raise the minor number; a breaking change raises the major number and ships an `sdc`
/// migration in the same pull request (ADR-003, Compatibility).
pub const SCHEMA_VERSION: &str = "1.0";

/// Limits from the plan. The types enforce the structural ones; `sdc` enforces the rest.
pub mod limits {
    /// Scene width in px ("Node, edge and packet grammar"; the 1200 by 675 grid).
    pub const GRID_WIDTH: u16 = 1200;
    /// Scene height in px.
    pub const GRID_HEIGHT: u16 = 675;
    /// Positions snap to this grid ("Identity and themes": an 8 px grid).
    pub const GRID_STEP: u16 = 8;
    /// Most nodes (actors) in one scene.
    pub const MAX_NODES: usize = 9;
    /// Most edges in one scene.
    pub const MAX_EDGES: usize = 12;
    /// Fewest invariants a lesson declares ("The invariant bar").
    pub const MIN_INVARIANTS: usize = 1;
    /// Most invariants a lesson declares.
    pub const MAX_INVARIANTS: usize = 4;
    /// Fewest alternatives in part 5 ("two or more").
    pub const MIN_ALTERNATIVES: usize = 2;
    /// Most alternatives in part 5.
    pub const MAX_ALTERNATIVES: usize = 4;
    /// Fewest questions in part 9 ("three to five").
    pub const MIN_QUESTIONS: usize = 3;
    /// Most questions in part 9.
    pub const MAX_QUESTIONS: usize = 5;
    /// Fewest options in one part 9 question.
    pub const MIN_OPTIONS: usize = 2;
    /// Most options in one part 9 question.
    pub const MAX_OPTIONS: usize = 5;
    /// Most steps in one lesson.
    pub const MAX_STEPS: usize = 64;
    /// Most scenarios in one lesson.
    pub const MAX_SCENARIOS: usize = 16;
    /// Most faults in one scenario's plan (the trace contract's limit).
    pub const MAX_FAULTS: usize = 32;
    /// Most entries in a scenario's parameter map (the trace contract's limit).
    pub const MAX_PARAMS: usize = 32;
    /// Most entries in one fault's parameter map (the trace contract's limit).
    pub const MAX_FAULT_PARAMS: usize = 16;
    /// Most entries in the prerequisite, failure-mode, note and control lists.
    pub const MAX_LINKS: usize = 32;
    /// Shortest lesson duration in minutes.
    pub const MIN_DURATION_MINUTES: u8 = 1;
    /// Longest lesson duration in minutes.
    pub const MAX_DURATION_MINUTES: u8 = 90;
    /// Longest slug, in characters (the trace contract's limit).
    pub const MAX_SLUG_LEN: usize = 64;
    /// Longest lesson id, in characters (`b1`, `toy`).
    pub const MAX_LESSON_ID_LEN: usize = 16;
    /// Longest lesson title, in characters.
    pub const MAX_TITLE_LEN: usize = 80;
    /// Longest actor name, in characters.
    pub const MAX_ACTOR_NAME_LEN: usize = 32;
    /// Longest invariant label, in characters.
    pub const MAX_INVARIANT_LABEL_LEN: usize = 60;
    /// Longest free text in a parameter value (the trace contract's limit).
    pub const MAX_TEXT_LEN: usize = 256;
    /// Most decimal digits in a money amount; every such amount fits an `i64`.
    pub const MAX_MINOR_DIGITS: usize = 18;
    /// Most fractional digits in a rate (the trace contract's limit).
    pub const MAX_RATE_FRACTION_DIGITS: usize = 18;
    /// Content rule for `sdc check`: most words in one step card body ("Typography").
    pub const STEP_CARD_MAX_WORDS: usize = 60;
    /// Content rule for `sdc check`: most words in one sentence ("under 25 words").
    pub const SENTENCE_MAX_WORDS: usize = 24;
    /// Content rule for `sdc build`: most lesson data per lesson, gzipped, traces excluded.
    pub const LESSON_DATA_MAX_GZIP_BYTES: usize = 20 * 1024;
}

/// Why a `lesson.toml` was rejected.
#[derive(Debug)]
pub enum Error {
    /// Layer 1: the text is not TOML, or does not fit the types. The `toml` error carries the
    /// byte span of the offending value.
    Shape(toml::de::Error),
    /// Layer 2: the shape is right, but one or more rules failed. Never empty.
    Rules(Vec<Violation>),
}

impl core::fmt::Display for Error {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        match self {
            Self::Shape(e) => write!(f, "{e}"),
            Self::Rules(v) => {
                for (n, violation) in v.iter().enumerate() {
                    if n > 0 {
                        writeln!(f)?;
                    }
                    write!(f, "{violation}")?;
                }
                Ok(())
            }
        }
    }
}

impl std::error::Error for Error {}

/// Reads a `lesson.toml` and checks its rules.
///
/// # Errors
///
/// [`Error::Shape`] when the text does not fit the types, [`Error::Rules`] when a rule fails.
pub fn parse_lesson(src: &str) -> Result<Lesson, Error> {
    let lesson: Lesson = toml::from_str(src).map_err(Error::Shape)?;
    lesson.validate().map_err(Error::Rules)?;
    Ok(lesson)
}
