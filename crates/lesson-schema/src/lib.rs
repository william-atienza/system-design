//! `lesson-schema`: the typed shape of `lesson.toml` (P0-18, ADR-003) and of knowledge notes
//! (P0-34, ADR-004).
//!
//! Guides (P0-70): [`parse_guide`] reads one `guide.toml` into a [`Guide`], a content type
//! with four parts and no simulation; [`schema::guide_json_schema`] emits its schema.
//!
//! Notes: [`parse_note`] reads one note's frontmatter into a [`Note`]; [`Relation`] is the
//! closed relation vocabulary and [`Fit`] the fit-note shape; [`schema::note_json_schema`]
//! emits the same vocabulary as JSON Schema. `docs/knowledge-model.md` is the reference.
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

/// Declares an enum of fixed words: the variants, `ALL`, `as_str` and `parse`, with the word
/// as the serde name.
macro_rules! words {
    ($(#[$meta:meta])* $name:ident { $($(#[$vmeta:meta])* $variant:ident => $word:literal),+ $(,)? }) => {
        $(#[$meta])*
        #[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, serde::Serialize)]
        pub enum $name {
            $($(#[$vmeta])* #[serde(rename = $word)] $variant,)+
        }

        impl $name {
            /// Every value, in declaration order.
            pub const ALL: &'static [Self] = &[$(Self::$variant),+];

            /// The word as written in content.
            #[must_use]
            pub const fn as_str(self) -> &'static str {
                match self {
                    $(Self::$variant => $word,)+
                }
            }

            /// The value for a word, if there is one.
            #[must_use]
            pub fn parse(word: &str) -> Option<Self> {
                Self::ALL.iter().copied().find(|v| v.as_str() == word)
            }
        }

        impl core::fmt::Display for $name {
            fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
                f.write_str(self.as_str())
            }
        }
    };
}

mod cloud;
mod fit;
pub mod frontmatter;
mod guide;
mod ident;
mod invariant;
mod lesson;
mod money;
mod note;
mod relation;
mod rules;
mod run_value;
mod scenario;
mod scene;
pub mod schema;
mod status;
mod step;

pub use cloud::{
    Behaviour, Claim, ClaimKind, Cloud, CloudBox, CloudLesson, CloudNote, CloudOption, Clouds,
    CloudsVersion, MAX_BEHAVIOUR_LEN, MAX_BOXES, MAX_CLAIM_LEN, MAX_CLAIM_WORDS, MAX_CLOUD_NOTES,
    MAX_OFFICIAL_LEN, MAX_OPTION_GROUPS, MAX_SERVICE_LABEL_LEN, MAX_SETTING_LEN, MAX_SOURCE_LEN,
    OPTIONS_PER_GROUP, OWN_CODE_JOB, SOURCE_HOSTS, Service, Source, Treatment,
};
pub use fit::{FIT_SEPARATOR, FIT_SOURCE, FIT_TARGETS, Fit, FitLevel, OpsCost};
pub use guide::{
    Figure, GUIDE_SCHEMA_VERSION, Guide, GuideChecklist, GuideError, GuideId, GuidePart,
    GuideParts, GuideRule, GuideSchemaVersion, GuideSet, GuideStakes, GuideTemplate,
    GuideViolation, MAX_FIGURES, SIMULATION_FIELDS, WorkedExample, parse_guide,
};
pub use ident::{Date, LessonId, List, Slug, Text, is_forbidden_text_char};
pub use invariant::Invariant;
pub use lesson::{
    Alternative, Alternatives, Compliance, Decide, Difficulty, Lesson, LessonKind, Minutes, Naive,
    PartMarker, Parts, Question, ScenarioPart, Stakes,
};
pub use money::{Currency, MinorUnits, Money};
pub use note::{
    Category, Content, Knowledge, MAX_NOTE_TITLE_LEN, MAX_POINT_LEN, MAX_POINTS, MAX_SUMMARY_LEN,
    MAX_WHY_LEN, Need, Note, NoteError, NoteId, NoteKind, NoteRule, Persona, Property, parse_note,
};
pub use relation::{EXCLUSIVE, Relation};
pub use rules::{Rule, Violation};
pub use run_value::{
    RunContent, RunLiteral, RunValue, is_word_char, normalized as normalized_run_value,
};
pub use scenario::{Fault, FaultKind, Params, Quantity, Rate, Scenario, Seed, Value};
pub use scene::{
    Actor, Column, Coord, Edge, EdgeStyle, GridX, GridY, Icon, Scene, TableColumns, Zone,
};
pub use status::{ReviewState, SchemaVersion};
pub use step::{
    AppAmount, AppScreen, AppView, CardType, LensKind, LensNote, Outcome, PartName, Predict, Stage,
    Step,
};

/// The latest lesson schema version, written as `schema_version` in a new `lesson.toml`.
///
/// It is separate from the trace contract version (`docs/trace-contract.md`). Additive changes
/// raise the minor number; a breaking change raises the major number and ships an `sdc`
/// migration in the same pull request (ADR-003, Compatibility). 1.1 (P0-82, ruling on #103) adds
/// the optional `[[outcomes]]` table, and step titles and outcome texts in `steps.<lang>.md`. 1.2
/// (P0-83) adds the optional step companions `stage`, `predict`, `app` and `lens`, and the
/// predict and lens texts in `steps.<lang>.md`. Money run values and pending statement lines
/// (#267) complete the 1.2 `app` field and stay in 1.2 (`docs/lesson-format.md`, Versioning).
/// 1.3 (P1-279) adds the optional step field `inspect`, the switch of the payload inspector. 1.4
/// (P1-279, slice 2) adds the optional field notes in `steps.<lang>.md`.
pub const SCHEMA_VERSION: &str = "1.4";

/// Every lesson schema version this reader accepts, oldest first. An older lesson stays valid
/// and compiles as before: a 1.0 lesson has no outcomes and no step titles, a 1.0 or 1.1 lesson
/// has no step companion, only a lesson of 1.3 or later has a step with `inspect`, and only a 1.4
/// lesson has field notes.
pub const LESSON_SCHEMA_VERSIONS: &[&str] = &["1.0", "1.1", "1.2", "1.3", SCHEMA_VERSION];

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
    /// The columns of a table after the key (NEP-13): an actor that names its columns names both.
    pub const STORE_COLUMNS: usize = 2;
    /// Most tables of one store whose columns an actor names.
    pub const STORE_TABLES: usize = 2;
    /// Longest column: two field names with a `+` between them.
    pub const MAX_COLUMN_LEN: usize = 2 * MAX_SLUG_LEN + 1;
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
    /// Longest step card title, in characters (schema 1.1; `sdc check`): the lesson title limit.
    pub const MAX_STEP_TITLE_LEN: usize = MAX_TITLE_LEN;
    /// Longest "you will be able to" text, in characters (schema 1.1; `sdc check`).
    pub const MAX_OUTCOME_LEN: usize = 160;
    /// Most "you will be able to" items in one lesson (schema 1.1).
    pub const MAX_OUTCOMES: usize = 8;
    /// Most stage tags in the closed list (schema 1.2; batch 13 ruling 2).
    pub const MAX_STAGES: usize = 12;
    /// Most steps with a predict question in one lesson (schema 1.2; ruling 3).
    pub const MAX_PREDICTS: usize = 3;
    /// Longest predict question, in characters (schema 1.2; `sdc check`; design PRD-2).
    pub const MAX_PREDICT_QUESTION_LEN: usize = 140;
    /// Longest predict option text, in characters (schema 1.2; `sdc check`; design PRD-2).
    pub const MAX_PREDICT_OPTION_LEN: usize = 80;
    /// Most words in a predict question's reason, the text shown when the answer is revealed
    /// (schema 1.2; `sdc check`; design PRD-2).
    pub const MAX_PREDICT_REASON_WORDS: usize = 40;
    /// Longest predict reason, in characters: a backstop that bounds the compiled text; the
    /// authoring limit is [`MAX_PREDICT_REASON_WORDS`].
    pub const MAX_PREDICT_REASON_LEN: usize = 320;
    /// Most run-value amounts on one app screen: three statement lines (schema 1.2; P1-141).
    pub const MAX_APP_AMOUNTS: usize = 3;
    /// Most lens notes on one step: one of each kind (schema 1.2; design LNS-4).
    pub const MAX_LENS_NOTES: usize = 3;
    /// Most words in a lens note text (schema 1.2; `sdc check`; design LNS-4).
    pub const MAX_LENS_NOTE_WORDS: usize = 50;
    /// Longest lens note text, in characters: a backstop that bounds the compiled text; the
    /// authoring limit is [`MAX_LENS_NOTE_WORDS`].
    pub const MAX_LENS_NOTE_LEN: usize = 400;
    /// Longest name of a design, in characters (P1-105): one line of a compare mode list at
    /// 375 px.
    pub const MAX_DESIGN_NAME_LEN: usize = 40;
    /// Most field notes in one lesson (schema 1.4; `sdc check`).
    pub const MAX_FIELD_NOTES: usize = 32;
    /// Most words in a field note (schema 1.4; `sdc check`).
    pub const MAX_FIELD_NOTE_WORDS: usize = 30;
    /// Longest field note, in characters: a backstop that bounds the compiled text; the
    /// authoring limit is [`MAX_FIELD_NOTE_WORDS`].
    pub const MAX_FIELD_NOTE_LEN: usize = 240;
    /// Most run values one lesson declares (P0-82, #173).
    pub const MAX_RUN_VALUES: usize = 8;
    /// Fewest characters in a run value literal: a shorter one would match ordinary words.
    pub const MIN_RUN_LITERAL_LEN: usize = 4;
    /// Most characters in a run value literal.
    pub const MAX_RUN_LITERAL_LEN: usize = 40;
    /// Longest free text in a parameter value (the trace contract's limit).
    pub const MAX_TEXT_LEN: usize = 256;
    /// Most decimal digits in a money amount; every such amount fits an `i64`.
    pub const MAX_MINOR_DIGITS: usize = 18;
    /// Most fractional digits in a rate (the trace contract's limit).
    pub const MAX_RATE_FRACTION_DIGITS: usize = 18;
    /// Content rule for `sdc check`: most words in one step card body ("Typography").
    pub const STEP_CARD_MAX_WORDS: usize = 60;
    /// Content rule for Vale: most words in one sentence of learner text (docs/authoring-guide.md).
    pub const SENTENCE_MAX_WORDS: usize = 20;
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
