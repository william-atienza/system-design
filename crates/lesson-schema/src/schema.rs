//! JSON Schema (draft 2020-12) for `lesson.toml`, read as JSON.
//!
//! The schema states the shape and the kind rules ([`crate::Rule::in_json_schema`]). It is
//! written beside the types, from the same limit constants and enum lists, and
//! `tools/lesson-schema/check-fixtures.mjs` proves the two agree on every fixture in
//! `crates/lesson-schema/tests/`. Rules that need cross-references (unique ids, declared
//! targets, supported faults) live only in [`crate::Lesson::validate`].
//!
//! Nothing here is committed as a generated file: `emit-schema` writes it at build time and
//! `tools/lesson-schema/gen-types.mjs` turns it into TypeScript.

use serde::Serialize;
use serde_json::{Value, json};

use crate::cloud::{
    ClaimKind, Cloud, MAX_BEHAVIOUR_LEN, MAX_BOXES, MAX_CLAIM_LEN, MAX_CLOUD_NOTES,
    MAX_OFFICIAL_LEN, MAX_OPTION_GROUPS, MAX_SERVICE_LABEL_LEN, MAX_SETTING_LEN, MAX_SOURCE_LEN,
    OPTIONS_PER_GROUP,
};
use crate::fit::{FitLevel, OpsCost};
use crate::guide::{GUIDE_SCHEMA_VERSION, GuidePart, GuideSet, MAX_FIGURES};
use crate::lesson::{Difficulty, LessonKind};
use crate::limits::{
    GRID_HEIGHT, GRID_STEP, GRID_WIDTH, MAX_ACTOR_NAME_LEN, MAX_ALTERNATIVES, MAX_APP_AMOUNTS,
    MAX_COLUMN_LEN, MAX_DESIGN_NAME_LEN, MAX_DURATION_MINUTES, MAX_EDGES, MAX_FAULT_PARAMS,
    MAX_FAULTS, MAX_FIELD_NOTE_LEN, MAX_FIELD_NOTES, MAX_INVARIANT_LABEL_LEN, MAX_INVARIANTS,
    MAX_LENS_NOTE_LEN, MAX_LENS_NOTES, MAX_LESSON_ID_LEN, MAX_LINKS, MAX_MINOR_DIGITS, MAX_NODES,
    MAX_OPTIONS, MAX_OUTCOME_LEN, MAX_OUTCOMES, MAX_PARAMS, MAX_PREDICT_OPTION_LEN,
    MAX_PREDICT_QUESTION_LEN, MAX_PREDICT_REASON_LEN, MAX_PREDICTS, MAX_QUESTIONS,
    MAX_RATE_FRACTION_DIGITS, MAX_RUN_LITERAL_LEN, MAX_RUN_VALUES, MAX_SCENARIOS, MAX_SLUG_LEN,
    MAX_STEP_TITLE_LEN, MAX_STEPS, MAX_TEXT_LEN, MAX_TITLE_LEN, MIN_ALTERNATIVES,
    MIN_DURATION_MINUTES, MIN_INVARIANTS, MIN_OPTIONS, MIN_QUESTIONS, MIN_RUN_LITERAL_LEN,
    STORE_COLUMNS, STORE_TABLES,
};
use crate::note::{
    Category, MAX_NOTE_TITLE_LEN, MAX_POINT_LEN, MAX_POINTS, MAX_SUMMARY_LEN, MAX_WHY_LEN, Need,
    NoteKind, Persona, Property,
};
use crate::relation::Relation;
use crate::scenario::FaultKind;
use crate::scene::{EdgeStyle, Icon, Zone};
use crate::status::ReviewState;
use crate::step::{AppScreen, CardType, LensKind, PartName, Stage};

/// The `$id` of the emitted schema.
pub const SCHEMA_ID: &str =
    "https://github.com/william-atienza/system-design/crates/lesson-schema/lesson-v1.schema.json";

/// The identifiers serde writes for `items`, in order.
fn names<T: Serialize>(items: &[T]) -> Value {
    Value::Array(
        items
            .iter()
            .filter_map(|i| serde_json::to_value(i).ok())
            .collect(),
    )
}

/// A regular expression for the canonical decimal integers from 0 to `max` (no leading
/// zeros), so a schema can bound a big integer written as a string exactly. `max` is a
/// canonical decimal integer. For `u64::MAX` it accepts 18446744073709551615 and rejects
/// 18446744073709551616.
fn uint_at_most(max: &str) -> String {
    let digits: Vec<u32> = max.chars().filter_map(|c| c.to_digit(10)).collect();
    let n = digits.len();
    // Shorter numbers: 0, then 1 to n-1 digits without a leading zero.
    let mut alts = vec!["0".to_owned()];
    if n > 1 {
        alts.push(format!("[1-9][0-9]{{0,{}}}", n.saturating_sub(2)));
    }
    // Numbers of exactly n digits: the same prefix as `max`, then a smaller digit, then any.
    for (i, &d) in digits.iter().enumerate() {
        let low = u32::from(i == 0);
        if d > low {
            let prefix: String = max.get(..i).unwrap_or_default().to_owned();
            let rest = n.saturating_sub(i).saturating_sub(1);
            let tail = if rest == 0 {
                String::new()
            } else {
                format!("[0-9]{{{rest}}}")
            };
            alts.push(format!("{prefix}[{low}-{}]{tail}", d.saturating_sub(1)));
        }
    }
    alts.push(max.to_owned());
    format!("^({})$", alts.join("|"))
}

fn r(def: &str) -> Value {
    json!({ "$ref": format!("#/$defs/{def}") })
}

fn text(max: usize) -> Value {
    json!({ "type": "string", "minLength": 1, "maxLength": max })
}

fn list(items: Value, min: usize, max: usize, unique: bool) -> Value {
    let mut v = json!({ "type": "array", "maxItems": max });
    if let Some(o) = v.as_object_mut() {
        o.insert("items".into(), items);
        if min > 0 {
            o.insert("minItems".into(), json!(min));
        }
        if unique {
            o.insert("uniqueItems".into(), json!(true));
        }
    }
    v
}

fn object(description: &str, properties: Value, required: &[&str]) -> Value {
    let mut v = json!({
        "type": "object",
        "description": description,
        "additionalProperties": false,
    });
    if let Some(o) = v.as_object_mut() {
        o.insert("properties".into(), properties);
        if !required.is_empty() {
            o.insert("required".into(), json!(required));
        }
    }
    v
}

fn params(max: usize) -> Value {
    json!({
        "type": "object",
        "description": "Parameters: slug to value.",
        "propertyNames": r("slug"),
        "additionalProperties": r("value"),
        "maxProperties": max,
    })
}

/// The `if`/`then` for one lesson kind: its required parts, and the form of part 2.
fn kind_rule(kind: LessonKind, naive_needs: &str, naive_forbids: &str) -> Value {
    let required: Vec<&str> = kind.required_parts().iter().map(|p| p.as_str()).collect();
    // Each required name is also listed under `properties` (as `true`, which allows anything),
    // so validators in strict mode know it is a declared property.
    let mut parts: serde_json::Map<String, Value> = required
        .iter()
        .map(|p| ((*p).to_owned(), Value::Bool(true)))
        .collect();
    parts.insert(
        PartName::Naive.as_str().into(),
        json!({
            "type": "object",
            "properties": { naive_needs: true },
            "required": [naive_needs],
            "not": {
                "type": "object",
                "properties": { naive_forbids: true },
                "required": [naive_forbids],
            },
        }),
    );
    json!({
        "if": { "type": "object", "properties": { "kind": { "const": kind.as_str() } } },
        "then": {
            "type": "object",
            "properties": {
                "parts": {
                    "type": "object",
                    "properties": parts,
                    "required": required,
                },
            },
        },
    })
}

/// The JSON Schema for one `lesson.toml`.
#[must_use]
#[expect(
    clippy::too_many_lines,
    reason = "one literal per definition reads best as a list"
)]
pub fn json_schema() -> Value {
    let minor = format!(
        "^(0|-?[1-9][0-9]{{0,{}}})$",
        MAX_MINOR_DIGITS.saturating_sub(1)
    );
    let rate = format!("^-?(0|[1-9][0-9]*)(\\.[0-9]{{1,{MAX_RATE_FRACTION_DIGITS}}})?$");
    let coord = |max: u16| json!({ "type": "integer", "minimum": 0, "maximum": max, "multipleOf": GRID_STEP });
    let fields = json!({
        "schema_version": r("schemaVersion"),
        "id": r("lessonId"),
        "slug": r("slug"),
        "title": text(MAX_TITLE_LEN),
        "kind": r("lessonKind"),
        "status": r("reviewState"),
        "verified_on": r("date"),
        "duration_minutes": {
            "type": "integer",
            "minimum": MIN_DURATION_MINUTES,
            "maximum": MAX_DURATION_MINUTES,
        },
        "difficulty": r("difficulty"),
        "prerequisites": list(r("lessonId"), 0, MAX_LINKS, true),
        "mitigates": list(r("slug"), 0, MAX_LINKS, true),
        "notes": list(r("slug"), 0, MAX_LINKS, true),
        "supported_faults": list(r("faultKind"), 0, FaultKind::ALL.len(), true),
        "scene": r("scene"),
        "scenarios": list(r("scenario"), 1, MAX_SCENARIOS, false),
        "invariants": list(r("invariant"), MIN_INVARIANTS, MAX_INVARIANTS, false),
        "parts": r("parts"),
        "steps": list(r("step"), 1, MAX_STEPS, false),
        "outcomes": list(r("outcome"), 0, MAX_OUTCOMES, false),
        "run_values": list(r("runValue"), 0, MAX_RUN_VALUES, false),
    });
    let required = [
        "schema_version",
        "id",
        "slug",
        "title",
        "kind",
        "status",
        "duration_minutes",
        "difficulty",
        "scene",
        "scenarios",
        "invariants",
        "parts",
        "steps",
    ];
    let rules = json!([
        kind_rule(LessonKind::Design, "scenario", "link"),
        kind_rule(LessonKind::Concept, "scenario", "link"),
        kind_rule(LessonKind::Application, "link", "scenario"),
        {
            "if": {
                "type": "object",
                "properties": { "status": { "const": ReviewState::Verified.as_str() } },
            },
            "then": {
                "type": "object",
                "properties": { "verified_on": true },
                "required": ["verified_on"],
            },
            "else": {
                "not": {
                    "type": "object",
                    "properties": { "verified_on": true },
                    "required": ["verified_on"],
                },
            },
        },
        outcomes_rule(),
        version_rule(),
        inspect_rule(),
    ]);
    let with_rules = |mut v: Value| {
        if let Some(o) = v.as_object_mut() {
            o.insert("allOf".into(), rules.clone());
        }
        v
    };
    let lesson = with_rules(object(
        "One lesson: lessons/<id>-<slug>/lesson.toml.",
        fields.clone(),
        &required,
    ));
    // The compiled lesson: the same fields, the default trace of each scenario, the step prose
    // of every language, and (schema 1.1) the step titles and outcome texts of every language.
    let mut emitted = fields;
    let by_language = |what: &str, max: usize, entries: usize| {
        json!({
            "type": "object",
            "description": format!("{what} by language code, such as en: id to plain text, never Markdown or HTML. Schema 1.1 only."),
            "propertyNames": { "type": "string", "pattern": "^[a-z]{2}$" },
            "additionalProperties": {
                "type": "object",
                "propertyNames": r("slug"),
                "additionalProperties": text(max),
                "maxProperties": entries,
            },
            "maxProperties": 32,
        })
    };
    if let Some(o) = emitted.as_object_mut() {
        o.insert(
            "traces".into(),
            json!({
                "type": "object",
                "description": "The default trace of each scenario: scenario id to a path relative to the build output folder, traces/<lesson-id>/<scenario-id>.json.",
                "propertyNames": r("slug"),
                "additionalProperties": { "type": "string", "pattern": "^traces/[a-z0-9-]+/[a-z0-9-]+\\.json$" },
                "maxProperties": MAX_SCENARIOS,
            }),
        );
        o.insert("prose".into(), r("lessonProseByLanguage"));
        o.insert("steps".into(), list(r("stepJson"), 1, MAX_STEPS, false));
        o.insert("default_scenario".into(), r("slug"));
        // ADR-017: only a cloud file (`lessons/<id>/<cloud>.json`) has a job or `cloud`.
        o.insert("scene".into(), r("sceneJson"));
        o.insert("cloud".into(), r("cloudView"));
        let titles = by_language("Step card titles", MAX_STEP_TITLE_LEN, MAX_STEPS);
        let texts = by_language("Outcome texts", MAX_OUTCOME_LEN, MAX_OUTCOMES);
        o.insert("titles".into(), titles);
        o.insert("outcome_texts".into(), texts);
        o.insert(
            "predict_texts".into(),
            json!({
                "type": "object",
                "description": "Predict question texts by language code, such as en: the id of the step that asks it to its question, option and reason texts, plain text, never Markdown or HTML. Schema 1.2 only.",
                "propertyNames": { "type": "string", "pattern": "^[a-z]{2}$" },
                "additionalProperties": {
                    "type": "object",
                    "propertyNames": r("slug"),
                    "additionalProperties": r("predictText"),
                    "maxProperties": MAX_PREDICTS,
                },
                "maxProperties": 32,
            }),
        );
        let lens = by_language(
            "Lens note texts",
            MAX_LENS_NOTE_LEN,
            MAX_STEPS.saturating_mul(MAX_LENS_NOTES),
        );
        o.insert(
            "lens_texts".into(),
            replace_tail(lens, "Schema 1.1 only.", "Schema 1.2 and later."),
        );
        let names = by_language("Design names", MAX_DESIGN_NAME_LEN, MAX_SCENARIOS);
        o.insert(
            "design_names".into(),
            replace_tail(
                names,
                "id to plain text, never Markdown or HTML. Schema 1.1 only.",
                "scenario id to the name of its design, plain text, never Markdown or HTML. Optional, in any schema version. Absent when no steps file names a design.",
            ),
        );
        o.insert(
            "field_notes".into(),
            json!({
                "type": "object",
                "description": "Field notes by language code, such as en: the name of a field of message content, as the trace spells it, to one or two sentences of plain text, never Markdown or HTML. The note applies to the field in each part of each message. Schema 1.4 and later. Absent when no steps file has a note.",
                "propertyNames": { "type": "string", "pattern": "^[a-z]{2}$" },
                "additionalProperties": {
                    "type": "object",
                    "propertyNames": {
                        "type": "string",
                        "pattern": "^[A-Za-z][A-Za-z0-9_-]*(\\.[A-Za-z0-9_-]+)*$",
                        "maxLength": 64,
                    },
                    "additionalProperties": text(MAX_FIELD_NOTE_LEN),
                    "maxProperties": MAX_FIELD_NOTES,
                },
                "maxProperties": 32,
            }),
        );
    }
    let mut emitted_required = required.to_vec();
    emitted_required.extend(["traces", "prose", "default_scenario"]);
    let mut lesson_json = with_rules(object(
        "What sdc build emits for one lesson: lessons/<id>/lesson.json. The lesson.toml fields, with the scenario each step plays added to the step (steps[].scenario: its part's own scenario, else default_scenario); default_scenario, the fix part's scenario, else the break part's, else the first scenario by id, which the lesson page loads as its default trace; the default trace of each scenario; the step prose of every language as typed nodes; for a 1.1 or later lesson, the step titles and outcome texts of every language; for a 1.2 or later lesson, the predict and lens texts of every language; and, for a 1.4 lesson, its field notes.",
        emitted,
        &emitted_required,
    ));
    if let Some(Value::Array(all)) = lesson_json.get_mut("allOf") {
        all.push(json!({
            "if": {
                "type": "object",
                "properties": { "schema_version": { "const": "1.0" } },
                "required": ["schema_version"],
            },
            "then": {
                "type": "object",
                "properties": { "titles": false, "outcome_texts": false },
            },
            "else": {
                "type": "object",
                "properties": { "titles": true, "outcome_texts": true },
                "required": ["titles", "outcome_texts"],
            },
        }));
        all.push(json!({
            "if": before_1_2(),
            "then": {
                "type": "object",
                "properties": { "predict_texts": false, "lens_texts": false },
            },
            "else": {
                "type": "object",
                "properties": { "predict_texts": true, "lens_texts": true },
                "required": ["predict_texts", "lens_texts"],
            },
        }));
        all.push(json!({
            "if": {
                "type": "object",
                "properties": { "schema_version": { "enum": ["1.0", "1.1", "1.2", "1.3"] } },
                "required": ["schema_version"],
            },
            "then": { "type": "object", "properties": { "field_notes": false } },
        }));
    }
    let parts = {
        let mut props = serde_json::Map::new();
        for p in PartName::ALL {
            let def = match p {
                PartName::Stakes => "stakes",
                PartName::Naive => "naive",
                PartName::Break | PartName::Fix => "scenarioPart",
                PartName::Alternatives => "alternatives",
                PartName::TradeOffs | PartName::WhenNot => "partMarker",
                PartName::Compliance => "compliance",
                PartName::Decide => "decide",
            };
            props.insert(p.as_str().into(), r(def));
        }
        object(
            "The anatomy parts present. Which are required depends on the kind.",
            Value::Object(props),
            &[],
        )
    };

    let app_fields = json!({
        "screen": r("appScreen"),
        "amounts": list(r("appAmount"), 0, MAX_APP_AMOUNTS, false),
        "as_of": r("slug"),
    });
    let mut app_json_fields = app_fields.clone();
    if let Some(o) = app_json_fields.as_object_mut() {
        o.insert(
            "age_ms".into(),
            json!({
                "description": "The age of the balance in milliseconds of the run: from the event marked as_of to the event of the run value. 0 is a balance of this moment. Present when as_of is.",
                "type": "integer",
                "minimum": 0,
            }),
        );
    }
    let step_fields = json!({
        "id": r("slug"),
        "part": r("partName"),
        "card": r("cardType"),
        "marker": r("slug"),
        "stage": r("stage"),
        "predict": r("predict"),
        "app": r("appView"),
        "lens": list(r("lensNote"), 0, MAX_LENS_NOTES, false),
        "inspect": {
            "description": "Whether the reader can open the payload inspector on this step (schema 1.3). Off when it is absent; lesson.json has it only when it is true.",
            "type": "boolean",
        },
    });
    let mut step_json_fields = step_fields.clone();
    if let Some(o) = step_json_fields.as_object_mut() {
        o.insert("app".into(), r("appViewJson"));
        o.insert("scenario".into(), r("slug"));
    }

    let actor_fields = json!({
        "id": r("slug"),
        "name": text(MAX_ACTOR_NAME_LEN),
        "icon": r("icon"),
        "zone": r("zone"),
        "x": coord(GRID_WIDTH),
        "y": coord(GRID_HEIGHT),
        "columns": {
            "description": "The columns of each table of the store, in the order of the tables (P1-255). Without it the store is one table that takes status and the first amount (K-7).",
            "type": "array",
            "items": r("tableColumns"),
            "minItems": 1,
            "maxItems": STORE_TABLES,
        },
    });
    let mut actor_json_fields = actor_fields.clone();
    if let Some(o) = actor_json_fields.as_object_mut() {
        o.insert("job".into(), text(MAX_ACTOR_NAME_LEN));
        o.insert("logo".into(), r("slug"));
        o.insert("nearest".into(), r("slug"));
    }

    let versions: Vec<String> = crate::LESSON_SCHEMA_VERSIONS
        .iter()
        .map(|v| v.replace('.', "\\."))
        .collect();
    let mut schema = json!({
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "$id": SCHEMA_ID,
        "title": format!("Lesson schema v{}", crate::SCHEMA_VERSION),
        "description": "Emitted by crates/lesson-schema (P0-18, P0-82, P0-83, P1-279, ADR-003). The root is lesson.toml read as JSON; $defs/lessonJson is the compiled lesson. Normative types: the Rust crate. Rules across fields that a schema cannot state are in Lesson::validate.",
        "$ref": "#/$defs/lesson",
        "$defs": {
            "schemaVersion": {
                "description": "major.minor of the lesson schema; separate from the trace contract version. This reader accepts 1.0, 1.1, 1.2, 1.3 and 1.4; 1.1 adds [[outcomes]], and step titles and outcome texts in steps.<lang>.md; 1.2 adds the step companions stage, predict, app and lens, and the predict and lens texts in steps.<lang>.md; 1.3 adds the step field inspect; 1.4 adds the field notes in steps.<lang>.md.",
                "type": "string",
                "pattern": format!("^({})$", versions.join("|")),
            },
            "slug": {
                "description": "Stable lower-case identifier: letters, digits and single hyphens, starting with a letter.",
                "type": "string",
                "pattern": "^[a-z][a-z0-9]*(-[a-z0-9]+)*$",
                "maxLength": MAX_SLUG_LEN,
            },
            "lessonId": {
                "description": "A lesson id such as b1; the folder is <id>-<slug>.",
                "type": "string",
                "pattern": format!("^[a-z][a-z0-9]{{0,{}}}$", MAX_LESSON_ID_LEN.saturating_sub(1)),
            },
            "date": {
                "description": "An ISO 8601 calendar date as a string.",
                "type": "string",
                "pattern": "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$",
            },
            "minorUnits": {
                "description": "Integer minor units as a canonical decimal string. Never a number.",
                "type": "string",
                "pattern": minor.clone(),
            },
            "intString": {
                "description": "A signed integer as a canonical decimal string.",
                "type": "string",
                "pattern": minor,
            },
            "currency": {
                "description": "ISO 4217 code with a minor unit: not an X code.",
                "type": "string",
                "pattern": "^[A-WYZ][A-Z]{2}$",
            },
            "money": object(
                "An amount: { minor = \"12000\", currency = \"EUR\" }.",
                json!({ "minor": r("minorUnits"), "currency": r("currency") }),
                &["minor", "currency"],
            ),
            "rate": object(
                "A rate or ratio. Never a number.",
                json!({ "rate": { "type": "string", "pattern": rate, "maxLength": 40 } }),
                &["rate"],
            ),
            "quantity": object(
                "A counted quantity with a unit slug.",
                json!({ "qty": r("intString"), "unit": r("slug") }),
                &["qty", "unit"],
            ),
            "value": {
                "description": "A parameter value: text, boolean, money, rate or quantity. An object is money if it has minor, a rate if it has rate, and a quantity otherwise.",
                "type": ["string", "boolean", "object"],
                "if": { "type": "string" },
                "then": text(MAX_TEXT_LEN),
                "else": {
                    "if": { "type": "object", "properties": { "minor": true }, "required": ["minor"] },
                    "then": r("money"),
                    "else": {
                        "if": { "type": "object", "properties": { "rate": true }, "required": ["rate"] },
                        "then": r("rate"),
                        "else": {
                            "if": { "type": "object" },
                            "then": r("quantity"),
                        },
                    },
                },
            },
            "params": params(MAX_PARAMS),
            "faultParams": params(MAX_FAULT_PARAMS),
            "seed": {
                "description": "An unsigned 64-bit integer as a decimal string: 0 to 18446744073709551615, no leading zeros.",
                "type": "string",
                "pattern": uint_at_most(&u64::MAX.to_string()),
            },
            "faultKind": { "description": "A standard fault (P0-13 identifiers).", "enum": names(&FaultKind::ALL) },
            "fault": object(
                "One fault of a plan, in the trace contract's shape.",
                json!({
                    "id": r("slug"),
                    "kind": r("faultKind"),
                    "target": r("slug"),
                    "params": r("faultParams"),
                }),
                &["id", "kind", "target"],
            ),
            "scenario": object(
                "An authored path: model, parameters, fault plan and seed.",
                json!({
                    "id": r("slug"),
                    "model": r("slug"),
                    "seed": r("seed"),
                    "params": r("params"),
                    "faults": list(r("fault"), 0, MAX_FAULTS, false),
                }),
                &["id", "model", "seed"],
            ),
            "icon": { "description": "One of the 21 actor icons.", "enum": names(&Icon::ALL) },
            "zone": {
                "description": "A trust zone.",
                "enum": names(&[Zone::Customer, Zone::Edge, Zone::Services, Zone::Data, Zone::External]),
            },
            "edgeStyle": {
                "description": "sync is solid, async dashed, replication a double line.",
                "enum": names(&[EdgeStyle::Sync, EdgeStyle::Async, EdgeStyle::Replication]),
            },
            "column": {
                "description": "A row field, or two with a plus sign between them, which one cell shows side by side (read+version).",
                "type": "string",
                "maxLength": MAX_COLUMN_LEN,
                "pattern": "^[a-z][a-z0-9]*(-[a-z0-9]+)*(\\+[a-z][a-z0-9]*(-[a-z0-9]+)*)?$",
            },
            "tableColumns": object(
                "The two columns that one table of a store draws after the key.",
                json!({
                    "table": r("slug"),
                    "fields": list(r("column"), STORE_COLUMNS, STORE_COLUMNS, true),
                }),
                &["table", "fields"],
            ),
            "actor": object(
                "A node, positioned by its centre on the 8 px grid.",
                actor_fields,
                &["id", "name", "icon", "zone", "x", "y"],
            ),
            "actorJson": object(
                "An actor of a compiled lesson. In a cloud file (ADR-017) `name` is the service and `job` is what the box does: its General name, or Your code. `logo` is the icon of the service, and `nearest` is the icon of the nearest service on a box of your code (ADR-018).",
                actor_json_fields,
                &["id", "name", "icon", "zone", "x", "y"],
            ),
            "edge": object(
                "A directed edge between two actors.",
                json!({ "id": r("slug"), "from": r("slug"), "to": r("slug"), "style": r("edgeStyle") }),
                &["id", "from", "to", "style"],
            ),
            "scene": object(
                "At most 9 nodes and 12 edges.",
                json!({
                    "actors": list(r("actor"), 1, MAX_NODES, false),
                    "edges": list(r("edge"), 0, MAX_EDGES, false),
                }),
                &["actors"],
            ),
            "sceneJson": object(
                "The scene of a compiled lesson.",
                json!({
                    "actors": list(r("actorJson"), 1, MAX_NODES, false),
                    "edges": list(r("edge"), 0, MAX_EDGES, false),
                }),
                &["actors"],
            ),
            "invariant": object(
                "An invariant on the invariant bar.",
                json!({ "id": r("slug"), "label": text(MAX_INVARIANT_LABEL_LEN) }),
                &["id", "label"],
            ),
            "cardType": {
                "description": "The step card type.",
                "enum": names(&[
                    CardType::Situation,
                    CardType::Failure,
                    CardType::Mechanism,
                    CardType::TradeOff,
                    CardType::Decision,
                    CardType::Evidence,
                ]),
            },
            "partName": { "description": "An anatomy part, in order.", "enum": names(&PartName::ALL) },
            "step": object(
                "A step: its id is also the section id in steps.<lang>.md, which holds the card title (schema 1.1) and body. Schema 1.2 adds the optional companions stage, predict, app and lens; schema 1.3 adds the switch inspect.",
                step_fields.clone(),
                &["id", "part", "card", "marker"],
            ),
            "stepJson": object(
                "A step of the compiled lesson: the step, and the scenario its part plays, as resolved by sdc build.",
                step_json_fields,
                &["id", "part", "card", "marker", "scenario"],
            ),
            "stage": {
                "description": "A stage tag (schema 1.2): where the step is in the flow. A closed list of at most twelve (P1-141, issue #259); the site's i18n holds the labels.",
                "enum": names(&Stage::ALL),
            },
            "predict": object(
                "A predict question on a step (schema 1.2): option ids, the answer, and the later step of the same scenario that shows it. The question, option and reason texts are in the Predict section of steps.<lang>.md.",
                json!({
                    "options": list(r("slug"), MIN_OPTIONS, MAX_OPTIONS, true),
                    "answer": r("slug"),
                    "reveal": r("slug"),
                }),
                &["options", "answer", "reveal"],
            ),
            "appScreen": {
                "description": "A screen of the customer-app pane (schema 1.2), from a closed set (P1-141, issue #259); its words are fixed per screen in the site's i18n. statement shows one to three amounts, done-both none, balance exactly one, every other screen none or one (a rule of Lesson::validate).",
                "enum": names(&AppScreen::ALL),
            },
            "appViewJson": object(
                "An app view of the compiled lesson: the view, and the age of its balance, as sdc build reads it from the run.",
                app_json_fields,
                &["screen"],
            ),
            "appView": object(
                "What the customer's app shows at a step (schema 1.2): a screen, and any amounts on it as names of the lesson's run values (a name may repeat), never as written amounts. On a balance screen only, as_of is the marker of the event at which this balance was read or copied, in the scenario of its run value: sdc build makes the age from it, and without it the screen shows no age.",
                app_fields,
                &["screen"],
            ),
            "appAmount": {
                "description": "One amount of an app view: the name of a run value, or a pending amount.",
                "anyOf": [r("slug"), r("pendingAmount")],
            },
            "pendingAmount": object(
                "An amount of a statement line that is held and has not posted (#267; design PANE-5): the line reads Pending. On a statement screen only (a rule of Lesson::validate).",
                json!({ "value": r("slug"), "pending": { "enum": [true] } }),
                &["value", "pending"],
            ),
            "lensKind": {
                "description": "The kind of a lens note: attacker (defences and effects only), scope or audit.",
                "enum": names(&LensKind::ALL),
            },
            "lensNote": object(
                "A note of the threat and compliance lens on a step (schema 1.2). Its text is in the Lens section of steps.<lang>.md, keyed by id. A scope or audit note names a kb control note in control; an attacker note names none (a rule of Lesson::validate).",
                json!({ "kind": r("lensKind"), "id": r("slug"), "control": r("slug") }),
                &["kind", "id"],
            ),
            "predictText": object(
                "The texts of one predict question, plain text: the question, option id to option text, and the reason, which the card shows once the answer is revealed.",
                json!({
                    "question": text(MAX_PREDICT_QUESTION_LEN),
                    "reason": text(MAX_PREDICT_REASON_LEN),
                    "options": {
                        "type": "object",
                        "propertyNames": r("slug"),
                        "additionalProperties": text(MAX_PREDICT_OPTION_LEN),
                        "maxProperties": MAX_OPTIONS,
                    },
                }),
                &["question", "options", "reason"],
            ),
            "outcome": object(
                "A \"you will be able to\" item of the learning checklist (schema 1.1), ticked when the step that teaches it completes. Its text is prose in the Outcomes section of steps.<lang>.md, keyed by this id.",
                json!({ "id": r("slug"), "step": r("slug") }),
                &["id", "step"],
            ),
            "runValue": {
                "description": "A run value: a word the cards quote (literal), or an amount an app view shows (money).",
                "anyOf": [r("runText"), r("runMoney")],
            },
            "runMoney": object(
                "A named amount the run decides (schema 1.2, #267): the money the default run carries, and where the trace carries it (the money field `field` of the payload of the first event with `marker` in the trace of `scenario`). An app view shows it; the cards never cite it.",
                json!({
                    "name": r("slug"),
                    "money": r("money"),
                    "scenario": r("slug"),
                    "marker": r("slug"),
                    "field": r("slug"),
                }),
                &["name", "money", "scenario", "marker", "field"],
            ),
            "runText": object(
                "A named value the cards quote and the run decides (#173): the literal the cards use at the default seed, and where the trace carries it (the text field `field` of the payload of the first event with `marker` in the trace of `scenario`). On a re-run the player shows the run's value in place of the literal.",
                json!({
                    "name": r("slug"),
                    "literal": r("runLiteral"),
                    "scenario": r("slug"),
                    "marker": r("slug"),
                    "field": r("slug"),
                }),
                &["name", "literal", "scenario", "marker", "field"],
            ),
            "runLiteral": {
                "type": "string",
                "description": "The text the cards use for a run value: letters, digits, hyphens and underscores, 4 to 40 characters.",
                "pattern": format!("^[A-Za-z0-9_-]{{{MIN_RUN_LITERAL_LEN},{MAX_RUN_LITERAL_LEN}}}$"),
            },
            "lessonProse": {
                "type": "object",
                "description": "The step prose of one language: step id to the card body as typed nodes.",
                "propertyNames": r("slug"),
                "additionalProperties": list(r("block"), 0, MAX_PROSE_NODES, false),
                "maxProperties": MAX_STEPS,
            },
            "lessonProseByLanguage": {
                "type": "object",
                "description": "Step prose by language code, such as en.",
                "propertyNames": { "type": "string", "pattern": "^[a-z]{2}$" },
                "additionalProperties": r("lessonProse"),
                "maxProperties": 32,
            },
            "stakes": object(
                "Part 1: the money at stake, and optionally the scenario the stakes step plays.",
                json!({ "amount": r("money"), "scenario": r("slug") }),
                &["amount"],
            ),
            "naive": object(
                "Part 2: a scenario, or (application lessons) a link to another lesson.",
                json!({ "scenario": r("slug"), "link": r("lessonId") }),
                &[],
            ),
            "scenarioPart": object(
                "Parts 3 and 4: the scenario that runs the part.",
                json!({ "scenario": r("slug") }),
                &["scenario"],
            ),
            "alternative": object(
                "An alternative design in compare mode.",
                json!({ "id": r("slug"), "scenario": r("slug") }),
                &["id", "scenario"],
            ),
            "alternatives": object(
                "Part 5: two to four alternatives.",
                json!({
                    "designs": list(r("alternative"), MIN_ALTERNATIVES, MAX_ALTERNATIVES, false),
                    "scenario": r("slug"),
                }),
                &["designs"],
            ),
            "partMarker": object(
                "Parts 6 and 7: all prose; a table with no key marks the part present. It may name the scenario its steps play.",
                json!({ "scenario": r("slug") }),
                &[],
            ),
            "compliance": object(
                "Part 8: related control notes.",
                json!({ "controls": list(r("slug"), 0, MAX_LINKS, true), "scenario": r("slug") }),
                &[],
            ),
            "question": object(
                "A decide question; texts are prose.",
                json!({
                    "id": r("slug"),
                    "options": list(r("slug"), MIN_OPTIONS, MAX_OPTIONS, true),
                    "answer": r("slug"),
                }),
                &["id", "options", "answer"],
            ),
            "decide": object(
                "Part 9: three to five questions.",
                json!({
                    "questions": list(r("question"), MIN_QUESTIONS, MAX_QUESTIONS, false),
                    "scenario": r("slug"),
                }),
                &["questions"],
            ),
            "parts": parts,
            "lessonKind": {
                "description": "design: all nine parts; concept: 1 and 5 to 9; application: all nine, part 2 a link.",
                "enum": names(&[LessonKind::Design, LessonKind::Concept, LessonKind::Application]),
            },
            "reviewState": {
                "description": "Content review state.",
                "enum": names(&[
                    ReviewState::Draft,
                    ReviewState::Unreviewed,
                    ReviewState::SmeReviewed,
                    ReviewState::Verified,
                ]),
            },
            "difficulty": {
                "description": "Lesson difficulty.",
                "enum": names(&[Difficulty::Introductory, Difficulty::Intermediate, Difficulty::Advanced]),
            },
            "lesson": lesson,
            "lessonJson": lesson_json,
        },
    });
    if let (Some(Value::Object(defs)), Value::Object(prose)) =
        (schema.get_mut("$defs"), prose_defs())
    {
        defs.extend(prose);
        for part in [cloud_defs(), cloud_option_defs()] {
            if let Value::Object(part) = part {
                defs.extend(part);
            }
        }
    }
    schema
}

/// The definitions of the `cloud` field of a cloud file (ADR-017): the view of the page, and the
/// table of the three clouds, which is the same on each.
fn cloud_defs() -> Value {
    let source = json!({ "type": "string", "pattern": "^https://", "maxLength": MAX_SOURCE_LEN });
    let by_cloud = |def: &str| {
        let cells: serde_json::Map<String, Value> = Cloud::ALL
            .iter()
            .map(|c| (c.as_str().to_owned(), r(def)))
            .collect();
        object(
            "One cell for each cloud. A cloud with no cell has no verified row.",
            Value::Object(cells),
            &[],
        )
    };
    json!({
        "cloud": { "description": "A cloud.", "enum": names(Cloud::ALL) },
        "cloudState": {
            "description": "What the scene shows: named, the services of the cloud; same, the General scene, because the design is the same on each cloud; general, the General scene, because a row is not there, not verified or too old.",
            "enum": ["named", "same", "general"],
        },
        "claimKind": {
            "description": "What the documentation of a service says about the runs.",
            "enum": names(ClaimKind::ALL),
        },
        "cloudView": object(
            "The cloud of a compiled lesson: lessons/<id>/<cloud>.json only (ADR-017).",
            json!({
                "id": r("cloud"),
                "state": r("cloudState"),
                "services": list(text(MAX_SERVICE_LABEL_LEN), 0, MAX_BOXES, true),
                "jobs": list(r("cloudJob"), 0, MAX_BOXES, false),
                "behaviours": list(r("cloudBehaviour"), 0, MAX_SCENARIOS, false),
                "notes": list(r("cloudNote"), 0, MAX_CLOUD_NOTES, false),
                "options": list(r("cloudOptions"), 0, MAX_OPTION_GROUPS, false),
            }),
            &["id", "state", "services", "jobs", "behaviours", "notes", "options"],
        ),
        "cloudJob": object(
            "A row of the table: the General names of the boxes with one job, and the service for it on each cloud.",
            json!({
                "names": list(text(MAX_ACTOR_NAME_LEN), 1, MAX_BOXES, false),
                "cells": by_cloud("cloudService"),
            }),
            &["names", "cells"],
        ),
        "cloudService": object(
            "A service, or own_code when the cloud has none for the job.",
            json!({
                "official": text(MAX_OFFICIAL_LEN),
                "own_code": { "enum": [true] },
                "nearest": text(MAX_OFFICIAL_LEN),
                "setting": text(MAX_SETTING_LEN),
                "source": source,
                "checked": r("date"),
            }),
            &["source", "checked"],
        ),
        "cloudBehaviour": object(
            "A row of the table: what the runs show, and the claim for each cloud.",
            json!({ "name": text(MAX_BEHAVIOUR_LEN), "cells": by_cloud("cloudClaim") }),
            &["name", "cells"],
        ),
        "cloudClaim": object(
            "A claim. A claim that is not same has a sentence.",
            json!({
                "claim": r("claimKind"),
                "sentence": text(MAX_CLAIM_LEN),
                "setting": text(MAX_SETTING_LEN),
                "source": source,
                "checked": r("date"),
            }),
            &["claim", "source", "checked"],
        ),
        "cloudNote": object(
            "A line under the table.",
            json!({
                "cloud": r("cloud"),
                "text": text(MAX_CLAIM_LEN),
                "source": source,
                "checked": r("date"),
            }),
            &["cloud", "text", "source", "checked"],
        ),
    })
}

/// The definitions of the options of a cloud page (ADR-019).
fn cloud_option_defs() -> Value {
    json!({
        "cloudOptions": object(
            "The services to compare for one job on the cloud of the page (ADR-019). With no names, the group is about the code of the team.",
            json!({
                "names": list(text(MAX_ACTOR_NAME_LEN), 0, MAX_BOXES, false),
                "rows": list(r("cloudOption"), *OPTIONS_PER_GROUP.start(), *OPTIONS_PER_GROUP.end(), false),
            }),
            &["names", "rows"],
        ),
        "cloudOption": object(
            "A service that can do the job. lesson marks the service on the box.",
            json!({
                "official": text(MAX_OFFICIAL_LEN),
                "lesson": { "enum": [true] },
                "pro": text(MAX_CLAIM_LEN),
                "con": text(MAX_CLAIM_LEN),
                "when": text(MAX_CLAIM_LEN),
                "source": { "type": "string", "pattern": "^https://", "maxLength": MAX_SOURCE_LEN },
                "checked": r("date"),
            }),
            &["official", "pro", "con", "when", "source", "checked"],
        ),
    })
}

/// The `if` that matches a lesson of a version before 1.2: 1.0 or 1.1.
fn before_1_2() -> Value {
    json!({
        "type": "object",
        "properties": { "schema_version": { "enum": ["1.0", "1.1"] } },
        "required": ["schema_version"],
    })
}

/// The rules between the schema version and its additions (`Rule::SchemaVersion`): a 1.0 lesson
/// has no outcome, and no step of a 1.0 or 1.1 lesson has a stage, predict question, app view or
/// lens note.
fn version_rule() -> Value {
    json!({
        "if": before_1_2(),
        "then": {
            "type": "object",
            "properties": {
                "steps": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "stage": false,
                            "predict": false,
                            "app": false,
                            "lens": { "type": "array", "maxItems": 0 },
                        },
                    },
                },
                "run_values": {
                    "type": "array",
                    "items": { "type": "object", "properties": { "money": false } },
                },
            },
        },
    })
}

/// The rule that no step of a lesson before 1.3 has `inspect = true`.
fn inspect_rule() -> Value {
    json!({
        "if": {
            "type": "object",
            "properties": { "schema_version": { "enum": ["1.0", "1.1", "1.2"] } },
            "required": ["schema_version"],
        },
        "then": {
            "type": "object",
            "properties": {
                "steps": {
                    "type": "array",
                    "items": { "type": "object", "properties": { "inspect": { "const": false } } },
                },
            },
        },
    })
}

/// The rule that a 1.0 lesson has no outcome (schema 1.1).
fn outcomes_rule() -> Value {
    json!({
        "if": {
            "type": "object",
            "properties": { "schema_version": { "const": "1.0" } },
            "required": ["schema_version"],
        },
        "then": {
            "type": "object",
            "properties": { "outcomes": { "type": "array", "maxItems": 0 } },
        },
    })
}

/// `v` with the end of its description changed from `from` to `to`.
fn replace_tail(mut v: Value, from: &str, to: &str) -> Value {
    if let Some(Value::String(d)) = v.get_mut("description") {
        *d = d.replace(from, to);
    }
    v
}

/// The `$id` of the emitted note schema.
pub const NOTE_SCHEMA_ID: &str =
    "https://github.com/william-atienza/system-design/crates/lesson-schema/note-v1.schema.json";

fn words(description: &str, all: &[&str]) -> Value {
    json!({ "description": description, "enum": all })
}

/// A list property; an optional one may also be written with no value (YAML null).
fn note_list(items: Value, need: Need, max: usize) -> Value {
    let required = need == Need::Required;
    let mut v = list(items, usize::from(required), max, true);
    if !required && let Some(o) = v.as_object_mut() {
        o.insert("type".into(), json!(["array", "null"]));
    }
    v
}

/// The schema of one property on notes of type `kind`.
fn note_property(p: Property, kind: NoteKind, need: Need) -> Value {
    match p {
        Property::Type => json!({ "type": "string", "const": kind.as_str() }),
        Property::Status => r("reviewState"),
        Property::Title => r("title"),
        Property::Summary => r("summary"),
        Property::Category => r("category"),
        Property::Pros | Property::Cons | Property::Caveats | Property::Evidence => {
            note_list(r("point"), need, MAX_POINTS)
        }
        Property::Alternatives | Property::Requires | Property::ComposesWith => {
            note_list(r("link"), need, MAX_LINKS)
        }
        Property::Mitigates | Property::ExposesTo => {
            note_list(r("failureModeLink"), need, MAX_LINKS)
        }
        Property::ReviewedBy => r("persona"),
        Property::ReviewedOn => r("date"),
        Property::Design | Property::Target => r("link"),
        Property::Level => r("fitLevel"),
        Property::Why => r("why"),
        Property::OpsCost => r("opsCost"),
    }
}

/// The schema of one note type, built from [`Property::need`].
fn note_kind(kind: NoteKind) -> Value {
    let mut properties = serde_json::Map::new();
    let mut required = Vec::new();
    for &p in Property::ALL {
        if let Some(need) = p.need(kind) {
            properties.insert(p.as_str().to_owned(), note_property(p, kind, need));
            if need == Need::Required {
                required.push(p.as_str());
            }
        }
    }
    let mut v = object(
        &format!(
            "Frontmatter of a `{}` note: kb/{}/<id>.md.",
            kind.as_str(),
            kind.folder()
        ),
        Value::Object(properties),
        &required,
    );
    let both = ["reviewed_by", "reviewed_on"];
    // The states that need a named reviewer: the SME gate for every type, and for a fit every
    // state but draft (ADR-004 rule 3).
    let reviewed: Vec<&str> = ReviewState::ALL
        .iter()
        .filter(|s| {
            matches!(s, ReviewState::SmeReviewed | ReviewState::Verified)
                || (kind == NoteKind::Fit && **s != ReviewState::Draft)
        })
        .map(|s| s.as_str())
        .collect();
    if let Some(o) = v.as_object_mut() {
        o.insert(
            "dependentRequired".into(),
            json!({ "reviewed_by": ["reviewed_on"], "reviewed_on": ["reviewed_by"] }),
        );
        o.insert(
            "if".into(),
            json!({
                "type": "object",
                "properties": { "status": { "enum": reviewed } },
                "required": ["status"],
            }),
        );
        o.insert(
            "then".into(),
            json!({
                "type": "object",
                "properties": { "reviewed_by": true, "reviewed_on": true },
                "required": both,
            }),
        );
    }
    v
}

/// The JSON Schema for the frontmatter of one knowledge note, read as JSON.
///
/// It states the shape: the closed property list per note type, value forms and the review
/// rule. The filename rules, and the rules that compare two properties of one note (a link to
/// the note itself, one target in two exclusive relations), live only in
/// [`crate::parse_note`].
#[must_use]
pub fn note_json_schema() -> Value {
    // A plain note id inside a link. Failure-mode ids have their own form.
    let link = "^\\[\\[(?!mf-[0-9]+\\]\\])[a-z][a-z0-9]*(-[a-z0-9]+)*\\]\\]$";
    let text_pattern = "^[^\\p{Cc}\\s]([^\\p{Cc}]*[^\\p{Cc}\\s])?$";
    let bounded = |description: &str, max: usize| {
        json!({
            "description": description,
            "type": "string",
            "minLength": 1,
            "maxLength": max,
            "pattern": text_pattern,
        })
    };
    let names_of = |all: Vec<&'static str>| all;
    let mut defs = serde_json::Map::new();
    for &kind in NoteKind::ALL {
        defs.insert(format!("{}Note", camel(kind.as_str())), note_kind(kind));
    }
    let shared = json!({
        "reviewState": words(
            "Content review state.",
            &names_of(ReviewState::ALL.iter().map(|s| s.as_str()).collect()),
        ),
        "category": words(
            "What kind of technology it is.",
            &names_of(Category::ALL.iter().map(|s| s.as_str()).collect()),
        ),
        "persona": words(
            "The reviewing persona; never a person's name.",
            &names_of(Persona::ALL.iter().map(|s| s.as_str()).collect()),
        ),
        "opsCost": words(
            "The cost of operating the design on the target.",
            &names_of(OpsCost::ALL.iter().map(|s| s.as_str()).collect()),
        ),
        "fitLevel": {
            "description": "0 avoid, 1 fights you, 2 workable, 3 good, 4 native.",
            "type": "integer",
            "minimum": 0,
            "maximum": FitLevel::ALL.len().saturating_sub(1),
        },
        "title": bounded("The display name. Plain text.", MAX_NOTE_TITLE_LEN),
        "summary": bounded("What the note is. Plain text.", MAX_SUMMARY_LEN),
        "why": bounded("Why the level is what it is. Plain text.", MAX_WHY_LEN),
        "point": bounded("One entry of a text list. Plain text.", MAX_POINT_LEN),
        "date": {
            "description": "An ISO 8601 calendar date.",
            "type": "string",
            "pattern": "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$",
        },
        "link": {
            "description": "A wikilink to a note by its id: [[note-id]].",
            "type": "string",
            "maxLength": MAX_SLUG_LEN.saturating_add(4),
            "pattern": link,
        },
        "failureModeLink": {
            "description": "A wikilink to a failure-mode note: [[mf-01]].",
            "type": "string",
            "pattern": "^\\[\\[mf-(?!0+\\]\\])[0-9]{2,3}\\]\\]$",
        },
    });
    if let Value::Object(shared) = shared {
        defs.extend(shared);
    }
    let kinds: Vec<Value> = NoteKind::ALL
        .iter()
        .map(|k| r(&format!("{}Note", camel(k.as_str()))))
        .collect();
    json!({
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "$id": NOTE_SCHEMA_ID,
        "title": "Knowledge note frontmatter",
        "description": "The YAML frontmatter of one note in kb/, read as JSON. One schema per note type; `type` selects it. Every string is plain text.",
        "oneOf": kinds,
        "$defs": Value::Object(defs),
    })
}

/// `failure-mode` to `failureMode`.
fn camel(s: &str) -> String {
    let mut out = String::new();
    let mut upper = false;
    for c in s.chars() {
        if c == '-' {
            upper = true;
        } else if upper {
            out.extend(c.to_uppercase());
            upper = false;
        } else {
            out.push(c);
        }
    }
    out
}

/// The `$id` of the emitted guide schema.
pub const GUIDE_SCHEMA_ID: &str =
    "https://github.com/william-atienza/system-design/crates/lesson-schema/guide-v1.schema.json";

/// Most blocks in one part's prose, and most entries in any list of prose nodes.
pub const MAX_PROSE_NODES: usize = 256;

/// Every `$ref` target named anywhere inside `v`.
fn refs(v: &Value, out: &mut Vec<String>) {
    match v {
        Value::Object(o) => {
            for (k, child) in o {
                if k == "$ref"
                    && let Some(name) = child.as_str().and_then(|s| s.strip_prefix("#/$defs/"))
                {
                    out.push(name.to_owned());
                } else {
                    refs(child, out);
                }
            }
        }
        Value::Array(a) => a.iter().for_each(|child| refs(child, out)),
        _ => {}
    }
}

/// Copies into `defs` every definition of `from` that `defs` refers to, directly or through
/// another copied definition. The guide schema shares the lesson schema's basic definitions
/// (slug, date, money, value) this way, so the two cannot drift.
fn close_over(defs: &mut serde_json::Map<String, Value>, from: &Value) {
    loop {
        let mut wanted = Vec::new();
        refs(&Value::Object(defs.clone()), &mut wanted);
        let missing: Vec<String> = wanted
            .into_iter()
            .filter(|name| !defs.contains_key(name))
            .collect();
        if missing.is_empty() {
            return;
        }
        let before = defs.len();
        for name in missing {
            if let Some(def) = from.get(&name) {
                defs.insert(name, def.clone());
            }
        }
        if defs.len() == before {
            return;
        }
    }
}

/// One prose node: an object with a fixed `kind` and the fields that kind carries.
fn node(kind: &str, description: &str, fields: Value, required: &[&str]) -> Value {
    let mut properties = serde_json::Map::new();
    properties.insert("kind".into(), json!({ "enum": [kind] }));
    if let Value::Object(f) = fields {
        properties.extend(f);
    }
    let mut all = vec!["kind"];
    all.extend_from_slice(required);
    object(description, Value::Object(properties), &all)
}

/// The definitions of the prose structure `sdc build` emits: typed nodes from the Markdown
/// subset of ADR-003 rule 4, never HTML text.
fn prose_defs() -> Value {
    let nodes = |def: &str| list(r(def), 0, MAX_PROSE_NODES, false);
    let string = |max: usize| json!({ "type": "string", "maxLength": max });
    json!({
        "block": {
            "description": "One block of prose. Consumers render each kind with their own elements and never parse Markdown.",
            "anyOf": [
                node("paragraph", "A paragraph.", json!({ "children": nodes("inline") }), &["children"]),
                node(
                    "heading",
                    "A heading inside a part. Levels 1 and 2 are the guide title and the part.",
                    json!({
                        "level": { "type": "integer", "minimum": 3, "maximum": 6 },
                        "children": nodes("inline"),
                    }),
                    &["level", "children"],
                ),
                node(
                    "list",
                    "A list. Each item is a list of blocks. Lists nest at most 8 deep. `start` is the first number of a numbered list when it is not 1.",
                    json!({
                        "ordered": { "type": "boolean" },
                        "start": { "type": "integer", "minimum": 0, "maximum": 999_999_999 },
                        "items": list(nodes("block"), 1, MAX_PROSE_NODES, false),
                    }),
                    &["ordered", "items"],
                ),
                node(
                    "code-block",
                    "A code block, shown as text.",
                    json!({ "language": string(32), "text": string(MAX_FILE_TEXT) }),
                    &["text"],
                ),
                node(
                    "table",
                    "A table: one header row and the body rows. Each cell is a list of inlines.",
                    json!({
                        "head": list(nodes("inline"), 1, MAX_PROSE_NODES, false),
                        "rows": list(list(nodes("inline"), 1, MAX_PROSE_NODES, false), 0, MAX_PROSE_NODES, false),
                    }),
                    &["head", "rows"],
                ),
            ],
        },
        "inline": {
            "description": "One inline node of prose.",
            "anyOf": [
                node("text", "Plain text.", json!({ "text": string(MAX_FILE_TEXT) }), &["text"]),
                node("emphasis", "Emphasis.", json!({ "children": nodes("inline") }), &["children"]),
                node("strong", "Strong emphasis.", json!({ "children": nodes("inline") }), &["children"]),
                node("code", "Inline code, shown as text.", json!({ "text": string(MAX_FILE_TEXT) }), &["text"]),
                node(
                    "link",
                    "A link. The destination is https, http, mailto or a relative path; sdc check refused anything else.",
                    json!({ "href": string(2048), "children": nodes("inline") }),
                    &["href", "children"],
                ),
            ],
        },
    })
}

/// Longest text in one prose node: no more than one content file holds.
const MAX_FILE_TEXT: usize = 256 * 1024;

/// The two guide documents: `guide.toml` read as JSON, and the compiled `guide.json`.
fn guide_documents() -> (Value, Value) {
    let fields = json!({
        "schema_version": r("guideSchemaVersion"),
        "id": r("guideId"),
        "slug": r("slug"),
        "title": text(MAX_TITLE_LEN),
        "set": r("guideSet"),
        "status": r("reviewState"),
        "verified_on": r("date"),
        "duration_minutes": {
            "type": "integer",
            "minimum": MIN_DURATION_MINUTES,
            "maximum": MAX_DURATION_MINUTES,
        },
        "prerequisites": list(r("lessonId"), 0, MAX_LINKS, false),
        "lessons": list(r("lessonId"), 0, MAX_LINKS, false),
        "notes": list(r("slug"), 0, MAX_LINKS, false),
        "parts": r("guideParts"),
    });
    let required = [
        "schema_version",
        "id",
        "slug",
        "title",
        "set",
        "status",
        "duration_minutes",
        "parts",
    ];
    // verified_on is present exactly when status is verified (GuideRule::VerifiedDate).
    let verified = json!([{
        "if": {
            "type": "object",
            "properties": { "status": { "const": ReviewState::Verified.as_str() } },
            "required": ["status"],
        },
        "then": {
            "type": "object",
            "properties": { "verified_on": true },
            "required": ["verified_on"],
        },
        "else": {
            "not": {
                "type": "object",
                "properties": { "verified_on": true },
                "required": ["verified_on"],
            },
        },
    }]);
    let with_rule = |mut v: Value| {
        if let Some(o) = v.as_object_mut() {
            o.insert("allOf".into(), verified.clone());
        }
        v
    };
    let guide = with_rule(object(
        "One guide: guides/<id>-<slug>/guide.toml. A guide has no scene, scenario, step, invariant or marker.",
        fields.clone(),
        &required,
    ));
    let mut emitted = fields;
    if let Some(o) = emitted.as_object_mut() {
        o.insert("prose".into(), r("guideProseByLanguage"));
    }
    let mut emitted_required = required.to_vec();
    emitted_required.extend(["prerequisites", "lessons", "notes", "prose"]);
    let guide_json = with_rule(object(
        "What sdc build emits for one guide: guides/<id>/guide.json. The guide.toml fields, plus the prose of each part as typed nodes.",
        emitted,
        &emitted_required,
    ));
    (guide, guide_json)
}

/// The JSON Schema for guides.
///
/// The root is `guide`: one `guide.toml`, read as JSON. `$defs/guideJson` is what `sdc build`
/// emits for a guide: the same fields plus `prose`, the part texts as typed nodes. The rules
/// across fields (the set of the id, unique figure ids) live only in
/// [`crate::Guide::validate`].
#[must_use]
pub fn guide_json_schema() -> Value {
    let (guide, guide_json) = guide_documents();
    let ids: Vec<String> = GuideSet::ALL
        .iter()
        .map(|s| format!("{}[1-{}]", s.as_str(), s.size()))
        .collect();
    let part_names: Vec<&str> = GuidePart::ALL.iter().map(|p| p.as_str()).collect();
    let part_tables = json!({
        "stakes": r("guideStakes"),
        "worked-example": r("workedExample"),
        "template": r("guideTemplate"),
        "checklist": r("guideChecklist"),
    });
    let prose_parts: serde_json::Map<String, Value> = part_names
        .iter()
        .map(|p| ((*p).to_owned(), list(r("block"), 1, MAX_PROSE_NODES, false)))
        .collect();
    let mut defs = serde_json::Map::new();
    let own = json!({
        "guideSchemaVersion": {
            "description": "major.minor of the schema that introduced guides. This reader accepts exactly this version.",
            "type": "string",
            "pattern": format!("^{}$", GUIDE_SCHEMA_VERSION.replace('.', "\\.")),
        },
        "guideId": {
            "description": "A guide id in lower case: the set and the number, such as nm1; the folder is <id>-<slug>.",
            "type": "string",
            "pattern": format!("^({})$", ids.join("|")),
        },
        "guideSet": {
            "description": "The guide set: nm (napkin math and cost) or tk (decision toolkit).",
            "enum": names(GuideSet::ALL),
        },
        "guidePart": {
            "description": "The four parts of a guide, in order.",
            "enum": part_names,
        },
        "guideParts": object("The four parts. All are required.", part_tables, &part_names),
        "guideStakes": object(
            "Part 1: the money at stake, when the guide names an amount.",
            json!({ "amount": r("money") }),
            &[],
        ),
        "workedExample": object(
            "Part 2: the figures the example states.",
            json!({ "figures": list(r("figure"), 0, MAX_FIGURES, false) }),
            &[],
        ),
        "figure": object(
            "One input or result of the worked example. `check` names the napkin formula that must reproduce it (P1-84).",
            json!({ "id": r("slug"), "value": r("value"), "check": r("slug") }),
            &["id", "value"],
        ),
        "guideTemplate": object("Part 3: the template is prose.", json!({}), &[]),
        "guideChecklist": object("Part 4: the checklist is a list in the prose.", json!({}), &[]),
        "guideProse": object(
            "The prose of one language: one list of blocks per part.",
            Value::Object(prose_parts),
            &part_names,
        ),
        "guideProseByLanguage": {
            "type": "object",
            "description": "Prose by language code, such as en.",
            "propertyNames": { "type": "string", "pattern": "^[a-z]{2}$" },
            "additionalProperties": r("guideProse"),
            "maxProperties": 32,
        },
        "guide": guide,
        "guideJson": guide_json,
    });
    if let Value::Object(own) = own {
        defs.extend(own);
    }
    if let Value::Object(prose) = prose_defs() {
        defs.extend(prose);
    }
    if let Some(lesson_defs) = json_schema().get("$defs") {
        close_over(&mut defs, lesson_defs);
    }
    json!({
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "$id": GUIDE_SCHEMA_ID,
        "title": format!("Guide schema v{GUIDE_SCHEMA_VERSION}"),
        "description": "Emitted by crates/lesson-schema (P0-70, ADR-003). The root is guide.toml read as JSON; $defs/guideJson is the compiled guide. Normative types: the Rust crate.",
        "$ref": "#/$defs/guide",
        "$defs": Value::Object(defs),
    })
}

/// One cell of a fit matrix: a published fit note.
fn graph_cell_schema() -> Value {
    json!({
        "description": "One published fit note: how well a design fits a technology or language.",
        "type": "object",
        "properties": {
            "design": { "$ref": "#/$defs/noteId" },
            "target": { "$ref": "#/$defs/noteId" },
            "level": { "type": "integer", "minimum": 0, "maximum": 4 },
            "level_name": { "enum": FitLevel::ALL.iter().map(|l| l.name()).collect::<Vec<_>>() },
            "ops_cost": { "enum": names(OpsCost::ALL) },
            "why": { "$ref": "#/$defs/text" },
            "caveats": { "$ref": "#/$defs/texts" },
            "evidence": { "type": "array", "items": { "$ref": "#/$defs/text" }, "minItems": 1, "maxItems": 8 },
            "reviewed_by": { "enum": names(Persona::ALL) },
            "reviewed_on": { "$ref": "#/$defs/date" },
            "source": { "type": "string" },
        },
        "required": ["design", "target", "level", "level_name", "ops_cost", "why", "caveats", "evidence", "reviewed_by", "reviewed_on", "source"],
        "additionalProperties": false,
    })
}

/// The `$id` of the emitted graph schema.
pub const GRAPH_SCHEMA_ID: &str =
    "https://github.com/william-atienza/system-design/crates/lesson-schema/graph-v1.schema.json";

/// The JSON Schema for what `sdc graph` emits (P0-36, ADR-004): `$defs/graph` is `graph.json`
/// and `$defs/fitMatrix` is `fit-matrix.json`. The root accepts either.
#[must_use]
pub fn graph_json_schema() -> Value {
    let note_id =
        json!({ "type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$", "maxLength": 64 });
    let text = json!({ "type": "string", "minLength": 1, "maxLength": 512 });
    let texts = json!({ "type": "array", "items": { "$ref": "#/$defs/text" }, "maxItems": 8 });
    let kinds: Vec<&str> = NoteKind::ALL.iter().map(|k| k.as_str()).collect();
    let mut relations: Vec<&str> = Relation::ALL.iter().map(|r| r.as_str()).collect();
    relations.push("fit");
    let statuses = names(ReviewState::ALL);
    json!({
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "$id": GRAPH_SCHEMA_ID,
        "title": "Graph schema v1.0",
        "description": "Emitted by crates/lesson-schema (P0-36, ADR-004). $defs/graph is graph.json, $defs/fitMatrix is fit-matrix.json. Normative types: the Rust crate and sdc graph.",
        "oneOf": [{ "$ref": "#/$defs/graph" }, { "$ref": "#/$defs/fitMatrix" }],
        "$defs": {
            "noteId": note_id,
            "text": text,
            "texts": texts,
            "date": { "type": "string", "pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
            "node": {
                "description": "One published note. Fit notes are edges, not nodes.",
                "type": "object",
                "properties": {
                    "id": { "$ref": "#/$defs/noteId" },
                    "type": { "enum": kinds },
                    "status": { "enum": statuses },
                    "title": { "$ref": "#/$defs/text" },
                    "summary": { "$ref": "#/$defs/text" },
                    "category": { "enum": names(Category::ALL) },
                    "pros": { "$ref": "#/$defs/texts" },
                    "cons": { "$ref": "#/$defs/texts" },
                },
                "required": ["id", "type", "status", "title", "summary"],
                "additionalProperties": false,
            },
            "edge": {
                "description": "One typed edge. `source` is the note that declares it: the start for a relation, the fit note for a fit. `level` is the fit level, on fit edges only.",
                "type": "object",
                "properties": {
                    "relation": { "enum": relations },
                    "from": { "$ref": "#/$defs/noteId" },
                    "to": { "$ref": "#/$defs/noteId" },
                    "source": { "type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*(--[a-z0-9]+(-[a-z0-9]+)*)?$" },
                    "level": { "type": "integer", "minimum": 0, "maximum": 4 },
                },
                "required": ["relation", "from", "to", "source"],
                "additionalProperties": false,
            },
            "graph": {
                "description": "graph.json: published notes and the typed edges between them, sorted.",
                "type": "object",
                "properties": {
                    "schema_version": { "const": "1.0" },
                    "nodes": { "type": "array", "items": { "$ref": "#/$defs/node" } },
                    "edges": { "type": "array", "items": { "$ref": "#/$defs/edge" } },
                },
                "required": ["schema_version", "nodes", "edges"],
                "additionalProperties": false,
            },
            "cell": graph_cell_schema(),
            "matrix": {
                "type": "object",
                "properties": {
                    "target_kind": { "enum": ["technology", "language"] },
                    "designs": { "type": "array", "items": { "$ref": "#/$defs/noteId" } },
                    "targets": { "type": "array", "items": { "$ref": "#/$defs/noteId" } },
                    "cells": { "type": "array", "items": { "$ref": "#/$defs/cell" } },
                },
                "required": ["target_kind", "designs", "targets", "cells"],
                "additionalProperties": false,
            },
            "fitMatrix": {
                "description": "fit-matrix.json: designs by technologies, and designs by languages.",
                "type": "object",
                "properties": {
                    "schema_version": { "const": "1.0" },
                    "matrices": { "type": "array", "items": { "$ref": "#/$defs/matrix" }, "minItems": 2, "maxItems": 2 },
                },
                "required": ["schema_version", "matrices"],
                "additionalProperties": false,
            },
        },
    })
}

#[cfg(test)]
mod tests {

    #[test]
    fn uint_bound_pattern_is_exact() {
        let re = uint_at_most("305");
        assert_eq!(re, "^(0|[1-9][0-9]{0,1}|[1-2][0-9]{2}|30[0-4]|305)$");
    }

    use super::*;

    #[test]
    fn enums_match_serde_names() {
        let s = json_schema();
        assert_eq!(s["$defs"]["icon"]["enum"].as_array().unwrap().len(), 21);
        assert_eq!(s["$defs"]["faultKind"]["enum"][4], "crash-before-commit");
        assert_eq!(s["$defs"]["partName"]["enum"][5], "trade-offs");
        assert_eq!(
            s["$defs"]["minorUnits"]["pattern"],
            "^(0|-?[1-9][0-9]{0,17})$"
        );
        assert_eq!(s["$defs"]["lessonId"]["pattern"], "^[a-z][a-z0-9]{0,15}$");
    }

    #[test]
    fn guide_schema_shares_the_lesson_definitions() {
        let (g, l) = (guide_json_schema(), json_schema());
        assert_eq!(g["$defs"]["guideId"]["pattern"], "^(nm[1-4]|tk[1-6])$");
        assert_eq!(g["$defs"]["guideSchemaVersion"]["pattern"], "^1\\.1$");
        for shared in [
            "slug",
            "date",
            "money",
            "minorUnits",
            "value",
            "reviewState",
            "lessonId",
        ] {
            assert_eq!(g["$defs"][shared], l["$defs"][shared], "{shared}");
        }
        // Nothing of the simulation is carried over.
        for absent in [
            "scene",
            "scenario",
            "step",
            "invariant",
            "faultKind",
            "lesson",
        ] {
            assert!(g["$defs"][absent].is_null(), "{absent}");
        }
        assert!(GuideSet::ALL.iter().all(|s| s.size() <= 9));
        let parts = g["$defs"]["guideParts"]["required"].as_array().unwrap();
        assert_eq!(parts.len(), 4);
        assert_eq!(
            serde_json::to_string(&g).unwrap(),
            serde_json::to_string(&guide_json_schema()).unwrap()
        );
    }

    #[test]
    fn note_schema_follows_the_property_table() {
        let s = note_json_schema();
        assert_eq!(s["oneOf"].as_array().unwrap().len(), NoteKind::ALL.len());
        let fit = &s["$defs"]["fitNote"];
        assert_eq!(fit["additionalProperties"], false);
        for p in [
            "design", "target", "level", "why", "caveats", "evidence", "ops_cost",
        ] {
            assert!(
                fit["required"].as_array().unwrap().contains(&json!(p)),
                "{p}"
            );
        }
        assert!(fit["properties"]["alternatives"].is_null());
        let design = &s["$defs"]["designNote"];
        assert_eq!(design["properties"]["type"]["const"], "design");
        assert_eq!(design["properties"]["pros"]["minItems"], 1);
        assert!(s["$defs"]["failureModeNote"]["properties"]["mitigates"].is_null());
        // Two runs give the same bytes.
        assert_eq!(
            serde_json::to_string(&s).unwrap(),
            serde_json::to_string(&note_json_schema()).unwrap()
        );
    }
}
