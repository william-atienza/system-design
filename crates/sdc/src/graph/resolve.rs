//! Turns the links of every note into typed edges, and checks each one resolves to a note of a
//! type the relation allows.

use std::collections::BTreeMap;

use lesson_schema::{Content, FIT_SOURCE, FIT_TARGETS, NoteKind, ReviewState};

use super::load::Loaded;
use crate::diag::{Code, Diag};

/// One typed edge, as a note declares it.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Edge {
    /// The relation name, or `fit`.
    pub relation: String,
    /// The note the edge starts at.
    pub from: String,
    /// The note the edge points at.
    pub to: String,
    /// The note that declares it: the start for a relation, the fit note for a fit.
    pub source: String,
    /// Index of the declaring note in the vault.
    pub at: usize,
}

/// The vault with its edges.
pub struct Vault {
    /// Notes, sorted by id.
    pub notes: Vec<Loaded>,
    /// Note id to index.
    pub index: BTreeMap<String, usize>,
    /// Every edge, in declaration order.
    pub edges: Vec<Edge>,
}

impl Vault {
    /// The note with this id.
    pub fn get(&self, id: &str) -> Option<&Loaded> {
        self.index.get(id).and_then(|&n| self.notes.get(n))
    }

    /// Whether the note is published: any state but `draft`.
    pub fn published(&self, id: &str) -> bool {
        self.get(id)
            .is_some_and(|n| n.note.status != ReviewState::Draft)
    }
}

/// Builds the vault and reports links that resolve to nothing or to a type the relation does
/// not allow.
pub fn resolve(notes: Vec<Loaded>, out: &mut Vec<Diag>) -> Vault {
    let index = notes
        .iter()
        .enumerate()
        .map(|(n, l)| (l.note.id.as_str().to_owned(), n))
        .collect();
    let mut vault = Vault {
        notes,
        index,
        edges: Vec::new(),
    };
    let mut edges = Vec::new();
    for (at, n) in vault.notes.iter().enumerate() {
        let id = n.note.id.as_str();
        match &n.note.content {
            Content::Knowledge(k) => {
                for (rel, targets) in &k.relations {
                    for t in targets {
                        let line = n.line_of(rel.as_str(), t.as_str());
                        let found = vault.get(t.as_str()).map(|x| x.note.kind);
                        let ok = match found {
                            None => {
                                out.push(Diag::at(&n.file, (line, 1), Code::GraphUnresolved, format!("`{}: [[{t}]]` links to no note; no file kb/*/{t}.md exists", rel.as_str())));
                                false
                            }
                            Some(kind) if !rel.allows(n.note.kind, kind) => {
                                out.push(Diag::at(&n.file, (line, 1), Code::GraphTargetType, format!("`{}` on a `{}` note may not point at the `{}` note `[[{t}]]`", rel.as_str(), n.note.kind, kind)));
                                false
                            }
                            Some(_) => true,
                        };
                        if ok {
                            edges.push(Edge {
                                relation: rel.as_str().to_owned(),
                                from: id.to_owned(),
                                to: t.as_str().to_owned(),
                                source: id.to_owned(),
                                at,
                            });
                        }
                    }
                }
            }
            Content::Fit(f) => {
                let mut ends = Vec::new();
                for (key, link, wants) in [
                    ("design", &f.design, &[FIT_SOURCE][..]),
                    ("target", &f.target, FIT_TARGETS),
                ] {
                    let line = n.line_of(key, link.as_str());
                    match vault.get(link.as_str()).map(|x| x.note.kind) {
                        None => out.push(Diag::at(&n.file, (line, 1), Code::GraphUnresolved, format!("`{key}: [[{link}]]` links to no note; no file kb/*/{link}.md exists"))),
                        Some(kind) if !wants.contains(&kind) => out.push(Diag::at(&n.file, (line, 1), Code::GraphTargetType, format!("`{key}` of a fit must be a {}, and `[[{link}]]` is a `{kind}` note", names(wants)))),
                        Some(_) => ends.push(link.as_str().to_owned()),
                    }
                }
                if let [design, target] = ends.as_slice() {
                    edges.push(Edge {
                        relation: "fit".to_owned(),
                        from: design.clone(),
                        to: target.clone(),
                        source: id.to_owned(),
                        at,
                    });
                }
            }
        }
    }
    vault.edges = edges;
    vault
}

fn names(kinds: &[NoteKind]) -> String {
    kinds
        .iter()
        .map(|k| format!("`{k}` note"))
        .collect::<Vec<_>>()
        .join(" or a ")
}
