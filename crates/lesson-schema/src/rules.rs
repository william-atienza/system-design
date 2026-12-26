//! Layer 2: rules across fields ([`Lesson::validate`]).

use core::fmt;
use std::collections::{BTreeMap, BTreeSet};

use crate::lesson::{Lesson, LessonKind};
use crate::limits::MAX_PREDICTS;
use crate::status::ReviewState;
use crate::step::{AppScreen, AppView, LensNote, PartName, Predict, Step};

/// A rule a lesson broke. Each has a stable code that `sdc` reports.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[non_exhaustive]
pub enum Rule {
    /// The kind requires a part that is missing. Also stated in the JSON Schema.
    MissingPart,
    /// Part 2 has the wrong form for the kind: `application` needs `link` only, the other kinds
    /// need `scenario` only. Also stated in the JSON Schema.
    NaiveForm,
    /// `verified_on` is missing for a `verified` lesson, or present for another state. Also
    /// stated in the JSON Schema.
    VerifiedDate,
    /// Two entries share an id where ids must be unique. For lists of plain ids (such as
    /// `supported_faults`) the JSON Schema states this too, as `uniqueItems`; for ids inside
    /// tables (actors, steps) only this rule does.
    DuplicateId,
    /// An id names something the lesson does not declare.
    UnknownReference,
    /// An edge starts and ends at the same actor.
    SelfEdge,
    /// A scenario uses a fault the lesson does not list in `supported_faults`.
    UnsupportedFault,
    /// A present part has no step.
    EmptyPart,
    /// A step comes before a step of an earlier part.
    StepOrder,
    /// A lesson uses a field of a later schema version: a 1.0 lesson `[[outcomes]]` (1.1), or a
    /// 1.0 or 1.1 lesson a step's `stage`, `predict`, `app` or `lens` or a run value's `money`
    /// (1.2). Also stated in the JSON Schema.
    SchemaVersion,
    /// An outcome names a step the lesson does not declare.
    OutcomeStep,
    /// Two outcomes share an id.
    DuplicateOutcome,
    /// More than three steps carry a predict question (schema 1.2).
    PredictCount,
    /// A predict question's reveal step is not a later playing step of the same scenario
    /// (schema 1.2).
    PredictReveal,
    /// A predict step sits between another question's predict step and its reveal step, or is
    /// that reveal step (schema 1.2; design PRD-25).
    PredictOverlap,
    /// Some playing steps have a stage and others do not (schema 1.2).
    StageCoverage,
    /// A lens note of kind `scope` or `audit` names no control, or one of kind `attacker` names
    /// one (schema 1.2).
    LensControl,
    /// An app view names more or fewer amounts than its screen shows, or marks an amount pending
    /// on a screen other than `statement` (schema 1.2).
    AppAmounts,
    /// A step has two lens notes of one kind, or its notes are not in the order attacker,
    /// scope, audit (schema 1.2; design LNS-4).
    LensOrder,
}

impl Rule {
    /// The stable code, in kebab case.
    #[must_use]
    pub fn code(self) -> &'static str {
        match self {
            Self::MissingPart => "missing-part",
            Self::NaiveForm => "naive-form",
            Self::VerifiedDate => "verified-date",
            Self::DuplicateId => "duplicate-id",
            Self::UnknownReference => "unknown-reference",
            Self::SelfEdge => "self-edge",
            Self::UnsupportedFault => "unsupported-fault",
            Self::EmptyPart => "empty-part",
            Self::StepOrder => "step-order",
            Self::SchemaVersion => "schema-version",
            Self::OutcomeStep => "outcome-step",
            Self::DuplicateOutcome => "duplicate-outcome",
            Self::PredictCount => "predict-count",
            Self::PredictReveal => "predict-reveal",
            Self::PredictOverlap => "predict-overlap",
            Self::StageCoverage => "stage-coverage",
            Self::LensControl => "lens-control",
            Self::AppAmounts => "app-amounts",
            Self::LensOrder => "lens-order",
        }
    }

    /// Whether the emitted JSON Schema states this rule too. The others need cross-references
    /// a schema cannot express.
    #[must_use]
    pub fn in_json_schema(self) -> bool {
        matches!(
            self,
            Self::MissingPart | Self::NaiveForm | Self::VerifiedDate | Self::SchemaVersion
        )
    }
}

impl fmt::Display for Rule {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.code())
    }
}

/// One rule failure.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Violation {
    /// The rule.
    pub rule: Rule,
    /// Where, as a dotted path with indices from 0: `scenarios[1].faults[0].target`.
    pub path: String,
    /// What is wrong and how to fix it, in one line.
    pub message: String,
}

impl fmt::Display for Violation {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {} [{}]", self.path, self.message, self.rule)
    }
}

#[derive(Default)]
struct Out(Vec<Violation>);

impl Out {
    fn push(&mut self, rule: Rule, path: impl Into<String>, message: impl Into<String>) {
        self.0.push(Violation {
            rule,
            path: path.into(),
            message: message.into(),
        });
    }

    /// Reports every id after its first use.
    fn unique<'a>(&mut self, what: &str, ids: impl IntoIterator<Item = (String, &'a str)>) {
        let mut seen = BTreeSet::new();
        for (path, id) in ids {
            if !seen.insert(id) {
                self.push(
                    Rule::DuplicateId,
                    path,
                    format!("{what} `{id}` is declared twice"),
                );
            }
        }
    }
}

impl Lesson {
    /// Checks the rules no type can state. Returns every violation, in file order by check.
    ///
    /// # Errors
    ///
    /// The violations, when there is at least one.
    pub fn validate(&self) -> Result<(), Vec<Violation>> {
        let mut out = Out::default();
        self.check_kind(&mut out);
        self.check_status(&mut out);
        self.check_ids(&mut out);
        self.check_scene(&mut out);
        self.check_scenarios(&mut out);
        self.check_parts(&mut out);
        self.check_steps(&mut out);
        self.check_step_text(&mut out);
        self.check_run_values(&mut out);
        self.check_companions(&mut out);
        self.check_inspect(&mut out);
        if out.0.is_empty() { Ok(()) } else { Err(out.0) }
    }

    fn check_kind(&self, out: &mut Out) {
        for &part in self.kind.required_parts() {
            if !self.parts.has(part) {
                out.push(
                    Rule::MissingPart,
                    format!("parts.{part}"),
                    format!(
                        "a `{}` lesson needs part {} `{part}`: add a [parts.{part}] table",
                        self.kind,
                        part.number()
                    ),
                );
            }
        }
        if let Some(naive) = &self.parts.naive {
            let ok = match self.kind {
                LessonKind::Application => naive.link.is_some() && naive.scenario.is_none(),
                LessonKind::Design | LessonKind::Concept => {
                    naive.scenario.is_some() && naive.link.is_none()
                }
            };
            if !ok {
                let want = if self.kind == LessonKind::Application {
                    "`link` to the lesson whose naive design it builds on, and no `scenario`"
                } else {
                    "a `scenario`, and no `link` (only application lessons link)"
                };
                out.push(
                    Rule::NaiveForm,
                    "parts.naive",
                    format!("part 2 of a `{}` lesson needs {want}", self.kind),
                );
            }
        }
    }

    fn check_status(&self, out: &mut Out) {
        let verified = self.status == ReviewState::Verified;
        if verified && self.verified_on.is_none() {
            out.push(
                Rule::VerifiedDate,
                "verified_on",
                "a `verified` lesson needs verified_on = \"YYYY-MM-DD\", the date the SME Verifier signed",
            );
        }
        if !verified && self.verified_on.is_some() {
            out.push(
                Rule::VerifiedDate,
                "verified_on",
                format!(
                    "verified_on is only for `verified` lessons; this one is `{}`",
                    self.status
                ),
            );
        }
    }

    fn check_ids(&self, out: &mut Out) {
        let s = &self.scene;
        // Actors and edges share one namespace: a fault target names either.
        out.unique(
            "actor or edge id",
            s.actors
                .iter()
                .enumerate()
                .map(|(n, a)| (format!("scene.actors[{n}].id"), a.id.as_str()))
                .chain(
                    s.edges
                        .iter()
                        .enumerate()
                        .map(|(n, e)| (format!("scene.edges[{n}].id"), e.id.as_str())),
                ),
        );
        for (n, a) in s.actors.iter().enumerate() {
            let tables = || a.columns.iter().flatten().enumerate();
            out.unique(
                "table",
                tables().map(|(t, x)| {
                    let path = format!("scene.actors[{n}].columns[{t}].table");
                    (path, x.table.as_str())
                }),
            );
            for (t, x) in tables() {
                out.unique(
                    "column",
                    x.fields.iter().enumerate().map(|(c, f)| {
                        let path = format!("scene.actors[{n}].columns[{t}].fields[{c}]");
                        (path, f.as_str())
                    }),
                );
            }
        }
        out.unique(
            "scenario id",
            self.scenarios
                .iter()
                .enumerate()
                .map(|(n, x)| (format!("scenarios[{n}].id"), x.id.as_str())),
        );
        out.unique(
            "invariant id",
            self.invariants
                .iter()
                .enumerate()
                .map(|(n, x)| (format!("invariants[{n}].id"), x.id.as_str())),
        );
        out.unique(
            "step id",
            self.steps
                .iter()
                .enumerate()
                .map(|(n, x)| (format!("steps[{n}].id"), x.id.as_str())),
        );
        out.unique(
            "prerequisite",
            self.prerequisites
                .iter()
                .enumerate()
                .map(|(n, x)| (format!("prerequisites[{n}]"), x.as_str())),
        );
        out.unique(
            "failure mode",
            self.mitigates
                .iter()
                .enumerate()
                .map(|(n, x)| (format!("mitigates[{n}]"), x.as_str())),
        );
        out.unique(
            "note",
            self.notes
                .iter()
                .enumerate()
                .map(|(n, x)| (format!("notes[{n}]"), x.as_str())),
        );
        out.unique(
            "supported fault",
            self.supported_faults
                .iter()
                .enumerate()
                .map(|(n, x)| (format!("supported_faults[{n}]"), x.as_str())),
        );
        for (n, p) in self.prerequisites.iter().enumerate() {
            if *p == self.id {
                out.push(
                    Rule::UnknownReference,
                    format!("prerequisites[{n}]"),
                    format!("lesson `{p}` cannot be its own prerequisite"),
                );
            }
        }
    }

    fn check_scene(&self, out: &mut Out) {
        let actors: BTreeSet<&str> = self.scene.actors.iter().map(|a| a.id.as_str()).collect();
        for (n, e) in self.scene.edges.iter().enumerate() {
            for (end, id) in [("from", &e.from), ("to", &e.to)] {
                if !actors.contains(id.as_str()) {
                    out.push(
                        Rule::UnknownReference,
                        format!("scene.edges[{n}].{end}"),
                        format!(
                            "edge `{}` names actor `{id}`, which scene.actors does not declare",
                            e.id
                        ),
                    );
                }
            }
            if e.from == e.to {
                out.push(
                    Rule::SelfEdge,
                    format!("scene.edges[{n}]"),
                    format!("edge `{}` starts and ends at `{}`", e.id, e.from),
                );
            }
        }
    }

    fn check_scenarios(&self, out: &mut Out) {
        let targets: BTreeSet<&str> = self
            .scene
            .actors
            .iter()
            .map(|a| a.id.as_str())
            .chain(self.scene.edges.iter().map(|e| e.id.as_str()))
            .collect();
        let supported: BTreeSet<_> = self.supported_faults.iter().copied().collect();
        for (n, sc) in self.scenarios.iter().enumerate() {
            out.unique(
                "fault id",
                sc.faults
                    .iter()
                    .enumerate()
                    .map(|(m, f)| (format!("scenarios[{n}].faults[{m}].id"), f.id.as_str())),
            );
            for (m, f) in sc.faults.iter().enumerate() {
                if !supported.contains(&f.kind) {
                    out.push(
                        Rule::UnsupportedFault,
                        format!("scenarios[{n}].faults[{m}].kind"),
                        format!(
                            "scenario `{}` uses fault `{}`: add it to supported_faults or remove it",
                            sc.id, f.kind
                        ),
                    );
                }
                if !targets.contains(f.target.as_str()) {
                    out.push(
                        Rule::UnknownReference,
                        format!("scenarios[{n}].faults[{m}].target"),
                        format!(
                            "fault `{}` targets `{}`, which is not an actor or edge of the scene",
                            f.id, f.target
                        ),
                    );
                }
            }
        }
    }

    fn check_parts(&self, out: &mut Out) {
        let scenarios: BTreeSet<&str> = self.scenarios.iter().map(|s| s.id.as_str()).collect();
        let mut refs: Vec<(String, &str)> = Vec::new();
        let p = &self.parts;
        if let Some(s) = p.naive.as_ref().and_then(|n| n.scenario.as_ref()) {
            refs.push(("parts.naive.scenario".into(), s.as_str()));
        }
        for (part, name) in [
            (PartName::Stakes, "stakes"),
            (PartName::Alternatives, "alternatives"),
            (PartName::TradeOffs, "trade-offs"),
            (PartName::WhenNot, "when-not"),
            (PartName::Compliance, "compliance"),
            (PartName::Decide, "decide"),
        ] {
            if let Some(s) = p.scenario(part) {
                refs.push((format!("parts.{name}.scenario"), s.as_str()));
            }
        }
        if let Some(b) = &p.break_it {
            refs.push(("parts.break.scenario".into(), b.scenario.as_str()));
        }
        if let Some(f) = &p.fix {
            refs.push(("parts.fix.scenario".into(), f.scenario.as_str()));
        }
        if let Some(a) = &p.alternatives {
            out.unique(
                "alternative id",
                a.designs
                    .iter()
                    .enumerate()
                    .map(|(n, d)| (format!("parts.alternatives.designs[{n}].id"), d.id.as_str())),
            );
            for (n, d) in a.designs.iter().enumerate() {
                refs.push((
                    format!("parts.alternatives.designs[{n}].scenario"),
                    d.scenario.as_str(),
                ));
            }
        }
        for (path, id) in refs {
            if !scenarios.contains(id) {
                out.push(
                    Rule::UnknownReference,
                    path,
                    format!("scenario `{id}` is not declared in [[scenarios]]"),
                );
            }
        }
        if let Some(link) = p.naive.as_ref().and_then(|n| n.link.as_ref())
            && *link == self.id
        {
            out.push(
                Rule::UnknownReference,
                "parts.naive.link",
                format!("lesson `{link}` cannot link to itself"),
            );
        }
        if let Some(c) = &p.compliance {
            out.unique(
                "control",
                c.controls
                    .iter()
                    .enumerate()
                    .map(|(n, x)| (format!("parts.compliance.controls[{n}]"), x.as_str())),
            );
        }
        if let Some(d) = &p.decide {
            out.unique(
                "question id",
                d.questions
                    .iter()
                    .enumerate()
                    .map(|(n, q)| (format!("parts.decide.questions[{n}].id"), q.id.as_str())),
            );
            for (n, q) in d.questions.iter().enumerate() {
                out.unique(
                    "option id",
                    q.options.iter().enumerate().map(|(m, o)| {
                        (
                            format!("parts.decide.questions[{n}].options[{m}]"),
                            o.as_str(),
                        )
                    }),
                );
                if !q.options.iter().any(|o| *o == q.answer) {
                    out.push(
                        Rule::UnknownReference,
                        format!("parts.decide.questions[{n}].answer"),
                        format!(
                            "answer `{}` is not one of the options of question `{}`",
                            q.answer, q.id
                        ),
                    );
                }
            }
        }
    }

    fn check_steps(&self, out: &mut Out) {
        let mut last: Option<PartName> = None;
        for (n, s) in self.steps.iter().enumerate() {
            if !self.parts.has(s.part) {
                out.push(
                    Rule::UnknownReference,
                    format!("steps[{n}].part"),
                    format!(
                        "step `{}` belongs to part `{}`, which has no [parts.{}] table",
                        s.id, s.part, s.part
                    ),
                );
            }
            if let Some(prev) = last
                && s.part < prev
            {
                out.push(
                        Rule::StepOrder,
                        format!("steps[{n}].part"),
                        format!(
                            "step `{}` (part {} `{}`) comes after a step of part {} `{prev}`: list steps in anatomy order",
                            s.id,
                            s.part.number(),
                            s.part,
                            prev.number()
                        ),
                    );
            }
            last = Some(last.map_or(s.part, |prev| prev.max(s.part)));
        }
        for part in PartName::ALL {
            if self.parts.has(part) && !self.steps.iter().any(|s| s.part == part) {
                out.push(
                    Rule::EmptyPart,
                    format!("parts.{part}"),
                    format!("part {} `{part}` has no step: add a [[steps]] entry with part = \"{part}\"", part.number()),
                );
            }
        }
    }

    /// Run values (#173): unique names and literals, and each names a declared scenario. That
    /// the literal is what the default golden carries needs the golden: `sdc check` proves it.
    fn check_run_values(&self, out: &mut Out) {
        out.unique(
            "run value",
            self.run_values
                .iter()
                .enumerate()
                .map(|(n, v)| (format!("run_values[{n}].name"), v.name.as_str())),
        );
        out.unique(
            "run value literal",
            self.run_values.iter().enumerate().filter_map(|(n, v)| {
                let literal = v.literal()?.as_str();
                Some((format!("run_values[{n}].literal"), literal))
            }),
        );
        let scenarios: BTreeSet<&str> = self.scenarios.iter().map(|s| s.id.as_str()).collect();
        for (n, v) in self.run_values.iter().enumerate() {
            if v.literal().is_none() && !self.schema_version.has_companions() {
                out.push(
                    Rule::SchemaVersion,
                    format!("run_values[{n}].money"),
                    format!(
                        "`money` on run value `{}` needs schema_version = \"1.2\"",
                        v.name
                    ),
                );
            }
            if !scenarios.contains(v.scenario.as_str()) {
                out.push(
                    Rule::UnknownReference,
                    format!("run_values[{n}].scenario"),
                    format!(
                        "run value `{}` names scenario `{}`, which [[scenarios]] does not declare",
                        v.name, v.scenario
                    ),
                );
            }
        }
    }

    /// Schema 1.1: outcomes are allowed only from 1.1, have unique ids, and each names a step.
    fn check_step_text(&self, out: &mut Out) {
        if !self.schema_version.has_step_text() && !self.outcomes.is_empty() {
            out.push(
                Rule::SchemaVersion,
                "outcomes",
                "[[outcomes]] needs schema_version = \"1.1\"",
            );
        }
        let mut seen = BTreeSet::new();
        for (n, o) in self.outcomes.iter().enumerate() {
            if !seen.insert(o.id.as_str()) {
                out.push(
                    Rule::DuplicateOutcome,
                    format!("outcomes[{n}].id"),
                    format!("outcome id `{}` is declared twice", o.id),
                );
            }
        }
        let steps: BTreeSet<&str> = self.steps.iter().map(|s| s.id.as_str()).collect();
        for (n, o) in self.outcomes.iter().enumerate() {
            if !steps.contains(o.step.as_str()) {
                out.push(
                    Rule::OutcomeStep,
                    format!("outcomes[{n}].step"),
                    format!(
                        "outcome `{}` names step `{}`, which [[steps]] does not declare",
                        o.id, o.step
                    ),
                );
            }
        }
    }

    /// Schema 1.2: the step companions. Each is allowed only from 1.2. A predict question has
    /// unique options, an answer among them, and a later step of the same scenario that shows the
    /// answer; at most three steps carry one. Stages cover every playing step or none. A lens
    /// note of kind scope or audit names a control, one id means one note, and a step holds at
    /// most one note of each kind, in the order attacker, scope, audit. App amounts name
    /// declared run values. Whether a control names a kb note is checked by `sdc check`, which
    /// reads `kb/controls/`.
    fn check_companions(&self, out: &mut Out) {
        let v12 = self.schema_version.has_companions();
        let later = "needs schema_version = \"1.2\"";
        let index: BTreeMap<&str, usize> = self
            .steps
            .iter()
            .enumerate()
            .map(|(n, s)| (s.id.as_str(), n))
            .rev()
            .collect();
        // Each run value, and whether it is money.
        let run_values: BTreeMap<&str, bool> = self
            .run_values
            .iter()
            .map(|v| (v.name.as_str(), v.literal().is_none()))
            .collect();
        let mut predicts = 0usize;
        let mut notes: BTreeMap<&str, (usize, &LensNote)> = BTreeMap::new();
        for (n, s) in self.steps.iter().enumerate() {
            if !v12 {
                for (field, used) in [
                    ("stage", s.stage.is_some()),
                    ("predict", s.predict.is_some()),
                    ("app", s.app.is_some()),
                    ("lens", !s.lens.is_empty()),
                ] {
                    if used {
                        out.push(
                            Rule::SchemaVersion,
                            format!("steps[{n}].{field}"),
                            format!("`{field}` on step `{}` {later}", s.id),
                        );
                    }
                }
            }
            if let Some(p) = &s.predict {
                predicts = predicts.saturating_add(1);
                if predicts > MAX_PREDICTS {
                    out.push(
                        Rule::PredictCount,
                        format!("steps[{n}].predict"),
                        format!(
                            "step `{}` is predict question {predicts}; a lesson has at most {MAX_PREDICTS}",
                            s.id
                        ),
                    );
                }
                self.check_predict(n, p, &index, out);
            }
            if let Some(app) = &s.app {
                Self::check_app(n, s, app, &run_values, out);
            }
            self.check_lens(n, s, &mut notes, out);
        }
        // A lesson before 1.2 has its one report per field above; coverage would repeat it.
        if v12 {
            self.check_predict_overlap(&index, out);
            self.check_stages(out);
        }
    }

    /// Schema 1.3: `inspect = true` is allowed only from 1.3. Whether the step has a message is
    /// checked by `sdc check`, which runs the scenario.
    fn check_inspect(&self, out: &mut Out) {
        if self.schema_version.has_inspect() {
            return;
        }
        for (n, s) in self.steps.iter().enumerate().filter(|(_, s)| s.inspect) {
            out.push(
                Rule::SchemaVersion,
                format!("steps[{n}].inspect"),
                format!(
                    "`inspect` on step `{}` needs schema_version = \"1.3\"",
                    s.id
                ),
            );
        }
    }

    /// One question is in view at a time (design PRD-25): no predict step sits after another
    /// question's predict step and up to its reveal step.
    fn check_predict_overlap(&self, index: &BTreeMap<&str, usize>, out: &mut Out) {
        // The question whose reveal step is the latest so far, with that step's place.
        let mut open: Option<(&Step, usize)> = None;
        for (n, s) in self.steps.iter().enumerate() {
            let Some(p) = &s.predict else { continue };
            if let Some((q, reveal)) = open
                && n <= reveal
            {
                out.push(
                    Rule::PredictOverlap,
                    format!("steps[{n}].predict"),
                    format!(
                        "step `{}` asks a question before the one on step `{}` is closed by its reveal step `{}`: one question is in view at a time",
                        s.id,
                        q.id,
                        self.steps.as_slice().get(reveal).map_or("", |r| r.id.as_str())
                    ),
                );
            }
            if let Some(&at) = index.get(p.reveal.as_str())
                && open.is_none_or(|(_, reveal)| at > reveal)
            {
                open = Some((s, at));
            }
        }
    }

    /// The app view of step `n`: as many amounts as its screen shows, each a declared run value,
    /// pending ones on a statement only, and money and an `as_of` on a balance.
    fn check_app(
        n: usize,
        s: &Step,
        app: &AppView,
        run_values: &BTreeMap<&str, bool>,
        out: &mut Out,
    ) {
        let (fewest, most) = app.screen.amounts();
        let count = app.amounts.len();
        if !(fewest..=most).contains(&count) {
            let want = if fewest == most && most > 0 {
                format!("exactly {most}")
            } else if fewest == 0 {
                format!("at most {most}")
            } else {
                format!("{fewest} to {most}")
            };
            out.push(
                Rule::AppAmounts,
                format!("steps[{n}].app.amounts"),
                format!(
                    "screen `{}` on step `{}` shows {want} amounts; this one names {count}",
                    app.screen, s.id
                ),
            );
        }
        if app.as_of.is_some() && app.screen != AppScreen::Balance {
            out.push(
                Rule::AppAmounts,
                format!("steps[{n}].app.as_of"),
                format!(
                    "step `{}` has as_of, but screen `{}` shows no age: only a `balance` screen does",
                    s.id, app.screen
                ),
            );
        }
        for (m, a) in app.amounts.iter().enumerate() {
            if a.pending && app.screen != AppScreen::Statement {
                out.push(
                    Rule::AppAmounts,
                    format!("steps[{n}].app.amounts[{m}]"),
                    format!(
                        "app amount `{}` on step `{}` is marked pending, but screen `{}` has no lines: only a `statement` line can be pending",
                        a.value, s.id, app.screen
                    ),
                );
            }
            let money = run_values.get(a.value.as_str());
            if app.screen == AppScreen::Balance && money == Some(&false) {
                out.push(
                    Rule::AppAmounts,
                    format!("steps[{n}].app.amounts[{m}]"),
                    format!(
                        "app amount `{}` on step `{}` is a literal: a balance is a run value with money",
                        a.value, s.id
                    ),
                );
            }
            if money.is_none() {
                out.push(
                    Rule::UnknownReference,
                    format!("steps[{n}].app.amounts[{m}]"),
                    format!(
                        "app amount `{}` on step `{}` is not a [[run_values]] name: an amount on the screen is always a run value",
                        a.value, s.id
                    ),
                );
            }
        }
    }

    /// The lens notes of step `n`. `notes` holds the first note of each id met so far.
    fn check_lens<'a>(
        &'a self,
        n: usize,
        s: &'a Step,
        notes: &mut BTreeMap<&'a str, (usize, &'a LensNote)>,
        out: &mut Out,
    ) {
        out.unique(
            "lens note",
            s.lens
                .iter()
                .enumerate()
                .map(|(m, l)| (format!("steps[{n}].lens[{m}].id"), l.id.as_str())),
        );
        for (m, pair) in s.lens.as_slice().windows(2).enumerate() {
            if let [prev, l] = pair
                && prev.kind >= l.kind
            {
                let m = m.saturating_add(1);
                let why = if prev.kind == l.kind {
                    format!("a second note of kind `{}`", l.kind)
                } else {
                    format!(
                        "{} note after {} note",
                        l.kind.with_article(),
                        prev.kind.with_article()
                    )
                };
                out.push(
                    Rule::LensOrder,
                    format!("steps[{n}].lens[{m}]"),
                    format!(
                        "lens note `{}` on step `{}` is {why}: a step has at most one note of each kind, in the order attacker, scope, audit",
                        l.id, s.id
                    ),
                );
            }
        }
        for (m, l) in s.lens.iter().enumerate() {
            match (l.kind.needs_control(), &l.control) {
                (true, None) => out.push(
                    Rule::LensControl,
                    format!("steps[{n}].lens[{m}]"),
                    format!(
                        "lens note `{}` is of kind `{}`: name its kb control note, such as control = \"maker-checker\"",
                        l.id, l.kind
                    ),
                ),
                (false, Some(_)) => out.push(
                    Rule::LensControl,
                    format!("steps[{n}].lens[{m}].control"),
                    format!(
                        "lens note `{}` is of kind `{}`, which names no control: only scope and audit notes do",
                        l.id, l.kind
                    ),
                ),
                _ => {}
            }
            match notes.get(l.id.as_str()) {
                Some((first, prev)) if prev.kind != l.kind || prev.control != l.control => {
                    out.push(
                        Rule::DuplicateId,
                        format!("steps[{n}].lens[{m}].id"),
                        format!(
                            "lens note `{}` differs from the note of that id on step `{}`: one id is one note, with one kind and control",
                            l.id,
                            self.steps.as_slice().get(*first).map_or("", |x| x.id.as_str())
                        ),
                    );
                }
                Some(_) => {}
                None => {
                    notes.insert(l.id.as_str(), (n, l));
                }
            }
        }
    }

    /// One predict question, on step `n`: its options, answer and reveal step.
    fn check_predict(&self, n: usize, p: &Predict, index: &BTreeMap<&str, usize>, out: &mut Out) {
        let Some(step) = self.steps.as_slice().get(n) else {
            return;
        };
        out.unique(
            "predict option",
            p.options
                .iter()
                .enumerate()
                .map(|(m, o)| (format!("steps[{n}].predict.options[{m}]"), o.as_str())),
        );
        if !p.options.iter().any(|o| *o == p.answer) {
            out.push(
                Rule::UnknownReference,
                format!("steps[{n}].predict.answer"),
                format!(
                    "answer `{}` is not one of the options of the predict question on step `{}`",
                    p.answer, step.id
                ),
            );
        }
        let path = format!("steps[{n}].predict.reveal");
        let Some(&at) = index.get(p.reveal.as_str()) else {
            out.push(
                Rule::UnknownReference,
                path,
                format!(
                    "reveal step `{}` of the predict question on step `{}` is not declared in [[steps]]",
                    p.reveal, step.id
                ),
            );
            return;
        };
        let here = self.played_scenario(step.part);
        let there = self
            .steps
            .as_slice()
            .get(at)
            .and_then(|r| self.played_scenario(r.part));
        if at <= n {
            out.push(
                Rule::PredictReveal,
                path,
                format!(
                    "reveal step `{}` comes before or at step `{}`: the answer is shown by a later step",
                    p.reveal, step.id
                ),
            );
        } else if !self.playing_steps().get(at).copied().unwrap_or(false) {
            out.push(
                Rule::PredictReveal,
                path,
                format!(
                    "reveal step `{}` plays nothing new: an earlier step already shows its marker in its scenario, so it cannot show the answer",
                    p.reveal
                ),
            );
        } else if here != there {
            out.push(
                Rule::PredictReveal,
                path,
                format!(
                    "reveal step `{}` plays scenario `{}`, but step `{}` plays `{}`: the answer is shown in the same scenario",
                    p.reveal,
                    there.map_or("", |s| s.as_str()),
                    step.id,
                    here.map_or("", |s| s.as_str())
                ),
            );
        }
    }

    /// Stages cover every playing step or none ([`Lesson::playing_steps`]).
    fn check_stages(&self, out: &mut Out) {
        let playing = self.playing_steps();
        let staged = || {
            self.steps
                .iter()
                .zip(&playing)
                .filter(|(_, p)| **p)
                .map(|(s, _)| s)
        };
        let Some(first) = staged().find(|s| s.stage.is_some()) else {
            return;
        };
        for (n, (s, p)) in self.steps.iter().zip(&playing).enumerate() {
            if *p && s.stage.is_none() {
                out.push(
                    Rule::StageCoverage,
                    format!("steps[{n}].id"),
                    format!(
                        "playing step `{}` has no stage, but step `{}` has one: give every playing step a stage, or none",
                        s.id, first.id
                    ),
                );
            }
        }
    }
}
