//! `graph.json`: the published notes as nodes and the typed edges between them. Same input,
//! same bytes: ordered maps, sorted lists, two-space indent and one trailing newline.

use serde_json::{Map, Value, json};

use lesson_schema::{Content, NoteKind};

use super::check::Warning;
use super::resolve::Vault;

/// The schema version of `graph.json` and `fit-matrix.json`.
pub const VERSION: &str = "1.0";

pub fn pretty(v: &Value) -> String {
    let mut text = serde_json::to_string_pretty(v).unwrap_or_default();
    text.push('\n');
    text
}

/// The emitted nodes and edges. An edge ships only when its declaring note and both ends are
/// published; an edge to a draft note is left out and reported as a warning.
pub fn graph(vault: &Vault, warnings: &mut Vec<Warning>) -> Value {
    let mut nodes = Vec::new();
    for n in &vault.notes {
        let Content::Knowledge(k) = &n.note.content else {
            continue;
        };
        if !vault.published(n.note.id.as_str()) {
            continue;
        }
        let mut node = Map::new();
        node.insert("id".into(), json!(n.note.id));
        node.insert("type".into(), json!(n.note.kind.as_str()));
        node.insert("status".into(), json!(n.note.status));
        node.insert("title".into(), json!(k.title));
        node.insert("summary".into(), json!(k.summary));
        if let Some(c) = k.category {
            node.insert("category".into(), json!(c.as_str()));
        }
        if n.note.kind != NoteKind::FailureMode {
            node.insert("pros".into(), json!(k.pros));
            node.insert("cons".into(), json!(k.cons));
        }
        nodes.push(Value::Object(node));
    }
    let mut edges: Vec<_> = vault.edges.iter().collect();
    edges.sort();
    let mut out = Vec::new();
    for e in edges {
        let ends = [&e.source, &e.from, &e.to];
        if ends.iter().all(|id| vault.published(id)) {
            let mut edge = Map::new();
            edge.insert("relation".into(), json!(e.relation));
            edge.insert("from".into(), json!(e.from));
            edge.insert("to".into(), json!(e.to));
            edge.insert("source".into(), json!(e.source));
            if let Some(Content::Fit(f)) = vault.get(&e.source).map(|n| &n.note.content) {
                edge.insert("level".into(), json!(f.level));
            }
            out.push(Value::Object(edge));
        } else if let Some(n) = vault.notes.get(e.at) {
            // A draft source is not published at all, so only a draft end is worth saying.
            if vault.published(&e.source) {
                warnings.push(Warning {
                    file: n.file.clone(),
                    line: n.line_of(&e.relation, &e.to),
                    message: format!(
                        "`{}` to `{}` is not shipped: one end is still a draft",
                        e.relation, e.to
                    ),
                });
            }
        }
    }
    json!({ "schema_version": VERSION, "nodes": nodes, "edges": out })
}
