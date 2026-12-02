//! The guide: a content type with four parts and no simulation (P0-70; plan "Lesson anatomy",
//! guides paragraph; ADR-003).
//!
//! A guide lives in `guides/<guide-id>-<slug>/`: `guide.toml` holds the metadata and the four
//! part tables, and `guide.<lang>.md` holds the prose, one `## <part>` section per part. The
//! four parts are stakes, worked example, template and checklist, and all four are required.
//!
//! A guide has no scene, scenario, step, invariant, fault or marker. Those fields are not part
//! of the type, and unknown fields are errors, so a guide that carries one is refused
//! ([`SIMULATION_FIELDS`] lets `sdc` say why).
//!
//! Reading a guide has the same two layers as a lesson: the shape (`toml` and `serde`, with
//! the span of the offending value) and then [`Guide::validate`] for the rules across fields.

use core::fmt;
use std::collections::BTreeSet;

use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};

use crate::ident::{Date, LessonId, List, Slug, Text, checked_str};
use crate::lesson::Minutes;
use crate::limits::{MAX_LINKS, MAX_TITLE_LEN};
use crate::money::Money;
use crate::scenario::Value;
use crate::status::ReviewState;

/// The schema version written as `schema_version` in every `guide.toml`.
///
/// Guides arrive in schema 1.1, an additive minor version: 1.1 is 1.0 plus the guide type. P0-70
/// left `lesson.toml` at 1.0; P0-82 then gave lessons their own 1.1 additions (step card text,
/// [`crate::SCHEMA_VERSION`]), and a guide is still exactly 1.1.
pub const GUIDE_SCHEMA_VERSION: &str = "1.1";

/// Most figures in one worked example.
pub const MAX_FIGURES: usize = 16;

/// Top-level `lesson.toml` fields that describe a simulation. A guide has none of them.
pub const SIMULATION_FIELDS: &[&str] = &[
    "scene",
    "scenarios",
    "scenario",
    "invariants",
    "steps",
    "supported_faults",
    "faults",
    "marker",
    "seed",
    "model",
    "trace",
];

words! {
    /// A guide set. Adding a set is one more value here; existing ids keep their numbers.
    GuideSet {
        /// Napkin math and cost: NM1 to NM4.
        NapkinMath => "nm",
        /// Decision toolkit: TK1 to TK6.
        Toolkit => "tk",
    }
}

impl GuideSet {
    /// How many guides the set has. Guide numbers run from 1 to this.
    #[must_use]
    pub const fn size(self) -> u8 {
        match self {
            Self::NapkinMath => 4,
            Self::Toolkit => 6,
        }
    }

    /// The set's name.
    #[must_use]
    pub const fn title(self) -> &'static str {
        match self {
            Self::NapkinMath => "Napkin math and cost",
            Self::Toolkit => "Decision toolkit",
        }
    }
}

impl<'de> Deserialize<'de> for GuideSet {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let s = checked_str(d, "a guide set, \"nm\" or \"tk\"", |_| Ok(()))?;
        Self::parse(&s).ok_or_else(|| {
            D::Error::custom(format!(
                "`{s}` is not a guide set: use \"nm\" (napkin math) or \"tk\" (decision toolkit)"
            ))
        })
    }
}

/// A guide id in lower case: the set and the number, `nm1` to `nm4` or `tk1` to `tk6`. The
/// plan writes it in upper case (NM1); files and folders use lower case (ADR-003 rule 7).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct GuideId {
    set: GuideSet,
    number: u8,
}

impl GuideId {
    /// Reads a guide id; the error says what is wrong.
    ///
    /// # Errors
    ///
    /// A message naming the accepted ids.
    pub fn parse(s: &str) -> Result<Self, String> {
        let bad = || {
            format!(
                "`{s}` is not a guide id: use nm1 to nm4 (napkin math) or tk1 to tk6 (decision toolkit), in lower case"
            )
        };
        let set = GuideSet::ALL
            .iter()
            .copied()
            .find(|g| s.starts_with(g.as_str()))
            .ok_or_else(bad)?;
        let digits = s.strip_prefix(set.as_str()).unwrap_or_default();
        // One canonical digit string: no sign, no leading zero.
        let canonical = !digits.is_empty()
            && digits.len() <= 2
            && digits.bytes().all(|b| b.is_ascii_digit())
            && !digits.starts_with('0');
        let number = digits
            .parse::<u8>()
            .ok()
            .filter(|n| canonical && (1..=set.size()).contains(n))
            .ok_or_else(bad)?;
        Ok(Self { set, number })
    }

    /// The set the id belongs to.
    #[must_use]
    pub const fn set(self) -> GuideSet {
        self.set
    }

    /// The number inside the set, from 1.
    #[must_use]
    pub const fn number(self) -> u8 {
        self.number
    }

    /// The id as the plan writes it: `NM1`.
    #[must_use]
    pub fn display_id(self) -> String {
        self.to_string().to_ascii_uppercase()
    }
}

impl fmt::Display for GuideId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}{}", self.set.as_str(), self.number)
    }
}

impl Serialize for GuideId {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.collect_str(self)
    }
}

impl<'de> Deserialize<'de> for GuideId {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let s = checked_str(d, "a guide id string, such as \"nm1\"", |_| Ok(()))?;
        Self::parse(&s).map_err(D::Error::custom)
    }
}

/// `schema_version` of a guide: exactly [`GUIDE_SCHEMA_VERSION`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(transparent)]
pub struct GuideSchemaVersion(String);

impl GuideSchemaVersion {
    /// The version as text.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

fn check_guide_version(s: &str) -> Result<(), String> {
    if s == GUIDE_SCHEMA_VERSION {
        Ok(())
    } else {
        Err(format!(
            "`{s}` is not a supported guide schema version; this reader supports exactly \"{GUIDE_SCHEMA_VERSION}\""
        ))
    }
}

impl<'de> Deserialize<'de> for GuideSchemaVersion {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        checked_str(d, "a version string, such as \"1.1\"", check_guide_version).map(Self)
    }
}

words! {
    /// The four parts of a guide, in order.
    GuidePart {
        /// 1. Why the reader should care: the money or the decision at stake.
        Stakes => "stakes",
        /// 2. One example worked through, with its figures.
        WorkedExample => "worked-example",
        /// 3. The template the reader fills in for their own system.
        Template => "template",
        /// 4. The checklist the reader runs before they rely on the result.
        Checklist => "checklist",
    }
}

/// One guide, as written in `guides/<guide-id>-<slug>/guide.toml`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Guide {
    /// The schema version, `"1.1"`.
    pub schema_version: GuideSchemaVersion,
    /// The guide id, such as `nm1`.
    pub id: GuideId,
    /// The slug after the id in the folder name, such as `peak-traffic`.
    pub slug: Slug,
    /// The title shown to learners.
    pub title: Text<MAX_TITLE_LEN>,
    /// The guide set. It must be the set of `id`.
    pub set: GuideSet,
    /// The content review state. Guides pass the SME gate like lessons.
    pub status: ReviewState,
    /// The date the SME Verifier signed. Present exactly when `status` is `verified`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub verified_on: Option<Date>,
    /// Expected time to complete, in minutes.
    pub duration_minutes: Minutes,
    /// Lesson or guide ids to take first.
    #[serde(default)]
    pub prerequisites: List<LessonId, 0, MAX_LINKS>,
    /// Linked lessons: lesson ids.
    #[serde(default)]
    pub lessons: List<LessonId, 0, MAX_LINKS>,
    /// Linked knowledge notes: `kb/` note ids (the filename without `.md`).
    #[serde(default)]
    pub notes: List<Slug, 0, MAX_LINKS>,
    /// The four parts. All are required.
    pub parts: GuideParts,
}

impl Guide {
    /// The folder name the guide must live in: `<guide-id>-<slug>`.
    #[must_use]
    pub fn folder_name(&self) -> String {
        format!("{}-{}", self.id, self.slug)
    }
}

/// The `[parts]` table: exactly the four parts. The prose of each is the `## <part>` section
/// of `guide.<lang>.md`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "kebab-case")]
pub struct GuideParts {
    /// 1. Stakes.
    pub stakes: GuideStakes,
    /// 2. Worked example.
    pub worked_example: WorkedExample,
    /// 3. Template.
    pub template: GuideTemplate,
    /// 4. Checklist.
    pub checklist: GuideChecklist,
}

/// Part 1. The sentence itself is prose.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct GuideStakes {
    /// The money at stake, when the guide names an amount.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub amount: Option<Money>,
}

/// Part 2. The working is prose; every number the example states is also a typed figure, so a
/// later task can recompute it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WorkedExample {
    /// The example's inputs and results.
    #[serde(default)]
    pub figures: List<Figure, 0, MAX_FIGURES>,
}

/// One figure of a worked example: an input or a result. Money is minor units in a string, a
/// count is a quantity and a ratio is a rate; a bare number is refused.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Figure {
    /// The figure's id, unique in the guide.
    pub id: Slug,
    /// The value.
    pub value: Value,
    /// The hook for machine checking (P1-84): the id of the `napkin` formula that must
    /// reproduce this value from the guide's other figures. Nothing reads it yet.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub check: Option<Slug>,
}

/// Part 3. The template is prose; the table is present and empty.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct GuideTemplate {}

/// Part 4. The checklist is a list in the prose; the table is present and empty.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct GuideChecklist {}

/// A rule a guide broke.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[non_exhaustive]
pub enum GuideRule {
    /// `set` is not the set of `id`.
    SetMismatch,
    /// `verified_on` is missing for a `verified` guide, or present for another state. Also
    /// stated in the JSON Schema.
    VerifiedDate,
    /// Two figures share an id.
    DuplicateId,
    /// The guide lists itself as a prerequisite.
    SelfPrerequisite,
}

impl GuideRule {
    /// The stable code, in kebab case.
    #[must_use]
    pub const fn code(self) -> &'static str {
        match self {
            Self::SetMismatch => "set-mismatch",
            Self::VerifiedDate => "verified-date",
            Self::DuplicateId => "duplicate-id",
            Self::SelfPrerequisite => "self-prerequisite",
        }
    }

    /// Whether the emitted JSON Schema states this rule too.
    #[must_use]
    pub const fn in_json_schema(self) -> bool {
        matches!(self, Self::VerifiedDate)
    }
}

/// One broken guide rule, with the path of the offending value.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GuideViolation {
    /// Which rule.
    pub rule: GuideRule,
    /// Where: a path such as `parts.worked-example.figures[2].id`.
    pub path: String,
    /// What is wrong, in one line.
    pub message: String,
}

impl fmt::Display for GuideViolation {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {} [{}]", self.path, self.message, self.rule.code())
    }
}

impl Guide {
    /// Checks the rules across fields.
    ///
    /// # Errors
    ///
    /// Every violation, in a stable order.
    pub fn validate(&self) -> Result<(), Vec<GuideViolation>> {
        let mut out = Vec::new();
        let mut fail = |rule, path: String, message: String| {
            out.push(GuideViolation {
                rule,
                path,
                message,
            });
        };
        if self.set != self.id.set() {
            fail(
                GuideRule::SetMismatch,
                "set".to_owned(),
                format!(
                    "guide `{}` belongs to set `{}`, not `{}`",
                    self.id,
                    self.id.set(),
                    self.set
                ),
            );
        }
        match (self.status, &self.verified_on) {
            (ReviewState::Verified, None) => fail(
                GuideRule::VerifiedDate,
                "status".to_owned(),
                "a verified guide needs verified_on".to_owned(),
            ),
            (state, Some(_)) if state != ReviewState::Verified => fail(
                GuideRule::VerifiedDate,
                "verified_on".to_owned(),
                format!("verified_on is set, but status is `{state}`"),
            ),
            _ => {}
        }
        let own = self.id.to_string();
        for (n, p) in self.prerequisites.iter().enumerate() {
            if p.as_str() == own {
                fail(
                    GuideRule::SelfPrerequisite,
                    format!("prerequisites[{n}]"),
                    "a guide cannot be its own prerequisite".to_owned(),
                );
            }
        }
        let mut seen = BTreeSet::new();
        for (n, figure) in self.parts.worked_example.figures.iter().enumerate() {
            if !seen.insert(figure.id.as_str()) {
                fail(
                    GuideRule::DuplicateId,
                    format!("parts.worked-example.figures[{n}].id"),
                    format!("figure id `{}` is used twice", figure.id),
                );
            }
        }
        if out.is_empty() { Ok(()) } else { Err(out) }
    }
}

/// Why a `guide.toml` was rejected.
#[derive(Debug)]
pub enum GuideError {
    /// The text is not TOML, or does not fit the types. The `toml` error carries the byte span
    /// of the offending value.
    Shape(toml::de::Error),
    /// The shape is right, but one or more rules failed. Never empty.
    Rules(Vec<GuideViolation>),
}

impl fmt::Display for GuideError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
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

impl std::error::Error for GuideError {}

/// Reads a `guide.toml` and checks its rules.
///
/// # Errors
///
/// [`GuideError::Shape`] when the text does not fit the types, [`GuideError::Rules`] when a
/// rule fails.
pub fn parse_guide(src: &str) -> Result<Guide, GuideError> {
    let guide: Guide = toml::from_str(src).map_err(GuideError::Shape)?;
    guide.validate().map_err(GuideError::Rules)?;
    Ok(guide)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guide_ids() {
        for ok in ["nm1", "nm4", "tk1", "tk6"] {
            let id = GuideId::parse(ok).unwrap();
            assert_eq!(id.to_string(), ok);
            assert_eq!(id.display_id(), ok.to_ascii_uppercase());
        }
        assert_eq!(GuideId::parse("tk3").unwrap().set(), GuideSet::Toolkit);
        assert_eq!(GuideId::parse("tk3").unwrap().number(), 3);
        for bad in [
            "", "nm", "nm0", "nm5", "tk7", "NM1", "nm01", "nm1a", "b1", "nm-1", "tk10", "nm+1",
            "xx1",
        ] {
            assert!(GuideId::parse(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn sets_cover_the_plan() {
        let total: u8 = GuideSet::ALL.iter().map(|s| s.size()).sum();
        assert_eq!(total, 10);
        assert_eq!(GuidePart::ALL.len(), 4);
        assert_eq!(GuidePart::WorkedExample.as_str(), "worked-example");
    }
}
