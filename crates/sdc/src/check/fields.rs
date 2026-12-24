//! The field notes of a lesson and the fields of its messages (schema 1.4, P1-279): SDC115.
//!
//! A note explains a field of message content (trace contract 1.3, ADR-016). The check runs each
//! scenario, as `sdc build` does, and reports a note for a field that no message carries. The
//! name must be as the trace spells it, because the inspector looks the note up by that name.
//! When a scenario cannot run, its fields are not known, and nothing is reported here:
//! `sdc build` reports the scenario.

use std::collections::{BTreeMap, BTreeSet};

use lesson_schema::Lesson;
use sim_core::Trace;
use sim_core::content::Part;
use sim_core::trace::Payload;

use crate::build::run;
use crate::diag::{Code, Diag};

/// Adds the name of each field of message content in `trace` to `names`.
fn collect(trace: &Trace, names: &mut BTreeSet<&'static str>) {
    for event in trace.events() {
        if let Payload::Send(p) = &event.payload
            && let Some(content) = &p.content
        {
            for part in Part::ALL {
                names.extend(content.fields(part).iter().map(|(name, _)| *name));
            }
        }
    }
}

/// Reports each note of `notes` (field name to note and line in `file`) whose field is in no
/// message of a run of the lesson.
pub(super) fn check(
    file: &str,
    notes: &BTreeMap<String, (String, usize)>,
    lesson: &Lesson,
    out: &mut Vec<Diag>,
) {
    if notes.is_empty() {
        return;
    }
    let mut names = BTreeSet::new();
    for scenario in &lesson.scenarios {
        let Ok(played) = run::scenario(scenario) else {
            return;
        };
        collect(&played.trace, &mut names);
    }
    for (name, (_, line)) in notes {
        if names.contains(name.as_str()) {
            continue;
        }
        let spelling = names
            .iter()
            .find(|have| have.eq_ignore_ascii_case(name))
            .map_or(String::new(), |have| {
                format!(": the trace spells it `{have}`")
            });
        out.push(Diag::at(
            file,
            (*line, 1),
            Code::FieldNoteUnknown,
            format!("no message of the lesson has the field `{name}`{spelling}"),
        ));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use lesson_schema::parse_lesson;

    /// The codes and messages for notes of `names`, on lines 1, 2 and so on, in lesson B1.
    fn b1(names: &[&str]) -> Vec<(usize, String)> {
        let lesson = parse_lesson(include_str!(
            "../../../../lessons/b1-idempotency-keys/lesson.toml"
        ))
        .unwrap();
        let notes = names
            .iter()
            .zip(1..)
            .map(|(name, line)| ((*name).to_owned(), ("A note.".to_owned(), line)))
            .collect();
        let mut out = Vec::new();
        check("steps.en.md", &notes, &lesson, &mut out);
        assert!(out.iter().all(|d| d.code == Code::FieldNoteUnknown));
        out.into_iter().map(|d| (d.line, d.message)).collect()
    }

    #[test]
    fn a_note_for_a_field_of_any_part_and_scenario_is_accepted() {
        // `path` is in the line, `X-Customer-Id` in the headers and `payment` in the body. Only
        // the keyed design sends `Idempotency-Key`.
        let known = ["path", "X-Customer-Id", "payment", "Idempotency-Key"];
        assert_eq!(b1(&known), []);
    }

    #[test]
    fn a_note_for_a_field_of_no_message_fails() {
        assert_eq!(
            b1(&["payment", "Traceparent", "idempotency-key"]),
            [
                (
                    2,
                    "no message of the lesson has the field `Traceparent`".to_owned()
                ),
                (
                    3,
                    "no message of the lesson has the field `idempotency-key`: the trace spells it `Idempotency-Key`"
                        .to_owned()
                ),
            ]
        );
    }
}
