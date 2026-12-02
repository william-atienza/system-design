//! `fit-matrix.json`: for each target kind, a table of designs against technologies or
//! languages, one cell per published fit note.

use serde_json::{Value, json};

use lesson_schema::{Content, NoteKind};

use super::emit::VERSION;
use super::resolve::Vault;

/// The two matrices: designs by technology, and designs by language.
pub fn fit_matrix(vault: &Vault) -> Value {
    let matrices: Vec<Value> = [NoteKind::Technology, NoteKind::Language]
        .into_iter()
        .map(|kind| matrix(vault, kind))
        .collect();
    json!({ "schema_version": VERSION, "matrices": matrices })
}

fn matrix(vault: &Vault, kind: NoteKind) -> Value {
    let mut cells = Vec::new();
    let (mut designs, mut targets) = (Vec::new(), Vec::new());
    for n in &vault.notes {
        let Content::Fit(f) = &n.note.content else {
            continue;
        };
        let ends = [f.design.as_str(), f.target.as_str()];
        let right_kind = vault
            .get(f.target.as_str())
            .is_some_and(|t| t.note.kind == kind);
        if !right_kind
            || !ends.iter().all(|id| vault.published(id))
            || !vault.published(n.note.id.as_str())
        {
            continue;
        }
        designs.push(f.design.as_str());
        targets.push(f.target.as_str());
        cells.push(json!({
            "design": f.design,
            "target": f.target,
            "level": f.level,
            "level_name": f.level.name(),
            "ops_cost": f.ops_cost.as_str(),
            "why": f.why,
            "caveats": f.caveats,
            "evidence": f.evidence,
            "reviewed_by": n.note.reviewed_by.map(lesson_schema::Persona::as_str),
            "reviewed_on": n.note.reviewed_on.as_ref().map(lesson_schema::Date::as_str),
            "source": n.note.id,
        }));
    }
    designs.sort_unstable();
    designs.dedup();
    targets.sort_unstable();
    targets.dedup();
    // Notes are sorted by id, which is `<design>--<target>`, so the cells are already ordered.
    json!({ "target_kind": kind.as_str(), "designs": designs, "targets": targets, "cells": cells })
}
