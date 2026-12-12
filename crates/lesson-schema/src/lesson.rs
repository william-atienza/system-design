//! The lesson: metadata, scene, scenarios, invariants, the nine anatomy parts and the steps
//! ("Lesson anatomy"; ADR-003).

use core::fmt;

use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};

use crate::ident::{Date, LessonId, List, Slug, Text};
use crate::invariant::Invariant;
use crate::limits::{
    MAX_ALTERNATIVES, MAX_DURATION_MINUTES, MAX_INVARIANTS, MAX_LINKS, MAX_OPTIONS, MAX_OUTCOMES,
    MAX_QUESTIONS, MAX_RUN_VALUES, MAX_SCENARIOS, MAX_STEPS, MAX_TITLE_LEN, MIN_ALTERNATIVES,
    MIN_DURATION_MINUTES, MIN_INVARIANTS, MIN_OPTIONS, MIN_QUESTIONS,
};
use crate::money::Money;
use crate::run_value::RunValue;
use crate::scenario::{FaultKind, Scenario};
use crate::scene::Scene;
use crate::status::{ReviewState, SchemaVersion};
use crate::step::{Outcome, PartName, Step};

/// One lesson, as written in `lessons/<lesson-id>-<slug>/lesson.toml`.
///
/// Fields appear in this order in the file; tables (`scene`, `scenarios`, `invariants`,
/// `parts`, `steps`, `outcomes`) follow the plain keys, as TOML requires.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Lesson {
    /// The lesson schema version, `"1.0"` or `"1.1"`.
    pub schema_version: SchemaVersion,
    /// The lesson id, such as `b1`.
    pub id: LessonId,
    /// The slug after the id in the folder name, such as `idempotency-keys`.
    pub slug: Slug,
    /// The title shown to learners.
    pub title: Text<MAX_TITLE_LEN>,
    /// Which parts the lesson must have.
    pub kind: LessonKind,
    /// The content review state.
    pub status: ReviewState,
    /// The date the SME Verifier signed. Present exactly when `status` is `verified`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub verified_on: Option<Date>,
    /// Expected time to complete, in minutes.
    pub duration_minutes: Minutes,
    /// How hard the lesson is.
    pub difficulty: Difficulty,
    /// Lesson ids to take first.
    #[serde(default)]
    pub prerequisites: List<LessonId, 0, MAX_LINKS>,
    /// Failure modes this lesson's design mitigates: `kb/` failure-mode note ids.
    #[serde(default)]
    pub mitigates: List<Slug, 0, MAX_LINKS>,
    /// Linked knowledge notes: `kb/` note ids (the filename without `.md`).
    #[serde(default)]
    pub notes: List<Slug, 0, MAX_LINKS>,
    /// The faults the fault deck offers for this lesson. Every scenario's faults come from it.
    #[serde(default)]
    pub supported_faults: List<FaultKind, 0, { FaultKind::ALL.len() }>,
    /// The scene.
    pub scene: Scene,
    /// The authored scenarios.
    pub scenarios: List<Scenario, 1, MAX_SCENARIOS>,
    /// The invariants on the invariant bar, one to four.
    pub invariants: List<Invariant, MIN_INVARIANTS, MAX_INVARIANTS>,
    /// The anatomy parts present.
    pub parts: Parts,
    /// The steps, in anatomy order.
    pub steps: List<Step, 1, MAX_STEPS>,
    /// The "you will be able to" items of the learning checklist: optional, schema 1.1 only.
    #[serde(default, skip_serializing_if = "List::is_empty")]
    pub outcomes: List<Outcome, 0, MAX_OUTCOMES>,
    /// Named values the cards quote and the run decides (P0-82, #173): optional, any schema
    /// version. `sdc check` proves each literal is what the default golden carries.
    #[serde(default, skip_serializing_if = "List::is_empty")]
    pub run_values: List<RunValue, 0, MAX_RUN_VALUES>,
}

impl Lesson {
    /// The step count (lesson metadata). Derived, so it cannot disagree with the steps.
    #[must_use]
    pub fn step_count(&self) -> usize {
        self.steps.len()
    }

    /// The folder name the lesson must live in: `<lesson-id>-<slug>`.
    #[must_use]
    pub fn folder_name(&self) -> String {
        format!("{}-{}", self.id, self.slug)
    }

    /// The scenario of a part with none of its own: the fix scenario, else the break scenario,
    /// else the lesson's first scenario by id (a `concept` lesson has no fix part). `lesson.json`
    /// keys `traces` by scenario id, sorted, so this is also the first trace.
    #[must_use]
    pub fn default_scenario(&self) -> Option<&Slug> {
        self.parts
            .scenario(PartName::Fix)
            .or_else(|| self.parts.scenario(PartName::Break))
            .or_else(|| self.scenarios.iter().map(|s| &s.id).min())
    }

    /// The scenario a step of `part` plays: the part's own scenario (`parts.<part>.scenario`),
    /// else [`Self::default_scenario`]. This is the one place the rule lives: `sdc build` writes
    /// the answer into `lesson.json` as `steps[].scenario`, and the site and the player read it
    /// from there (#146, #161, #166).
    #[must_use]
    pub fn played_scenario(&self, part: PartName) -> Option<&Slug> {
        self.parts
            .scenario(part)
            .or_else(|| self.default_scenario())
    }

    /// For each step, in order, whether it is a playing step (schema 1.2): the first step of the
    /// lesson to bind its marker in the scenario it plays. A later step on the same scenario and
    /// marker shows the same moment and plays nothing new (the player's timeline gives such a
    /// step no events), so it needs no stage of its own.
    #[must_use]
    pub fn playing_steps(&self) -> Vec<bool> {
        let mut seen = std::collections::BTreeSet::new();
        self.steps
            .iter()
            .map(|s| seen.insert((self.played_scenario(s.part), s.marker.as_str())))
            .collect()
    }
}

/// The three lesson kinds ("Lesson anatomy").
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum LessonKind {
    /// All nine parts. Every lesson not listed under the other kinds.
    Design,
    /// Parts 1 and 5 to 9; parts 2 to 4 are optional.
    Concept,
    /// All nine, but part 2 links to another lesson instead of repeating its naive design.
    Application,
}

impl LessonKind {
    /// The parts this kind requires, in anatomy order.
    #[must_use]
    pub fn required_parts(self) -> &'static [PartName] {
        match self {
            Self::Design | Self::Application => &PartName::ALL,
            Self::Concept => &[
                PartName::Stakes,
                PartName::Alternatives,
                PartName::TradeOffs,
                PartName::WhenNot,
                PartName::Compliance,
                PartName::Decide,
            ],
        }
    }

    /// The identifier as written in `lesson.toml`.
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Design => "design",
            Self::Concept => "concept",
            Self::Application => "application",
        }
    }
}

impl fmt::Display for LessonKind {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// Lesson difficulty.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Difficulty {
    /// No prior system-design knowledge assumed.
    Introductory,
    /// Assumes the module's earlier lessons.
    Intermediate,
    /// Assumes several modules.
    Advanced,
}

/// A whole number of minutes, 1 to 90.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize)]
#[serde(transparent)]
pub struct Minutes(u8);

impl Minutes {
    /// The minutes.
    #[must_use]
    pub fn get(self) -> u8 {
        self.0
    }
}

impl<'de> Deserialize<'de> for Minutes {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let v = u8::deserialize(d)?;
        if (MIN_DURATION_MINUTES..=MAX_DURATION_MINUTES).contains(&v) {
            Ok(Self(v))
        } else {
            Err(D::Error::custom(format!(
                "duration {v} is out of range: use {MIN_DURATION_MINUTES} to {MAX_DURATION_MINUTES} minutes"
            )))
        }
    }
}

/// The `[parts]` table. A part is present when its table is. Which parts are required depends
/// on the kind ([`LessonKind::required_parts`]).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "kebab-case")]
pub struct Parts {
    /// 1. Stakes.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stakes: Option<Stakes>,
    /// 2. Naive design.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub naive: Option<Naive>,
    /// 3. Break it.
    #[serde(default, rename = "break", skip_serializing_if = "Option::is_none")]
    pub break_it: Option<ScenarioPart>,
    /// 4. The fix.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fix: Option<ScenarioPart>,
    /// 5. Alternatives.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub alternatives: Option<Alternatives>,
    /// 6. Trade-off table.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub trade_offs: Option<PartMarker>,
    /// 7. When not to use.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub when_not: Option<PartMarker>,
    /// 8. Compliance notes.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub compliance: Option<Compliance>,
    /// 9. Decide.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub decide: Option<Decide>,
}

impl Parts {
    /// Whether the part's table is present.
    #[must_use]
    pub fn has(&self, part: PartName) -> bool {
        match part {
            PartName::Stakes => self.stakes.is_some(),
            PartName::Naive => self.naive.is_some(),
            PartName::Break => self.break_it.is_some(),
            PartName::Fix => self.fix.is_some(),
            PartName::Alternatives => self.alternatives.is_some(),
            PartName::TradeOffs => self.trade_offs.is_some(),
            PartName::WhenNot => self.when_not.is_some(),
            PartName::Compliance => self.compliance.is_some(),
            PartName::Decide => self.decide.is_some(),
        }
    }

    /// The scenario `part` names itself, if its table is present and carries one: `naive`
    /// (unless it links to another lesson), `break` and `fix` always do; every other part may.
    /// What a step of a part with none plays is the build's rule, not the reader's: `sdc build`
    /// resolves it and writes it into `lesson.json` (`steps[].scenario`).
    #[must_use]
    pub fn scenario(&self, part: PartName) -> Option<&Slug> {
        match part {
            PartName::Stakes => self.stakes.as_ref().and_then(|p| p.scenario.as_ref()),
            PartName::Naive => self.naive.as_ref().and_then(|p| p.scenario.as_ref()),
            PartName::Break => self.break_it.as_ref().map(|p| &p.scenario),
            PartName::Fix => self.fix.as_ref().map(|p| &p.scenario),
            PartName::Alternatives => self.alternatives.as_ref().and_then(|p| p.scenario.as_ref()),
            PartName::TradeOffs => self.trade_offs.as_ref().and_then(|p| p.scenario.as_ref()),
            PartName::WhenNot => self.when_not.as_ref().and_then(|p| p.scenario.as_ref()),
            PartName::Compliance => self.compliance.as_ref().and_then(|p| p.scenario.as_ref()),
            PartName::Decide => self.decide.as_ref().and_then(|p| p.scenario.as_ref()),
        }
    }
}

/// Part 1: the money at stake. The sentence itself is prose in `steps.<lang>.md`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Stakes {
    /// The amount the failure loses or creates.
    pub amount: Money,
    /// The scenario the stakes step plays, for a lesson that opens on a run of its own (the
    /// naive happy path, before anything goes wrong). Without it the step plays what a part
    /// with no scenario plays.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scenario: Option<Slug>,
}

/// Part 2. A `design` or `concept` lesson names the scenario that runs the naive design; an
/// `application` lesson links to the lesson whose naive design it builds on, instead.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Naive {
    /// The scenario that runs the naive design on the happy path.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scenario: Option<Slug>,
    /// The lesson whose naive design this one builds on (application lessons only).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub link: Option<LessonId>,
}

/// Parts 3 and 4: the scenario that runs the part.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ScenarioPart {
    /// The scenario id.
    pub scenario: Slug,
}

/// Part 5: the alternatives compared with the fix.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Alternatives {
    /// Two to four alternative designs.
    pub designs: List<Alternative, MIN_ALTERNATIVES, MAX_ALTERNATIVES>,
    /// The scenario the steps of this part play. Each alternative names its own for compare
    /// mode; this one is for the part's narration steps.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scenario: Option<Slug>,
}

/// One alternative design in compare mode.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Alternative {
    /// Id, unique among the alternatives; its name and summary are prose.
    pub id: Slug,
    /// The scenario that runs this alternative under the same inputs as the fix.
    pub scenario: Slug,
}

/// A part whose content is all prose (parts 6 and 7): a table with no key marks it present.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PartMarker {
    /// The scenario the steps of this part play, when not the one a part with no scenario plays.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scenario: Option<Slug>,
}

/// Part 8: compliance notes. The notes are prose; this lists the related controls.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Compliance {
    /// `kb/` control note ids for the relevant control families.
    #[serde(default)]
    pub controls: List<Slug, 0, MAX_LINKS>,
    /// The scenario the steps of this part play, when not the one a part with no scenario plays.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scenario: Option<Slug>,
}

/// Part 9: "what would you pick" questions.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Decide {
    /// Three to five questions.
    pub questions: List<Question, MIN_QUESTIONS, MAX_QUESTIONS>,
    /// The scenario the steps of this part play, when not the one a part with no scenario plays.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scenario: Option<Slug>,
}

/// One question. Its text, the option texts and the justification are prose.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Question {
    /// Id, unique among the questions.
    pub id: Slug,
    /// Option ids, two to five.
    pub options: List<Slug, MIN_OPTIONS, MAX_OPTIONS>,
    /// The option id of the justified answer.
    pub answer: Slug,
}
