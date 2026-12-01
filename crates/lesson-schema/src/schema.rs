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

use crate::lesson::{Difficulty, LessonKind};
use crate::limits::{
    GRID_HEIGHT, GRID_STEP, GRID_WIDTH, MAX_ACTOR_NAME_LEN, MAX_ALTERNATIVES, MAX_DURATION_MINUTES,
    MAX_EDGES, MAX_FAULT_PARAMS, MAX_FAULTS, MAX_INVARIANT_LABEL_LEN, MAX_INVARIANTS,
    MAX_LESSON_ID_LEN, MAX_LINKS, MAX_MINOR_DIGITS, MAX_NODES, MAX_OPTIONS, MAX_PARAMS,
    MAX_QUESTIONS, MAX_RATE_FRACTION_DIGITS, MAX_SCENARIOS, MAX_SLUG_LEN, MAX_STEPS, MAX_TEXT_LEN,
    MAX_TITLE_LEN, MIN_ALTERNATIVES, MIN_DURATION_MINUTES, MIN_INVARIANTS, MIN_OPTIONS,
    MIN_QUESTIONS,
};
use crate::scenario::FaultKind;
use crate::scene::{EdgeStyle, Icon, Zone};
use crate::status::ReviewState;
use crate::step::{CardType, PartName};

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
    let lesson = {
        let mut v = object(
            "One lesson: lessons/<id>-<slug>/lesson.toml.",
            json!({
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
            }),
            &[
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
            ],
        );
        if let Some(o) = v.as_object_mut() {
            o.insert(
                "allOf".into(),
                json!([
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
                ]),
            );
        }
        v
    };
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

    json!({
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "$id": SCHEMA_ID,
        "title": format!("Lesson schema v{}", crate::SCHEMA_VERSION),
        "description": "Emitted by crates/lesson-schema (P0-18, ADR-003). Normative types: the Rust crate. Rules across fields that a schema cannot state are in Lesson::validate.",
        "$ref": "#/$defs/lesson",
        "$defs": {
            "schemaVersion": {
                "description": "major.minor of the lesson schema; separate from the trace contract version. This reader accepts exactly this version.",
                "type": "string",
                "pattern": format!("^{}$", crate::SCHEMA_VERSION.replace('.', "\\.")),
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
            "actor": object(
                "A node, positioned by its centre on the 8 px grid.",
                json!({
                    "id": r("slug"),
                    "name": text(MAX_ACTOR_NAME_LEN),
                    "icon": r("icon"),
                    "zone": r("zone"),
                    "x": coord(GRID_WIDTH),
                    "y": coord(GRID_HEIGHT),
                }),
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
                "A step: its id is also the section id in steps.<lang>.md.",
                json!({ "id": r("slug"), "part": r("partName"), "card": r("cardType"), "marker": r("slug") }),
                &["id", "part", "card", "marker"],
            ),
            "stakes": object(
                "Part 1: the money at stake.",
                json!({ "amount": r("money") }),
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
                json!({ "designs": list(r("alternative"), MIN_ALTERNATIVES, MAX_ALTERNATIVES, false) }),
                &["designs"],
            ),
            "partMarker": object("Parts 6 and 7: all prose; an empty table marks the part present.", json!({}), &[]),
            "compliance": object(
                "Part 8: related control notes.",
                json!({ "controls": list(r("slug"), 0, MAX_LINKS, true) }),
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
                json!({ "questions": list(r("question"), MIN_QUESTIONS, MAX_QUESTIONS, false) }),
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
}
