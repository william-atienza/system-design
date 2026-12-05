//! The binding rule (trace contract, "Trace contract"; per-part since batch 8): a step's marker
//! must exist in the trace of the scenario its part plays. That is the part's own scenario
//! (`parts.<part>.scenario`, any part, P0-82), else the fix scenario. The build is the one
//! source of that answer: it writes it into `lesson.json` for every step, and the lesson page
//! and the player read it from there (#146, #161, #166). A narration step that names a marker its run never reaches would
//! leave the player with nothing to show, so the build fails instead. A marker need not exist
//! in the scenarios of other parts: the naive run has no replay, and the fix run no second
//! charge.

use std::collections::BTreeSet;

use lesson_schema::{Lesson, PartName};
use sim_core::Trace;

use crate::diag::{Code, Diag};

/// The markers a trace carries.
fn markers(trace: &Trace) -> BTreeSet<&str> {
    trace
        .events()
        .iter()
        .filter_map(|e| e.annotations.marker.as_ref().map(sim_core::Slug::as_str))
        .collect()
}

/// The scenario of a part with none of its own: the fix scenario, else the break scenario,
/// else the lesson's first scenario by id (a `concept` lesson has no fix part). `lesson.json`
/// keys `traces` by scenario id, sorted, so this is also the first trace.
#[must_use]
pub fn default_scenario(lesson: &Lesson) -> Option<&str> {
    let own = |part| lesson.parts.scenario(part).map(lesson_schema::Slug::as_str);
    own(PartName::Fix)
        .or_else(|| own(PartName::Break))
        .or_else(|| lesson.scenarios.iter().map(|s| s.id.as_str()).min())
}

/// The scenario a step of `part` plays: the part's own scenario (`parts.<part>.scenario`),
/// else [`default_scenario`]. This is the one place the rule lives. `sdc build` writes the answer
/// into `lesson.json` as `steps[].scenario`, and the site and the player read it from there.
#[must_use]
pub fn played_scenario(lesson: &Lesson, part: PartName) -> Option<&str> {
    lesson
        .parts
        .scenario(part)
        .map(lesson_schema::Slug::as_str)
        .or_else(|| default_scenario(lesson))
}

/// One diagnostic for each step whose marker is missing from the trace of the scenario its
/// part plays, in step order. `traces` holds the trace of every scenario that ran; a step
/// whose scenario did not run is skipped, since the run has its own diagnostic.
pub fn check(file: &str, lesson: &Lesson, traces: &[(&str, &Trace)]) -> Vec<Diag> {
    let mut out = Vec::new();
    for step in &lesson.steps {
        let Some(scenario) = played_scenario(lesson, step.part) else {
            continue;
        };
        let Some((_, trace)) = traces.iter().find(|(id, _)| *id == scenario) else {
            continue;
        };
        let have = markers(trace);
        if !have.contains(step.marker.as_str()) {
            out.push(Diag::file(
                file,
                Code::UnboundMarker,
                format!(
                    "lesson `{}`, scenario `{scenario}`, step `{}`: marker `{}` is not in the trace of the scenario the step's part plays; the trace has {}",
                    lesson.id,
                    step.id,
                    step.marker,
                    list(&have)
                ),
            ));
        }
    }
    out
}

fn list(have: &BTreeSet<&str>) -> String {
    if have.is_empty() {
        "no markers".to_owned()
    } else {
        have.iter()
            .map(|m| format!("`{m}`"))
            .collect::<Vec<_>>()
            .join(", ")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const TOY: &str = include_str!("../../../../lessons/toy-request-response/lesson.toml");

    fn toy() -> Lesson {
        lesson_schema::parse_lesson(TOY).expect("the toy lesson parses")
    }

    #[test]
    fn a_part_plays_its_own_scenario_else_the_fix() {
        let lesson = toy();
        let played = |p| played_scenario(&lesson, p);
        assert_eq!(played(PartName::Naive), Some("naive-reply-lost"));
        assert_eq!(played(PartName::Break), Some("naive-reply-lost"));
        assert_eq!(played(PartName::Fix), Some("fixed-reply-lost"));
        for part in [
            PartName::Stakes,
            PartName::Alternatives,
            PartName::TradeOffs,
            PartName::WhenNot,
            PartName::Compliance,
            PartName::Decide,
        ] {
            assert_eq!(played(part), Some("fixed-reply-lost"), "{part:?}");
        }
    }

    #[test]
    fn any_part_may_name_its_own_scenario() {
        let text = TOY
            .replacen(
                "[parts.stakes]\n",
                "[parts.stakes]\nscenario = \"happy-path\"\n",
                1,
            )
            .replacen(
                "[parts.trade-offs]\n",
                "[parts.trade-offs]\nscenario = \"happy-path\"\n",
                1,
            )
            .replacen(
                "[parts.decide]\n",
                "[parts.decide]\nscenario = \"naive-reply-lost\"\n",
                1,
            );
        let lesson = lesson_schema::parse_lesson(&text).expect("the edited toy lesson parses");
        let played = |p| played_scenario(&lesson, p);
        assert_eq!(played(PartName::Stakes), Some("happy-path"));
        assert_eq!(played(PartName::Decide), Some("naive-reply-lost"));
        assert_eq!(played(PartName::TradeOffs), Some("happy-path"));
        // The parts that name nothing still play the fix scenario, and so does the default.
        assert_eq!(played(PartName::WhenNot), Some("fixed-reply-lost"));
        assert_eq!(played(PartName::Compliance), Some("fixed-reply-lost"));
        assert_eq!(default_scenario(&lesson), Some("fixed-reply-lost"));
    }

    #[test]
    fn with_no_fix_part_the_break_then_the_first_scenario_by_id_is_played() {
        let mut lesson = toy();
        lesson.parts.fix = None;
        assert_eq!(
            played_scenario(&lesson, PartName::Decide),
            Some("naive-reply-lost")
        );
        lesson.parts.break_it = None;
        lesson.parts.naive = None;
        // Authored order is happy-path, naive-reply-lost, fixed-reply-lost; by id the fix is first.
        assert_eq!(
            played_scenario(&lesson, PartName::Decide),
            Some("fixed-reply-lost")
        );
    }

    #[test]
    fn a_linked_naive_part_plays_the_fix() {
        let mut lesson = toy();
        let naive = lesson.parts.naive.as_mut().unwrap();
        naive.scenario = None;
        naive.link = Some(lesson_schema::parse_lesson(TOY).unwrap().id);
        assert_eq!(
            played_scenario(&lesson, PartName::Naive),
            Some("fixed-reply-lost")
        );
    }
}
