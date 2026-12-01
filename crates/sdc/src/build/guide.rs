//! Guide JSON: the `guide.toml` fields plus the prose of each part as typed nodes (P0-70).
//!
//! The shape is `$defs/guideJson` of the guide schema that `lesson-schema` emits. Nothing here
//! runs a simulation: a guide has no scenario, trace or marker. The figures of the worked
//! example are emitted as written, with their `check` hook, for P1-84 to recompute.

use serde_json::{Map, Value};

use crate::check::LoadedGuide;
use crate::tree::blocks_json;

/// The compiled guide as a JSON value.
#[must_use]
pub fn to_json(loaded: &LoadedGuide) -> Value {
    // A `Guide` is plain data: strings, numbers and lists. Serialising it cannot fail; an
    // empty object would fail the schema check downstream rather than pass unnoticed.
    let mut doc = match serde_json::to_value(&loaded.guide) {
        Ok(Value::Object(o)) => o,
        _ => Map::new(),
    };
    let mut prose = Map::new();
    for (lang, sections) in &loaded.prose {
        let parts: Map<String, Value> = sections
            .iter()
            .map(|s| (s.id.clone(), blocks_json(&s.blocks)))
            .collect();
        prose.insert(lang.clone(), Value::Object(parts));
    }
    doc.insert("prose".into(), Value::Object(prose));
    Value::Object(doc)
}

/// The compiled guide as the bytes of `guide.json`: sorted keys, two-space indent and one
/// trailing newline.
#[must_use]
pub fn render(loaded: &LoadedGuide) -> String {
    let mut text = serde_json::to_string_pretty(&to_json(loaded)).unwrap_or_default();
    text.push('\n');
    text
}
