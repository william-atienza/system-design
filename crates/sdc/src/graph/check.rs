//! Checks across notes: symmetric relations written on both sides, orphans, and fit notes
//! with the evidence and review that ADR-004 rule 3 asks for.

use std::collections::BTreeSet;

use lesson_schema::{Content, ReviewState};

use super::resolve::Vault;
use crate::diag::{Code, Diag};

/// A problem that does not stop the build: a fit note not reviewed for twelve months.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Warning {
    /// The file.
    pub file: String,
    /// The line, from 1.
    pub line: usize,
    /// What is wrong.
    pub message: String,
}

/// The date twelve months before `today` (`YYYY-MM-DD`): a review before it is stale; exactly twelve months old is not.
/// 29 February moves to 28 February.
pub fn cutoff(today: &str) -> Option<String> {
    let (year, rest) = today.split_once('-')?;
    let year: u32 = year.parse().ok()?;
    let rest = if rest == "02-29" { "02-28" } else { rest };
    Some(format!("{:04}-{rest}", year.checked_sub(1)?))
}

/// Runs every cross-note check. `stale_before` is [`cutoff`] of today.
pub fn run(vault: &Vault, stale_before: &str, out: &mut Vec<Diag>, warnings: &mut Vec<Warning>) {
    one_way(vault, out);
    fits(vault, stale_before, out, warnings);
    orphans(vault, out);
}

/// A symmetric relation (`alternatives`, `composes_with`) must be written on both notes.
fn one_way(vault: &Vault, out: &mut Vec<Diag>) {
    let declared: BTreeSet<(&str, &str, &str)> = vault
        .edges
        .iter()
        .map(|e| (e.relation.as_str(), e.from.as_str(), e.to.as_str()))
        .collect();
    for e in &vault.edges {
        let symmetric = lesson_schema::Relation::ALL
            .iter()
            .any(|r| r.as_str() == e.relation && r.is_symmetric());
        if !symmetric || declared.contains(&(e.relation.as_str(), e.to.as_str(), e.from.as_str())) {
            continue;
        }
        let (Some(a), Some(b)) = (vault.get(&e.from), vault.get(&e.to)) else {
            continue;
        };
        out.push(Diag::at(
            &a.file,
            (a.line_of(&e.relation, &e.to), 1),
            Code::GraphOneWay,
            format!(
                "`{}: [[{}]]` is one-way: {} does not list `[[{}]]` under `{}`",
                e.relation, e.to, b.file, e.from, e.relation
            ),
        ));
    }
}

/// A fit needs evidence; a stale review is a warning.
fn fits(vault: &Vault, stale_before: &str, out: &mut Vec<Diag>, warnings: &mut Vec<Warning>) {
    for n in &vault.notes {
        let Content::Fit(f) = &n.note.content else {
            continue;
        };
        if f.evidence.is_empty() {
            out.push(Diag::at(
                &n.file,
                (n.line_of("evidence", ""), 1),
                Code::GraphFitEvidence,
                "a fit without `evidence` cannot ship: list the sources that support the level",
            ));
        }
        if n.note.status == ReviewState::Draft {
            continue;
        }
        if let Some(on) = &n.note.reviewed_on
            && on.as_str() < stale_before
        {
            warnings.push(Warning {
                file: n.file.clone(),
                line: n.line_of("reviewed_on", ""),
                message: format!(
                    "reviewed on {}, more than twelve months ago: review the fit again",
                    on.as_str()
                ),
            });
        }
    }
}

/// A published note with no typed edge in or out. Fit notes count as edges between their design
/// and target and are not nodes themselves.
fn orphans(vault: &Vault, out: &mut Vec<Diag>) {
    let touched: BTreeSet<&str> = vault
        .edges
        .iter()
        .flat_map(|e| [e.from.as_str(), e.to.as_str()])
        .collect();
    for n in &vault.notes {
        let id = n.note.id.as_str();
        if matches!(n.note.content, Content::Fit(_)) || !vault.published(id) || touched.contains(id)
        {
            continue;
        }
        out.push(Diag::file(
            &n.file,
            Code::GraphOrphan,
            format!("`{id}` is published but has no typed edge in or out: link it with a relation, or write a fit note"),
        ));
    }
}
