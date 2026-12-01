//! Knowledge notes: the typed frontmatter of every note in the `kb/` vault (P0-34, ADR-003
//! rule 2, ADR-004).
//!
//! A note is a Markdown file whose filename is its stable id and whose YAML frontmatter holds
//! typed properties. [`parse_note`] reads the frontmatter with the closed reader in
//! [`crate::frontmatter`] and checks it against the vocabulary here:
//!
//! - seven note types ([`NoteKind`]), one folder each;
//! - a closed property list per type ([`Property`], [`Property::need`]); an unknown property,
//!   or a relation name the vocabulary does not define, is an error, so authors cannot invent
//!   edges;
//! - the relations in [`crate::Relation`] and the fit shape in [`crate::Fit`];
//! - id and filename rules ([`NoteId`]) and the review rules.
//!
//! Every text property is plain text. No consumer may read it as Markdown or HTML
//! (`docs/sdc-errors.md`, Parser): only a note's body is Markdown, and `sdc` parses that once.
//!
//! What needs more than one note is not checked here: that a link resolves, that its target has
//! an allowed type ([`crate::Relation::allows`]) and that symmetric relations are written on
//! both sides belong to `sdc graph` (P0-36).

use std::collections::BTreeMap;

use core::fmt;

use serde::Serialize;

use crate::fit::{FIT_SEPARATOR, Fit, FitLevel, OpsCost};
use crate::frontmatter::{self, Entry, Plain, Pos, Scalar, Value};
use crate::ident::{Date, Slug};
use crate::limits::MAX_LINKS;
use crate::relation::{EXCLUSIVE, Relation};
use crate::status::ReviewState;

/// Longest note title, in characters.
pub const MAX_NOTE_TITLE_LEN: usize = 80;
/// Longest `summary`, in characters.
pub const MAX_SUMMARY_LEN: usize = 240;
/// Longest `why` of a fit note, in characters.
pub const MAX_WHY_LEN: usize = 400;
/// Longest entry of `pros`, `cons`, `caveats` or `evidence`, in characters.
pub const MAX_POINT_LEN: usize = 240;
/// Most entries in `pros`, `cons`, `caveats` or `evidence`.
pub const MAX_POINTS: usize = 8;

words! {
    /// The type of a knowledge note, written in `type`.
    NoteKind {
        /// A system design a lesson studies, such as the transactional outbox.
        Design => "design",
        /// A product or platform a team runs: a database, a broker, a cache.
        Technology => "technology",
        /// A programming language used by the labs.
        Language => "language",
        /// A building block used inside designs, such as a conditional update.
        Pattern => "pattern",
        /// One way money is lost, created or stuck: an entry of the failure catalogue.
        FailureMode => "failure-mode",
        /// An operational or governance safeguard, such as maker-checker.
        Control => "control",
        /// How well one design fits one technology or language.
        Fit => "fit",
    }
}

impl NoteKind {
    /// The folder under `kb/` that holds notes of this type.
    #[must_use]
    pub const fn folder(self) -> &'static str {
        match self {
            Self::Design => "designs",
            Self::Technology => "technologies",
            Self::Language => "languages",
            Self::Pattern => "patterns",
            Self::FailureMode => "failure-modes",
            Self::Control => "controls",
            Self::Fit => "fits",
        }
    }
}

words! {
    /// What a technology is, written in `category` on `technology` notes. The list is the
    /// plan's Phase 2 taxonomy, with frameworks.
    Category {
        /// A database or ledger store.
        Database => "database",
        /// A message broker or event log.
        Broker => "broker",
        /// A cache.
        Cache => "cache",
        /// An API gateway or proxy.
        Gateway => "gateway",
        /// A runtime or orchestration platform.
        Runtime => "runtime",
        /// An application framework.
        Framework => "framework",
        /// A cloud platform or managed service family.
        Cloud => "cloud",
        /// A security product, such as a key manager.
        SecurityProduct => "security-product",
    }
}

words! {
    /// Who reviewed a note, written in `reviewed_by`: a persona of the plan, never a person.
    /// The set is closed so that no personal name can be written here (`kb/` holds no personal
    /// data, ADR-004 rule 7).
    Persona {
        /// Product and Team Lead.
        ProductAndTeamLead => "product-and-team-lead",
        /// Solution Architect.
        SolutionArchitect => "solution-architect",
        /// Principal Software Engineer.
        PrincipalSoftwareEngineer => "principal-software-engineer",
        /// Senior Front-End Developer.
        SeniorFrontEndDeveloper => "senior-front-end-developer",
        /// Motion and Visual Designer.
        MotionAndVisualDesigner => "motion-and-visual-designer",
        /// Fintech Domain SME and Content Author.
        FintechDomainSme => "fintech-domain-sme-and-content-author",
        /// Fintech SME Reviewer: the first half of the SME gate.
        FintechSmeReviewer => "fintech-sme-reviewer",
        /// SME Verifier: the second half of the SME gate.
        SmeVerifier => "sme-verifier",
        /// Payments Operations Reviewer.
        PaymentsOperationsReviewer => "payments-operations-reviewer",
        /// Product Engineer.
        ProductEngineer => "product-engineer",
        /// QA and QE Lead.
        QaAndQeLead => "qa-and-qe-lead",
        /// Platform Engineer.
        PlatformEngineer => "platform-engineer",
        /// Technical Writer.
        TechnicalWriter => "technical-writer",
        /// Knowledge Curator.
        KnowledgeCurator => "knowledge-curator",
        /// Accessibility Reviewer.
        AccessibilityReviewer => "accessibility-reviewer",
        /// Security and Compliance Reviewer.
        SecurityAndComplianceReviewer => "security-and-compliance-reviewer",
        /// Application Security Engineer.
        ApplicationSecurityEngineer => "application-security-engineer",
        /// Security Red-Team Reviewer.
        SecurityRedTeamReviewer => "security-red-team-reviewer",
        /// Maintainer agent.
        MaintainerAgent => "maintainer-agent",
        /// Program Supervisor.
        ProgramSupervisor => "program-supervisor",
        /// Lab Engineer.
        LabEngineer => "lab-engineer",
    }
}

words! {
    /// Every frontmatter property the vocabulary defines. Relations are properties too.
    Property {
        /// The note type.
        Type => "type",
        /// The review state ("Content status").
        Status => "status",
        /// The display name. The filename is the id and never changes; the title may.
        Title => "title",
        /// One or two sentences on what the note is.
        Summary => "summary",
        /// What kind of technology it is.
        Category => "category",
        /// What the design gives a team: the benefit side of the trade-off.
        Pros => "pros",
        /// What the design costs a team: the cost side of the trade-off.
        Cons => "cons",
        /// Relation: other ways to solve the same problem.
        Alternatives => "alternatives",
        /// Relation: what this note cannot work without.
        Requires => "requires",
        /// Relation: what this note is commonly combined with.
        ComposesWith => "composes_with",
        /// Relation: the failure modes this note prevents, contains or detects.
        Mitigates => "mitigates",
        /// Relation: the failure modes this note brings with it.
        ExposesTo => "exposes_to",
        /// The persona that reviewed the note.
        ReviewedBy => "reviewed_by",
        /// The date of that review.
        ReviewedOn => "reviewed_on",
        /// Fit: the design that is rated.
        Design => "design",
        /// Fit: the technology or language it is rated against.
        Target => "target",
        /// Fit: the level, 0 to 4.
        Level => "level",
        /// Fit: why the level is what it is.
        Why => "why",
        /// Fit: what to watch for.
        Caveats => "caveats",
        /// Fit: where the claim can be checked.
        Evidence => "evidence",
        /// Fit: the cost of operating it.
        OpsCost => "ops_cost",
    }
}

/// Whether a note type must, may or may not carry a property.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Need {
    /// The property must be present and not empty.
    Required,
    /// The property may be left out. An optional list may also be empty.
    Optional,
}

impl Property {
    /// The relation this property writes, if it is one.
    #[must_use]
    pub const fn relation(self) -> Option<Relation> {
        match self {
            Self::Alternatives => Some(Relation::Alternatives),
            Self::Requires => Some(Relation::Requires),
            Self::ComposesWith => Some(Relation::ComposesWith),
            Self::Mitigates => Some(Relation::Mitigates),
            Self::ExposesTo => Some(Relation::ExposesTo),
            _ => None,
        }
    }

    /// Whether notes of type `kind` must or may carry this property; `None` when they may not.
    /// This table is the single definition: the reader and the JSON Schema both use it.
    #[must_use]
    pub fn need(self, kind: NoteKind) -> Option<Need> {
        use NoteKind::{Design, Fit, Pattern, Technology};
        if let Some(r) = self.relation() {
            return r.sources().contains(&kind).then_some(Need::Optional);
        }
        match self {
            Self::Type | Self::Status => Some(Need::Required),
            Self::ReviewedBy | Self::ReviewedOn => Some(Need::Optional),
            Self::Title | Self::Summary => (kind != Fit).then_some(Need::Required),
            Self::Category => (kind == Technology).then_some(Need::Required),
            Self::Pros | Self::Cons => match kind {
                Design | Pattern => Some(Need::Required),
                NoteKind::Technology | NoteKind::Language | NoteKind::Control => {
                    Some(Need::Optional)
                }
                NoteKind::FailureMode | Fit => None,
            },
            Self::Design
            | Self::Target
            | Self::Level
            | Self::Why
            | Self::Caveats
            | Self::Evidence
            | Self::OpsCost => (kind == Fit).then_some(Need::Required),
            // Relations returned above.
            Self::Alternatives
            | Self::Requires
            | Self::ComposesWith
            | Self::Mitigates
            | Self::ExposesTo => None,
        }
    }
}

/// The stable code of a note rule.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum NoteRule {
    /// The frontmatter is outside the supported YAML subset.
    Syntax,
    /// `type` is missing or names no note type.
    UnknownType,
    /// A property, or relation name, the vocabulary does not define for this note type.
    UnknownProperty,
    /// A required property is missing or empty.
    MissingProperty,
    /// A property has the wrong form: not text, not a link, outside its range or word list.
    Value,
    /// The filename is not a valid id for this note type.
    Id,
    /// A relation or fit link points at something it may not: the wrong kind of note, the note
    /// itself, the same note twice, or a note another relation already names.
    RelationTarget,
    /// `reviewed_by` and `reviewed_on` do not match the review state.
    Review,
}

impl NoteRule {
    /// Every rule.
    pub const ALL: &'static [Self] = &[
        Self::Syntax,
        Self::UnknownType,
        Self::UnknownProperty,
        Self::MissingProperty,
        Self::Value,
        Self::Id,
        Self::RelationTarget,
        Self::Review,
    ];

    /// The stable code, as written in fixtures and messages.
    #[must_use]
    pub const fn code(self) -> &'static str {
        match self {
            Self::Syntax => "syntax",
            Self::UnknownType => "unknown-type",
            Self::UnknownProperty => "unknown-property",
            Self::MissingProperty => "missing-property",
            Self::Value => "value",
            Self::Id => "id",
            Self::RelationTarget => "relation-target",
            Self::Review => "review",
        }
    }
}

/// One problem in one note.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct NoteError {
    /// Where it is inside the frontmatter block; `None` when it is about the whole note (its
    /// filename, or a property that is missing).
    pub pos: Option<Pos>,
    /// Which rule failed.
    pub rule: NoteRule,
    /// What is wrong, in one line.
    pub message: String,
}

impl fmt::Display for NoteError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self.pos {
            Some(p) => write!(
                f,
                "{}:{}: {} ({})",
                p.line,
                p.column,
                self.message,
                self.rule.code()
            ),
            None => write!(f, "{} ({})", self.message, self.rule.code()),
        }
    }
}

/// The shape of a note id.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum IdShape {
    /// A slug: `transactional-outbox`.
    Slug,
    /// A failure-mode id: `mf-01`.
    FailureMode,
    /// A fit id: `<design>--<target>`.
    Fit,
}

/// A note's stable id: its filename without `.md`. Lower-case ASCII with hyphens (ADR-003
/// rule 7). Ids are never renumbered or reused.
///
/// - Most notes: a slug, such as `transactional-outbox`.
/// - Failure modes: `mf-` and the catalogue number in two or three digits, such as `mf-01` for
///   MF-01. No other note may use that form.
/// - Fits: `<design>--<target>`, such as `transactional-outbox--postgresql`.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize)]
#[serde(transparent)]
pub struct NoteId(String);

impl NoteId {
    /// The id as text.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// Whether this is a failure-mode id (`mf-01`).
    #[must_use]
    pub fn is_failure_mode(&self) -> bool {
        shape(&self.0) == Some(IdShape::FailureMode)
    }
}

impl fmt::Display for NoteId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

/// The digits of `mf-<digits>`, if `s` has that form with any number of digits.
fn mf_digits(s: &str) -> Option<&str> {
    s.strip_prefix("mf-")
        .filter(|d| !d.is_empty() && d.bytes().all(|b| b.is_ascii_digit()))
}

fn shape(s: &str) -> Option<IdShape> {
    if let Some(d) = mf_digits(s) {
        let ok = (2..=3).contains(&d.len()) && d.bytes().any(|b| b != b'0');
        return ok.then_some(IdShape::FailureMode);
    }
    if let Some((a, b)) = s.split_once(FIT_SEPARATOR) {
        let ok = [a, b]
            .iter()
            .all(|p| Slug::parse(p).is_ok() && mf_digits(p).is_none());
        return ok.then_some(IdShape::Fit);
    }
    Slug::parse(s).is_ok().then_some(IdShape::Slug)
}

/// The properties of every note type but `fit`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Knowledge {
    /// The display name. Plain text.
    pub title: String,
    /// One or two sentences on what the note is. Plain text.
    pub summary: String,
    /// What kind of technology it is; `technology` notes only.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub category: Option<Category>,
    /// What it gives a team. Plain text.
    pub pros: Vec<String>,
    /// What it costs a team. Plain text.
    pub cons: Vec<String>,
    /// The relations written on this note, each in file order. A relation that is not written,
    /// or is empty, has no entry.
    pub relations: BTreeMap<Relation, Vec<NoteId>>,
}

/// What a note holds beyond the properties every note has.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(untagged)]
pub enum Content {
    /// A design, technology, language, pattern, failure mode or control.
    Knowledge(Knowledge),
    /// A fit.
    Fit(Fit),
}

/// One knowledge note's frontmatter, checked.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Note {
    /// The stable id: the filename without `.md`.
    pub id: NoteId,
    /// The note type.
    #[serde(rename = "type")]
    pub kind: NoteKind,
    /// The review state.
    pub status: ReviewState,
    /// The persona that reviewed the note.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reviewed_by: Option<Persona>,
    /// The date of that review.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reviewed_on: Option<Date>,
    /// The type's own properties.
    #[serde(flatten)]
    pub content: Content,
}

impl Note {
    /// Every typed edge this note writes, as `(relation name, target)`, in a stable order.
    /// A fit note has none: `sdc graph` reads its `design` and `target` as one fit edge.
    #[must_use]
    pub fn edges(&self) -> Vec<(Relation, &NoteId)> {
        match &self.content {
            Content::Knowledge(k) => k
                .relations
                .iter()
                .flat_map(|(r, ids)| ids.iter().map(move |id| (*r, id)))
                .collect(),
            Content::Fit(_) => Vec::new(),
        }
    }
}

/// Collects errors while reading the entries of one note.
struct Reader<'a> {
    kind: NoteKind,
    entries: &'a [Entry],
    errors: Vec<NoteError>,
}

fn quote(names: &[&str]) -> String {
    names
        .iter()
        .map(|n| format!("`{n}`"))
        .collect::<Vec<_>>()
        .join(", ")
}

impl<'a> Reader<'a> {
    fn fail(&mut self, pos: Option<Pos>, rule: NoteRule, message: impl Into<String>) {
        self.errors.push(NoteError {
            pos,
            rule,
            message: message.into(),
        });
    }

    /// The entry for `prop`, or `None` (with an error when the property is required).
    fn entry(&mut self, prop: Property) -> Option<&'a Entry> {
        let found = self.entries.iter().find(|e| e.key == prop.as_str());
        let empty = found.is_none_or(|e| e.value == Value::Empty);
        if empty && prop.need(self.kind) == Some(Need::Required) {
            self.fail(
                found.map(|e| e.pos),
                NoteRule::MissingProperty,
                format!(
                    "a `{}` note needs the property `{}`",
                    self.kind.as_str(),
                    prop.as_str()
                ),
            );
        }
        found.filter(|_| !empty)
    }

    /// One scalar that YAML reads as a string.
    fn string(&mut self, prop: Property, s: &'a Scalar, what: &str) -> Option<&'a str> {
        if s.plain_kind() == Plain::Text {
            return Some(s.text.as_str());
        }
        self.fail(
            Some(s.pos),
            NoteRule::Value,
            format!(
                "`{}` must be {what}, but `{}` is read as a number, true/false or null: put it in quotes",
                prop.as_str(),
                s.text
            ),
        );
        None
    }

    fn scalar(&mut self, prop: Property) -> Option<&'a Scalar> {
        let e = self.entry(prop)?;
        if let Value::Scalar(s) = &e.value {
            return Some(s);
        }
        self.fail(
            Some(e.value_pos),
            NoteRule::Value,
            format!("`{}` takes one value, not a list", prop.as_str()),
        );
        None
    }

    fn list(&mut self, prop: Property, max: usize) -> &'a [Scalar] {
        let Some(e) = self.entry(prop) else {
            return &[];
        };
        let Value::List(items) = &e.value else {
            self.fail(
                Some(e.value_pos),
                NoteRule::Value,
                format!(
                    "`{}` is a list: write [\"...\", \"...\"] or one `- \"...\"` line per entry",
                    prop.as_str()
                ),
            );
            return &[];
        };
        if items.is_empty() && prop.need(self.kind) == Some(Need::Required) {
            self.fail(
                Some(e.value_pos),
                NoteRule::MissingProperty,
                format!(
                    "a `{}` note needs at least one entry in `{}`",
                    self.kind.as_str(),
                    prop.as_str()
                ),
            );
        }
        if items.len() > max {
            self.fail(
                Some(e.value_pos),
                NoteRule::Value,
                format!(
                    "`{}` has {} entries; the limit is {max}",
                    prop.as_str(),
                    items.len()
                ),
            );
            return &[];
        }
        items
    }

    /// Plain text of 1 to `max` characters on one line, with no control characters and no
    /// space at either end.
    fn check_text(&mut self, prop: Property, s: &'a Scalar, max: usize) -> Option<String> {
        let t = self.string(prop, s, "text")?;
        let n = t.chars().count();
        let why = if n == 0 {
            Some("is empty".to_owned())
        } else if n > max {
            Some(format!("has {n} characters; the limit is {max}"))
        } else if t.chars().any(char::is_control) {
            Some("has a control character".to_owned())
        } else if t.trim() != t {
            Some("starts or ends with a space".to_owned())
        } else {
            None
        };
        if let Some(why) = why {
            self.fail(
                Some(s.pos),
                NoteRule::Value,
                format!("`{}` {why}", prop.as_str()),
            );
            return None;
        }
        Some(t.to_owned())
    }

    fn text(&mut self, prop: Property, max: usize) -> Option<String> {
        let s = self.scalar(prop)?;
        self.check_text(prop, s, max)
    }

    fn texts(&mut self, prop: Property) -> Vec<String> {
        let items = self.list(prop, MAX_POINTS);
        items
            .iter()
            .filter_map(|s| self.check_text(prop, s, MAX_POINT_LEN))
            .collect()
    }

    /// One word from a closed list.
    fn word<T: Copy>(
        &mut self,
        prop: Property,
        all: &[T],
        name: fn(T) -> &'static str,
    ) -> Option<T> {
        let s = self.scalar(prop)?;
        let t = self.string(prop, s, "one of a fixed list of words")?;
        let found = all.iter().copied().find(|v| name(*v) == t);
        if found.is_none() {
            let names: Vec<&str> = all.iter().map(|v| name(*v)).collect();
            self.fail(
                Some(s.pos),
                NoteRule::Value,
                format!(
                    "`{t}` is not a value of `{}`: use one of {}",
                    prop.as_str(),
                    quote(&names)
                ),
            );
        }
        found
    }

    /// One `"[[note-id]]"` link.
    fn link(&mut self, prop: Property, s: &'a Scalar) -> Option<(NoteId, Pos)> {
        let t = self.string(prop, s, "a link")?;
        let id = t
            .strip_prefix("[[")
            .and_then(|r| r.strip_suffix("]]"))
            .filter(|id| shape(id).is_some());
        let Some(id) = id else {
            self.fail(
                Some(s.pos),
                NoteRule::Value,
                format!(
                    "`{t}` in `{}` is not a note link: write \"[[note-id]]\" in quotes, with the note's filename and nothing else (no alias, heading, folder or .md)",
                    prop.as_str()
                ),
            );
            return None;
        };
        Some((NoteId(id.to_owned()), s.pos))
    }

    fn links(&mut self, prop: Property) -> Vec<(NoteId, Pos)> {
        let items = self.list(prop, MAX_LINKS);
        items.iter().filter_map(|s| self.link(prop, s)).collect()
    }

    fn one_link(&mut self, prop: Property) -> Option<(NoteId, Pos)> {
        let s = self.scalar(prop)?;
        self.link(prop, s)
    }

    fn level(&mut self) -> Option<FitLevel> {
        let s = self.scalar(Property::Level)?;
        let level = (s.plain_kind() == Plain::Integer)
            .then(|| s.text.parse::<u64>().ok())
            .flatten()
            .and_then(FitLevel::from_number);
        if level.is_none() {
            self.fail(
                Some(s.pos),
                NoteRule::Value,
                format!(
                    "`level` must be a number from 0 to 4, without quotes (0 avoid, 1 fights you, 2 workable, 3 good, 4 native), found `{}`",
                    s.text
                ),
            );
        }
        level
    }

    fn date(&mut self, prop: Property) -> Option<Date> {
        let s = self.scalar(prop)?;
        match Date::parse(&s.text) {
            Ok(d) => Some(d),
            Err(why) => {
                self.fail(
                    Some(s.pos),
                    NoteRule::Value,
                    format!("`{}`: {why}", prop.as_str()),
                );
                None
            }
        }
    }
}

/// The note types and relations a link of `prop` may point at, for a message.
fn target_names(kind: NoteKind, relation: Relation) -> String {
    let names: Vec<&str> = relation.targets(kind).iter().map(|k| k.as_str()).collect();
    names.join(" or ")
}

fn check_id(r: &mut Reader<'_>, id: &str, fit: Option<(&NoteId, &NoteId)>) {
    let found = shape(id);
    let problem = match (r.kind, found) {
        (NoteKind::FailureMode, Some(IdShape::FailureMode)) => None,
        (NoteKind::FailureMode, _) => Some(
            "a failure-mode note is named after its catalogue entry: `mf-` and two or three digits, such as mf-01.md for MF-01".to_owned(),
        ),
        (NoteKind::Fit, Some(IdShape::Fit)) => fit.and_then(|(design, target)| {
            let want = format!("{design}{FIT_SEPARATOR}{target}");
            (want != id).then(|| {
                format!("a fit note is named <design>--<target>: this one should be `{want}.md`")
            })
        }),
        (NoteKind::Fit, _) => Some(
            "a fit note is named <design>--<target>, such as transactional-outbox--postgresql.md"
                .to_owned(),
        ),
        (_, Some(IdShape::Slug)) => None,
        (_, Some(IdShape::FailureMode)) => {
            Some("only failure-mode notes are named `mf-<number>`".to_owned())
        }
        (_, Some(IdShape::Fit)) => Some("only fit notes have `--` in their name".to_owned()),
        (_, None) => Some(
            "use lower-case letters, digits and single hyphens, starting with a letter, at most 64 characters"
                .to_owned(),
        ),
    };
    if let Some(p) = problem {
        r.fail(
            None,
            NoteRule::Id,
            format!("the filename `{id}` is not a valid id for this note: {p}"),
        );
    }
}

fn check_review(
    r: &mut Reader<'_>,
    status: Option<ReviewState>,
    by: Option<Persona>,
    on: Option<&Date>,
) {
    let has = |p: Property| r.entries.iter().any(|e| e.key == p.as_str());
    let (has_by, has_on) = (has(Property::ReviewedBy), has(Property::ReviewedOn));
    let pos = r
        .entries
        .iter()
        .find(|e| e.key == Property::Status.as_str())
        .map(|e| e.value_pos);
    if has_by != has_on {
        r.fail(
            pos,
            NoteRule::Review,
            "`reviewed_by` and `reviewed_on` go together: write both or neither",
        );
        return;
    }
    // A value that failed its own check was already reported.
    if has_by && (by.is_none() || on.is_none()) {
        return;
    }
    let Some(status) = status else {
        return;
    };
    let needs = matches!(status, ReviewState::SmeReviewed | ReviewState::Verified)
        || (r.kind == NoteKind::Fit && status != ReviewState::Draft);
    if needs && !has_by {
        let why = if r.kind == NoteKind::Fit {
            "a fit note in any state but `draft` names its reviewer (ADR-004 rule 3)"
        } else {
            "a note that passed the SME gate names its reviewer"
        };
        r.fail(
            pos,
            NoteRule::Review,
            format!("status `{status}` needs `reviewed_by` and `reviewed_on`: {why}"),
        );
    }
}

fn check_targets(r: &mut Reader<'_>, id: &str, relations: &[(Relation, Vec<(NoteId, Pos)>)]) {
    let kind = r.kind;
    for (relation, links) in relations {
        for (n, (target, pos)) in links.iter().enumerate() {
            let name = relation.as_str();
            let problem = if target.as_str() == id {
                Some("a note cannot link to itself".to_owned())
            } else if links.iter().take(n).any(|(t, _)| t == target) {
                Some(format!("`[[{target}]]` is listed twice in `{name}`"))
            } else if relation.targets_failure_modes() != target.is_failure_mode()
                || shape(target.as_str()) == Some(IdShape::Fit)
            {
                Some(format!(
                    "`{name}` on a `{}` note links to {} notes, and `[[{target}]]` is not one by its name{}",
                    kind.as_str(),
                    target_names(kind, *relation),
                    if relation.targets_failure_modes() {
                        " (failure modes are named mf-01, mf-02, ...)"
                    } else {
                        ""
                    }
                ))
            } else {
                None
            };
            if let Some(p) = problem {
                r.fail(Some(*pos), NoteRule::RelationTarget, p);
            }
        }
    }
    for (a, b) in EXCLUSIVE {
        let of = |x: &Relation| {
            relations
                .iter()
                .find(|(rel, _)| rel == x)
                .map_or(&[][..], |(_, links)| links.as_slice())
        };
        for (target, pos) in of(b) {
            if of(a).iter().any(|(t, _)| t == target) {
                r.fail(
                    Some(*pos),
                    NoteRule::RelationTarget,
                    format!(
                        "`[[{target}]]` is in both `{}` and `{}`: keep the one that is true",
                        a.as_str(),
                        b.as_str()
                    ),
                );
            }
        }
    }
}

fn fit_link_ok(r: &mut Reader<'_>, prop: Property, link: Option<&(NoteId, Pos)>) {
    if let Some((id, pos)) = link
        && shape(id.as_str()) != Some(IdShape::Slug)
    {
        let wants = if prop == Property::Design {
            "a design note"
        } else {
            "a technology or language note"
        };
        r.fail(
            Some(*pos),
            NoteRule::RelationTarget,
            format!(
                "`{}` links to {wants}, and `[[{id}]]` is not one by its name",
                prop.as_str()
            ),
        );
    }
}

fn read_fit(r: &mut Reader<'_>, id: &str) -> Option<Content> {
    let design = r.one_link(Property::Design);
    let target = r.one_link(Property::Target);
    fit_link_ok(r, Property::Design, design.as_ref());
    fit_link_ok(r, Property::Target, target.as_ref());
    // A link that is wrong by its own form was reported above; the filename is then checked
    // only for its shape, not against that link.
    let plain = |l: &Option<(NoteId, Pos)>| {
        l.as_ref()
            .is_none_or(|(id, _)| shape(id.as_str()) == Some(IdShape::Slug))
    };
    if plain(&design) && plain(&target) {
        check_id(
            r,
            id,
            design
                .as_ref()
                .zip(target.as_ref())
                .map(|(d, t)| (&d.0, &t.0)),
        );
    }
    let level = r.level();
    let why = r.text(Property::Why, MAX_WHY_LEN);
    let caveats = r.texts(Property::Caveats);
    let evidence = r.texts(Property::Evidence);
    let ops_cost = r.word(Property::OpsCost, OpsCost::ALL, OpsCost::as_str);
    Some(Content::Fit(Fit {
        design: design?.0,
        target: target?.0,
        level: level?,
        why: why?,
        caveats,
        evidence,
        ops_cost: ops_cost?,
    }))
}

fn read_knowledge(r: &mut Reader<'_>, id: &str) -> Option<Content> {
    let kind = r.kind;
    check_id(r, id, None);
    let title = r.text(Property::Title, MAX_NOTE_TITLE_LEN);
    let summary = r.text(Property::Summary, MAX_SUMMARY_LEN);
    let category = (kind == NoteKind::Technology)
        .then(|| r.word(Property::Category, Category::ALL, Category::as_str))
        .flatten();
    let (pros, cons) = if Property::Pros.need(kind).is_some() {
        (r.texts(Property::Pros), r.texts(Property::Cons))
    } else {
        (Vec::new(), Vec::new())
    };
    let mut relations = Vec::new();
    for &p in Property::ALL {
        if let Some(relation) = p.relation()
            && p.need(kind).is_some()
        {
            relations.push((relation, r.links(p)));
        }
    }
    check_targets(r, id, &relations);
    Some(Content::Knowledge(Knowledge {
        title: title?,
        summary: summary?,
        category,
        pros,
        cons,
        relations: relations
            .into_iter()
            .filter(|(_, links)| !links.is_empty())
            .map(|(rel, links)| (rel, links.into_iter().map(|(id, _)| id).collect()))
            .collect(),
    }))
}

/// Reads and checks one note's frontmatter. `id` is the filename without `.md`; `frontmatter`
/// is the text between the two `---` lines ([`frontmatter::split`]).
///
/// # Errors
///
/// Every problem found, in file order. A syntax error or an unknown `type` is reported alone,
/// because nothing else can be checked without them.
pub fn parse_note(id: &str, frontmatter: &str) -> Result<Note, Vec<NoteError>> {
    let entries = frontmatter::parse(frontmatter).map_err(|e| {
        vec![NoteError {
            pos: Some(e.pos),
            rule: NoteRule::Syntax,
            message: e.message,
        }]
    })?;
    let type_entry = entries.iter().find(|e| e.key == Property::Type.as_str());
    let kind = match type_entry.map(|e| &e.value) {
        Some(Value::Scalar(s)) if s.plain_kind() == Plain::Text => NoteKind::parse(&s.text),
        _ => None,
    };
    let Some(kind) = kind else {
        let names: Vec<&str> = NoteKind::ALL.iter().map(|k| k.as_str()).collect();
        return Err(vec![NoteError {
            pos: type_entry.map(|e| e.value_pos),
            rule: NoteRule::UnknownType,
            message: format!(
                "the note needs a `type` property with one of {}",
                quote(&names)
            ),
        }]);
    };
    let mut r = Reader {
        kind,
        entries: &entries,
        errors: Vec::new(),
    };
    for e in &entries {
        match Property::parse(&e.key) {
            Some(p) if p.need(kind).is_some() => {}
            Some(_) => r.fail(
                Some(e.pos),
                NoteRule::UnknownProperty,
                format!(
                    "`{}` is not a property of `{}` notes",
                    e.key,
                    kind.as_str()
                ),
            ),
            None => r.fail(
                Some(e.pos),
                NoteRule::UnknownProperty,
                format!(
                    "`{}` is not a property or relation in the vocabulary; the vocabulary is closed",
                    e.key
                ),
            ),
        }
    }
    let status = r.word(Property::Status, ReviewState::ALL, ReviewState::as_str);
    let has = |p: Property| entries.iter().any(|e| e.key == p.as_str());
    let reviewed_by = has(Property::ReviewedBy)
        .then(|| r.word(Property::ReviewedBy, Persona::ALL, Persona::as_str))
        .flatten();
    let reviewed_on = has(Property::ReviewedOn)
        .then(|| r.date(Property::ReviewedOn))
        .flatten();
    check_review(&mut r, status, reviewed_by, reviewed_on.as_ref());

    let content = if kind == NoteKind::Fit {
        read_fit(&mut r, id)
    } else {
        read_knowledge(&mut r, id)
    };
    let mut errors = r.errors;
    match (status, content) {
        (Some(status), Some(content)) if errors.is_empty() => Ok(Note {
            id: NoteId(id.to_owned()),
            kind,
            status,
            reviewed_by,
            reviewed_on,
            content,
        }),
        _ => {
            errors.sort();
            errors.dedup();
            Err(errors)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn id_shapes() {
        for (id, want) in [
            ("transactional-outbox", Some(IdShape::Slug)),
            ("mf-01", Some(IdShape::FailureMode)),
            ("mf-72", Some(IdShape::FailureMode)),
            ("mf-100", Some(IdShape::FailureMode)),
            ("mf-1", None),
            ("mf-00", None),
            ("mf-0001", None),
            ("mfa", Some(IdShape::Slug)),
            ("mf-x1", Some(IdShape::Slug)),
            ("a--b", Some(IdShape::Fit)),
            ("a--mf-01", None),
            ("a--b--c", None),
            ("A", None),
            ("", None),
        ] {
            assert_eq!(shape(id), want, "{id}");
        }
    }

    #[test]
    fn every_type_has_type_and_status_and_fit_has_no_relations() {
        for &k in NoteKind::ALL {
            assert_eq!(Property::Type.need(k), Some(Need::Required));
            assert_eq!(Property::Status.need(k), Some(Need::Required));
        }
        for &p in Property::ALL {
            if p.relation().is_some() {
                assert_eq!(p.need(NoteKind::Fit), None);
                assert_eq!(p.need(NoteKind::FailureMode), None);
            }
        }
    }
}
